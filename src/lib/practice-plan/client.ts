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
  | "NETWORK"
  | "INVALID_RESPONSE";

export class PlanLoadError extends Error {
  code: PlanErrorCode;
  constructor(code: PlanErrorCode) {
    super(code);
    this.name = "PlanLoadError";
    this.code = code;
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
]);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

async function request(init: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch("/api/practice-plan", { cache: "no-store", ...init });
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
