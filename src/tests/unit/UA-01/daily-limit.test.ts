// UA-01 Interview Session – the daily AI limit that guards every interviewer question (SCRUM-81).
// BVA around the limit: limit − 1 and limit calls are allowed, limit + 1 is refused with 429 and no
// AI request. The counter itself runs in the database (consume_ai_call, legacy DB test); here the
// fake database keeps a count, so the boundaries are checked through the real wrappers.
import { describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "../support/fake-supabase";
import { AiLimitError, DEFAULT_DAILY_AI_LIMIT, createAiCallCounter, dailyLimitFromEnv, withInterviewerLimit } from "@/lib/ai/daily-limit.mjs";

/** A fake consume_ai_call that counts calls like the SQL function. */
function countingDatabase(limit: number, usedBefore: number) {
  const db = fakeSupabase();
  let used = usedBefore;
  const results = Array.from({ length: 5 }, () => {
    const allowed = used < limit;
    if (allowed) used += 1;
    return { data: { allowed, used, limit, resetAt: "2026-12-10T17:00:00Z" } };
  });
  db.on("rpc:consume_ai_call", ...results);
  return db;
}

describe("daily AI limit, boundaries (limit = 3)", () => {
  it.each([
    ["limit − 1 calls used: the next call is allowed", 1, true],
    ["limit − 1 → limit: the call that reaches the limit is allowed", 2, true],
    ["limit used: call limit + 1 is refused", 3, false],
  ])("%s", async (_, usedBefore, allowed) => {
    const consume = createAiCallCounter(countingDatabase(3, usedBefore).client, { limit: 3 });
    if (allowed) await expect(consume()).resolves.toMatchObject({ allowed: true, used: usedBefore + 1 });
    else await expect(consume()).rejects.toMatchObject({ code: "AI_DAILY_LIMIT", usage: { used: 3, limit: 3 } });
  });

  it("the interviewer gets 429 AI_DAILY_LIMIT and Gemini is not called", async () => {
    const consume = createAiCallCounter(countingDatabase(3, 3).client, { limit: 3 });
    const provider = { next: vi.fn() };
    const limited = withInterviewerLimit(provider, consume);
    const input = {
      settings: { type: "technical", difficulty: "medium", language: "vi", targetPosition: "Backend", durationMinutes: 15, plannedQuestions: 5 },
      state: { status: "in_progress", elapsedSeconds: 60 },
      history: [],
    };
    await expect(limited.next(input)).rejects.toMatchObject({ code: "AI_DAILY_LIMIT", status: 429 });
    expect(provider.next).not.toHaveBeenCalled();
  });
});

describe("the counter fails closed", () => {
  it.each([
    [{ error: { code: "PGRST202" } }, "DATABASE_NOT_READY"],
    [{ error: { code: "42883" } }, "DATABASE_NOT_READY"],
    [{ error: { code: "XX000" } }, "SERVER_ERROR"],
    [{ data: null }, "SERVER_ERROR"],
    [{ data: { error: "BAD_INPUT" } }, "SERVER_ERROR"],
  ])("%j → %s", async (result, code) => {
    const consume = createAiCallCounter(fakeSupabase().on("rpc:consume_ai_call", result).client, { limit: 3 });
    const error = await consume().catch((e) => e);
    expect(error).toBeInstanceOf(AiLimitError);
    expect(error.code).toBe(code);
  });
});

describe("AI_DAILY_LIMIT from the environment", () => {
  it.each([
    [undefined, DEFAULT_DAILY_AI_LIMIT],
    ["0", DEFAULT_DAILY_AI_LIMIT],
    ["1", 1],
    ["10000", 10000],
    ["10001", DEFAULT_DAILY_AI_LIMIT],
    ["2.5", DEFAULT_DAILY_AI_LIMIT],
    ["abc", DEFAULT_DAILY_AI_LIMIT],
  ])("%j → %s", (value, limit) => {
    expect(dailyLimitFromEnv(value === undefined ? {} : { AI_DAILY_LIMIT: value })).toBe(limit);
  });
});
