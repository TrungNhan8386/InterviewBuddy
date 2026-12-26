import { toPracticePlanView } from "@/lib/planning/ui-adapter.mjs";
import type { PracticePlan } from "./types";

// Reads and creates the saved practice plan through /api/practice-plan (Hưng, docs/api/PRACTICE_PLAN_API_v1.md).
// Same-origin requests: the sign-in cookie is sent by the browser.
// GET never calls the AI. POST can, so the page only sends it after the user clicks Generate.

export type PlanErrorCode =
  | "UNAUTHORIZED"
  | "BAD_INPUT"
  | "PLAN_HORIZON_EXCEEDED"
  | "GENERAL_PLAN_CONFIRMATION"
  | "NOT_FOUND"
  | "GENERATION_IN_PROGRESS"
  | "PLAN_DAILY_LIMIT"
  | "AI_DAILY_LIMIT"
  | "AI_RATE_LIMITED"
  | "INVALID_OUTPUT"
  | "AI_UNAVAILABLE"
  | "AI_TIMEOUT"
  | "DATABASE_NOT_READY"
  | "SERVER_ERROR"
  | "LEASE_LOST"
  | "PLAN_CHANGED"
  | "REQUEST_CANCELLED"
  | "NO_SCORED_ANSWERS"
  | "AI_CONTENT_BLOCKED"
  | "AI_NOT_CONFIGURED"
  | "AI_CONFIGURATION_ERROR"
  | "NETWORK"
  | "INVALID_RESPONSE";

export class PlanLoadError extends Error {
  code: PlanErrorCode;
  /** The plan read again from the server after an uncertain write (see saveTaskCompleted); undefined otherwise. */
  saved?: PracticePlan | null;
  constructor(code: PlanErrorCode, saved?: PracticePlan | null) {
    super(code);
    this.name = "PlanLoadError";
    this.code = code;
    this.saved = saved;
  }
}

const KNOWN: ReadonlySet<string> = new Set<PlanErrorCode>([
  "UNAUTHORIZED",
  "BAD_INPUT",
  "PLAN_HORIZON_EXCEEDED",
  "GENERAL_PLAN_CONFIRMATION",
  "NOT_FOUND",
  "GENERATION_IN_PROGRESS",
  "PLAN_DAILY_LIMIT",
  "AI_DAILY_LIMIT",
  "AI_RATE_LIMITED",
  "INVALID_OUTPUT",
  "AI_UNAVAILABLE",
  "AI_TIMEOUT",
  "DATABASE_NOT_READY",
  "SERVER_ERROR",
  "LEASE_LOST",
  "PLAN_CHANGED",
  "REQUEST_CANCELLED",
  "NO_SCORED_ANSWERS",
  "AI_CONTENT_BLOCKED",
  "AI_NOT_CONFIGURED",
  "AI_CONFIGURATION_ERROR",
]);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

async function request(init: RequestInit, path = "/api/practice-plan"): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(path, { cache: "no-store", ...init });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new PlanLoadError("NETWORK");
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // not JSON: handled below
  }

  if (!response.ok) {
    const code = isRecord(body) && isRecord(body.error) ? body.error.code : undefined;
    throw new PlanLoadError(typeof code === "string" && KNOWN.has(code) ? (code as PlanErrorCode) : "SERVER_ERROR");
  }
  return body;
}

// The adapter checks the saved calendar and throws when the payload is malformed.
function toView(body: unknown): PracticePlan | null {
  try {
    return toPracticePlanView(body);
  } catch {
    throw new PlanLoadError("INVALID_RESPONSE");
  }
}

/** The saved plan of the signed-in user, or null when there is none yet. */
export async function loadPlan(options: { signal?: AbortSignal } = {}): Promise<PracticePlan | null> {
  return toView(await request({ signal: options.signal }));
}

export type GeneratePlanInput = {
  /** YYYY-MM-DD, today or later. */
  interviewDate: string;
  /** Only after the user agreed to a general plan (no scored report yet). */
  general?: { targetPosition: string };
};

/** Creates a plan from the latest scored report (POST calls the AI). Language is Vietnamese. */
export async function generatePlan(input: GeneratePlanInput, options: { signal?: AbortSignal } = {}): Promise<PracticePlan> {
  const payload: Record<string, unknown> = { interviewDate: input.interviewDate, language: "vi" };
  if (input.general) {
    payload.acceptGeneralPlan = true;
    payload.targetPosition = input.general.targetPosition;
  }
  const plan = toView(
    await request({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: options.signal,
    }),
  );
  if (!plan) throw new PlanLoadError("INVALID_RESPONSE");
  return plan;
}

// After these errors a write may or may not have reached the server: read the saved plan before the user tries again.
const UNCERTAIN: ReadonlySet<PlanErrorCode> = new Set(["NETWORK", "SERVER_ERROR", "LEASE_LOST", "REQUEST_CANCELLED", "PLAN_CHANGED"]);

/**
 * Saves the done flag of one task (UC-13 AF1, SCRUM-248): PATCH /api/practice-plan/{planId}/tasks/{date}.
 * `taskId` is the view-model id `${plan.id}:${date}` made by the adapter. Returns the plan as saved by the server.
 * On an uncertain failure the error carries `saved`, the plan read again from the server (null: none; undefined: could not read).
 */
export async function saveTaskCompleted(taskId: string, completed: boolean): Promise<PracticePlan> {
  const cut = taskId.lastIndexOf(":");
  const planId = taskId.slice(0, cut);
  const date = taskId.slice(cut + 1);
  try {
    if (cut <= 0 || !date) throw new PlanLoadError("BAD_INPUT");
    const plan = toView(
      await request(
        { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ completed }) },
        `/api/practice-plan/${encodeURIComponent(planId)}/tasks/${encodeURIComponent(date)}`,
      ),
    );
    if (!plan) throw new PlanLoadError("INVALID_RESPONSE");
    return plan;
  } catch (error) {
    const code = error instanceof PlanLoadError ? error.code : "SERVER_ERROR";
    if (!UNCERTAIN.has(code)) throw error;
    let saved: PracticePlan | null | undefined;
    try {
      saved = await loadPlan();
    } catch {
      saved = undefined;
    }
    throw new PlanLoadError(code, saved);
  }
}

export type ReplanReason = "missed_days" | "scores_changed";

/** GET /api/practice-plan/status: does the saved plan need a re-plan? Never calls the AI. */
export async function loadReplanStatus(options: { signal?: AbortSignal } = {}): Promise<{ needed: boolean; reasons: ReplanReason[] }> {
  const body = await request({ signal: options.signal }, "/api/practice-plan/status");
  const replan = isRecord(body) && isRecord(body.replan) ? body.replan : null;
  const reasons = Array.isArray(replan?.reasons)
    ? (replan.reasons.filter((r): r is ReplanReason => r === "missed_days" || r === "scores_changed"))
    : [];
  return { needed: replan?.needed === true, reasons };
}

/** POST /api/practice-plan/replan: re-plans the unfinished days from today (calls the AI, uses the daily plan allowance). */
export async function replanPlan(options: { signal?: AbortSignal } = {}): Promise<{ plan: PracticePlan; reasons: ReplanReason[] }> {
  const body = await request({ method: "POST", signal: options.signal }, "/api/practice-plan/replan");
  const plan = toView(body);
  if (!plan) throw new PlanLoadError("INVALID_RESPONSE");
  const changes = isRecord(body) && Array.isArray(body.changes) ? body.changes : [];
  return { plan, reasons: changes.filter((r): r is ReplanReason => r === "missed_days" || r === "scores_changed") };
}
