"use client";

import { useEffect, useState } from "react";
import ReportView from "@/components/report/ReportView";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { SharedReportError, loadSharedReport, type SharedReportDemo } from "@/lib/shared-report/client";
import { SHARED_TEXT } from "@/lib/shared-report/text";
import type { ReportResponse } from "@/lib/report-view/types";

// /share/[token] – read-only report for a mentor without an account (UC-16). Owner: Khang. SCRUM-240.
// States: loading, link not available (AF1, no report data), service error + Try again (AF2), ready.
// The report is shown with ReportView in `shared` mode: no links into the app, no buttons that
// change data (AF3), no practice questions, no CV / JD / e-mail (the API never sends them).

type State =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "error" }
  | { kind: "ready"; report: ReportResponse; sharedAt: string | null; sample: boolean };

function when(iso: string | null, language: "vi" | "en") {
  if (!iso || !Number.isFinite(Date.parse(iso))) return null;
  return new Intl.DateTimeFormat(language === "vi" ? "vi-VN" : "en-GB", {
    timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric",
  }).format(new Date(iso));
}

export default function SharedReportView({ token, demo }: { token: string; demo?: SharedReportDemo }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (demo === "loading") return undefined;
    const controller = new AbortController();
    loadSharedReport(token, { signal: controller.signal, demo })
      .then((r) => setState({ kind: "ready", ...r }))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState(error instanceof SharedReportError && error.code === "LINK_NOT_AVAILABLE" ? { kind: "unavailable" } : { kind: "error" });
      });
    return () => controller.abort();
  }, [token, demo, attempt]);

  // Before the report is loaded its language is unknown: Vietnamese first, English below.
  const vi = SHARED_TEXT.vi;
  const en = SHARED_TEXT.en;

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
      <p className="mb-4 text-sm font-semibold text-indigo-700">InterviewBuddy</p>

      {state.kind === "loading" && (
        <Card aria-busy="true">
          <p className="flex items-center gap-2 text-sm text-slate-700" role="status">
            <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
            {vi.loading}
          </p>
          <div className="mt-4 space-y-3" aria-hidden="true">
            <div className="h-24 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-40 animate-pulse rounded-lg bg-slate-100" />
          </div>
        </Card>
      )}

      {state.kind === "unavailable" && (
        <Card className="mx-auto max-w-lg space-y-2 py-8 text-center" role="alert">
          <h1 className="text-lg font-semibold text-slate-900">{vi.unavailableTitle}</h1>
          <p className="text-sm text-slate-600">{vi.unavailableHint}</p>
          <p className="pt-2 text-sm font-medium text-slate-700" lang="en">{en.unavailableTitle}</p>
          <p className="text-xs text-slate-500" lang="en">{en.unavailableHint}</p>
        </Card>
      )}

      {state.kind === "error" && (
        <Card className="mx-auto max-w-lg space-y-2 py-8 text-center" role="alert">
          <h1 className="text-lg font-semibold text-slate-900">{vi.errorTitle}</h1>
          <p className="text-sm text-slate-600">{vi.errorHint}</p>
          <p className="text-xs text-slate-500" lang="en">{en.errorTitle}. {en.errorHint}</p>
          <div className="pt-2">
            <Button onClick={() => { setState({ kind: "loading" }); setAttempt((n) => n + 1); }}>
              {vi.retry} / {en.retry}
            </Button>
          </div>
        </Card>
      )}

      {state.kind === "ready" && (() => {
        const t = SHARED_TEXT[state.report.settings.language];
        const date = when(state.sharedAt, state.report.settings.language);
        return (
          <div className="space-y-4" lang={state.report.settings.language}>
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-950" role="note">
              <p className="font-semibold">{t.badge}</p>
              <p className="mt-1">{t.notice}</p>
              {date && <p className="mt-1 text-xs text-indigo-800">{t.sharedAt(date)}</p>}
              {state.sample && <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">{t.sample}</p>}
            </div>
            <ReportView report={state.report} shared />
            <p className="pt-2 text-center text-xs text-slate-400">{t.footer}</p>
          </div>
        );
      })()}
    </main>
  );
}
