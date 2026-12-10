"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import PracticePlanView, { type PlanGenerator } from "@/components/practice-plan/PracticePlanView";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import {
  PlanLoadError,
  generatePlan,
  loadPlan,
  loadReplanStatus,
  replanPlan,
  saveTaskCompleted,
  type PlanErrorCode,
  type ReplanReason,
} from "@/lib/practice-plan/client";
import { PLAN_TEXT as T } from "@/lib/practice-plan/text";
import type { PracticePlan } from "@/lib/practice-plan/types";

// Loads the saved plan of the signed-in user and creates a new one (UC-13). Owner: Tài. Jira: SCRUM-247, SCRUM-248.
// SCRUM-248: on entry, GET /api/practice-plan/status; when it says a re-plan is needed (missed days or changed scores)
// POST /api/practice-plan/replan runs ONCE, with a waiting message, and the plan on screen is replaced (done tasks kept).
// A failed re-plan keeps the plan and shows the error; it is never retried by itself. Done flags go through saveTaskCompleted.
// States: loading, error (codes of docs/api/PRACTICE_PLAN_API_v1.md), ready (plan or none yet).
// GET never calls the AI. POST runs only after the user clicks Generate; when there is no scored report
// the user must first accept a general plan (GENERAL_PLAN_CONFIRMATION).

type State =
  | { status: "loading" }
  | { status: "error"; code: PlanErrorCode }
  | { status: "ready"; plan: PracticePlan | null; version: number };

const codeOf = (error: unknown): PlanErrorCode => (error instanceof PlanLoadError ? error.code : "SERVER_ERROR");

// After these errors the server may still have saved the plan: read it before the user tries again.
const READ_AGAIN: ReadonlySet<PlanErrorCode> = new Set(["SERVER_ERROR", "LEASE_LOST", "GENERATION_IN_PROGRESS"]);

function noticeFor(reasons: ReplanReason[]) {
  return reasons.length ? reasons.map((r) => T.replanned[r]).join(" ") : T.replanned.other;
}

export default function PracticePlanLoader({ today }: { today: string }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PlanErrorCode | null>(null);
  const [needsGeneral, setNeedsGeneral] = useState(false);
  const [replanning, setReplanning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const replanChecked = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    // The status read never calls the AI and its failure is ignored: the plan on screen stays usable.
    async function checkReplan() {
      let started = false;
      try {
        const status = await loadReplanStatus();
        if (!mounted.current || !status.needed) return;
        started = true;
        setReplanning(true);
        const { plan, reasons } = await replanPlan();
        if (!mounted.current) return;
        setNotice(noticeFor(reasons.length ? reasons : status.reasons));
        setState((current) => ({ status: "ready", plan, version: current.status === "ready" ? current.version + 1 : 1 }));
      } catch (e) {
        if (!mounted.current) return;
        const code = codeOf(e);
        // The status read failing is not worth a message; a failed re-plan is.
        if (started) setError(code);
      } finally {
        if (mounted.current) setReplanning(false);
      }
    }

    const controller = new AbortController();
    loadPlan({ signal: controller.signal })
      .then((plan) => {
        setState({ status: "ready", plan, version: 0 });
        if (plan && !replanChecked.current) {
          replanChecked.current = true;
          void checkReplan();
        }
      })
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setState({ status: "error", code: codeOf(e) });
      });
    return () => controller.abort();
  }, [attempt]);

  function reload() {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  }

  async function run(interviewDate: string, general?: { targetPosition: string }) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const plan = await generatePlan({ interviewDate, general });
      if (!mounted.current) return;
      setNeedsGeneral(false);
      setState((current) => ({ status: "ready", plan, version: current.status === "ready" ? current.version + 1 : 1 }));
    } catch (e) {
      if (!mounted.current) return;
      const code = codeOf(e);
      if (code === "GENERAL_PLAN_CONFIRMATION") {
        setNeedsGeneral(true);
        return;
      }
      setNeedsGeneral(false);
      setError(code);
      if (READ_AGAIN.has(code)) {
        try {
          const saved = await loadPlan();
          if (mounted.current && saved) {
            setState((current) => ({ status: "ready", plan: saved, version: current.status === "ready" ? current.version + 1 : 1 }));
          }
        } catch {
          // keep the plan on screen; the error message above already tells the user to try again
        }
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  if (state.status === "loading") {
    return (
      <p role="status" className="py-10 text-center text-sm text-slate-600">
        {T.loading}
      </p>
    );
  }

  if (state.status === "error") {
    const message = T.errors[state.code];
    const canRetry = state.code !== "UNAUTHORIZED";
    return (
      <Card className="mx-auto max-w-lg space-y-3 text-center" role="alert">
        <h1 className="text-lg font-semibold">{message.title}</h1>
        <p className="text-sm text-slate-600">{message.body}</p>
        <div className="flex flex-col justify-center gap-2 sm:flex-row">
          {canRetry && <Button onClick={reload}>{T.retry}</Button>}
          {state.code === "UNAUTHORIZED" && (
            <Link href="/login" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700">
              {T.toLogin}
            </Link>
          )}
        </div>
      </Card>
    );
  }

  const generator: PlanGenerator = {
    busy: busy || replanning,
    replanning,
    notice,
    error: error ? T.errors[error] : null,
    needsGeneral,
    run: (date, general) => void run(date, general),
    cancelGeneral: () => setNeedsGeneral(false),
  };

  // key: a new plan replaces the task list (done flags start again) and the date field.
  return (
    <PracticePlanView
      key={state.version}
      today={today}
      plan={state.plan}
      generator={generator}
      sample={false}
      onToggle={saveTaskCompleted}
    />
  );
}
