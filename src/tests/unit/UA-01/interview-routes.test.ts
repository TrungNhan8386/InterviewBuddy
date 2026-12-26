// UA-01 Interview Session – route handlers: POST /api/interview (create), GET /api/interview/{id}
// (resume an unfinished session), POST /api/interview/{id}/answers (save an answer), POST
// /api/interview/{id}/end (end the session). Auth and database are faked (fake-supabase); the real
// validation in session-contract.mjs, the resume state and the error mapping run.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, jsonRequest } from "../support/fake-supabase";

const state = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://unit-test.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "unit-test-anon-key";
  return { client: null as unknown };
});
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => state.client }));

import { POST as create } from "@/app/api/interview/route";
import { GET as getSession } from "@/app/api/interview/[id]/route";
import { POST as saveAnswer } from "@/app/api/interview/[id]/answers/route";
import { POST as end } from "@/app/api/interview/[id]/end/route";
import { todayInVietnam } from "@/lib/interview/session-contract.mjs";

const USER = "00000000-0000-4000-8000-0000000000a1";
const SESSION = "6f1c2a8e-4b1d-4c55-9a3e-0d2f6c1b7a10";
const ANALYSIS = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const Q1 = "2c5ea4c0-4067-41fa-9a5f-2c0b5c4a1a01";
const Q2 = "2c5ea4c0-4067-41fa-9a5f-2c0b5c4a1a02";
const A1 = "3d6fb5d1-5178-42fb-8b6a-3d1c6d5b2b01";

let db: ReturnType<typeof fakeSupabase>;
beforeEach(() => {
  db = fakeSupabase({ userId: USER });
  state.client = db.client;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
const read = async (res: Response) => ({ status: res.status, json: await res.json() });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;
const shift = (days: number) => {
  const d = new Date(`${todayInVietnam()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
/** Settings without the fitAnalysisId field: link the latest analysis. */
const withoutAnalysis = () => {
  const body: Record<string, unknown> = settings();
  delete body.fitAnalysisId;
  return body;
};
const settings = (over: Record<string, unknown> = {}) => ({
  type: "technical", difficulty: "medium", language: "vi", targetPosition: "  Thực tập sinh Backend  ",
  interviewDate: null, durationMinutes: 30, inputMode: "text", fitAnalysisId: null, ...over,
});

describe("POST /api/interview (UC-05 create)", () => {
  it("201 with the new id; the row has the trimmed position and 8 planned questions for 30 minutes", async () => {
    db.on("from:interview_sessions", { data: { id: SESSION } });
    const res = await read(await create(jsonRequest("/api/interview", "POST", settings())));
    expect(res).toEqual({ status: 201, json: { sessionId: SESSION, fitAnalysisId: null } });
    const row = db.calls[0].steps.find(([m]) => m === "insert")![1][0] as Record<string, unknown>;
    expect(row).toMatchObject({ user_id: USER, target_position: "Thực tập sinh Backend", planned_questions: 8, fit_analysis_id: null, jd_text: null });
  });

  it("links the latest fit analysis when fitAnalysisId is omitted, and a chosen one by id", async () => {
    const analysis = { id: ANALYSIS, jd_text: "JD", cv_text: "CV" };
    db.on("from:fit_analyses", { data: analysis }).on("from:interview_sessions", { data: { id: SESSION } });
    const noAnalysisField = withoutAnalysis();
    expect((await read(await create(jsonRequest("/api/interview", "POST", noAnalysisField)))).json.fitAnalysisId).toBe(ANALYSIS);
    expect(db.calls[0].steps.map(([m]) => m)).toEqual(["select", "order", "limit"]);
    await create(jsonRequest("/api/interview", "POST", settings({ fitAnalysisId: ANALYSIS })));
    expect(db.calls[2].steps).toContainEqual(["eq", ["id", ANALYSIS]]);
  });

  it("no analysis yet and none chosen: the session is created without one", async () => {
    db.on("from:fit_analyses", { data: null }).on("from:interview_sessions", { data: { id: SESSION } });
    const body = withoutAnalysis();
    expect((await read(await create(jsonRequest("/api/interview", "POST", body)))).status).toBe(201);
  });

  it("an analysis id of another user → 400 fitAnalysisId", async () => {
    db.on("from:fit_analyses", { data: null });
    const res = await read(await create(jsonRequest("/api/interview", "POST", settings({ fitAnalysisId: ANALYSIS }))));
    expect(res.status).toBe(400);
    expect(res.json.error.fields).toHaveProperty("fitAnalysisId");
  });

  it.each([
    ["interview date yesterday (today − 1)", { interviewDate: shift(-1) }, "interviewDate"],
    ["an impossible date", { interviewDate: "2026-02-30" }, "interviewDate"],
    ["15/45 are allowed but 20 minutes is not", { durationMinutes: 20 }, "durationMinutes"],
    ["empty position after trimming", { targetPosition: "   " }, "targetPosition"],
    ["position of 121 characters", { targetPosition: "x".repeat(121) }, "targetPosition"],
    ["an unknown field", { level: "senior" }, "level"],
    ["a fit analysis id that is not a uuid", { fitAnalysisId: "abc" }, "fitAnalysisId"],
    ["an unknown interview type", { type: "coding" }, "type"],
  ])("400 BAD_INPUT: %s", async (_, over, field) => {
    const res = await read(await create(jsonRequest("/api/interview", "POST", settings(over))));
    expect(res.status).toBe(400);
    expect(res.json.error.fields).toHaveProperty(field);
    expect(db.calls).toHaveLength(0);
  });

  it.each([
    ["today", 0],
    ["tomorrow", 1],
  ])("interview date %s is accepted (boundary)", async (_, days) => {
    db.on("from:interview_sessions", { data: { id: SESSION } });
    expect((await create(jsonRequest("/api/interview", "POST", settings({ interviewDate: shift(days) })))).status).toBe(201);
  });

  it("position of exactly 120 characters is accepted (boundary)", async () => {
    db.on("from:interview_sessions", { data: { id: SESSION } });
    expect((await create(jsonRequest("/api/interview", "POST", settings({ targetPosition: "x".repeat(120) })))).status).toBe(201);
  });

  it("400 for a body that is not JSON or not an object", async () => {
    const broken = new Request("http://localhost:3000/api/interview", { method: "POST", body: "{", headers: { "content-type": "application/json" } });
    expect((await create(broken as never)).status).toBe(400);
    expect((await create(jsonRequest("/api/interview", "POST", [settings()]))).status).toBe(400);
  });

  it("500 when loading the analysis or saving the session fails; 401 signed out", async () => {
    db.on("from:fit_analyses", { error: { message: "down" } });
    const body = withoutAnalysis();
    expect((await create(jsonRequest("/api/interview", "POST", body))).status).toBe(500);
    db.on("from:interview_sessions", { error: { message: "down" } });
    expect((await create(jsonRequest("/api/interview", "POST", settings()))).status).toBe(500);
    state.client = fakeSupabase({ userId: null }).client;
    expect((await create(jsonRequest("/api/interview", "POST", settings()))).status).toBe(401);
  });

  it("Postman / curl: a Bearer token is checked; a malformed token is 401", async () => {
    const res = await create(jsonRequest("/api/interview", "POST", settings(), { authorization: "Bearer not-a-jwt" }));
    expect(res.status).toBe(401);
  });
});

describe("GET /api/interview/{id} (save and resume an unfinished session)", () => {
  const sessionRow = (over: Record<string, unknown> = {}) => ({
    id: SESSION, status: "in_progress", created_at: "2026-12-10T01:00:00Z", started_at: "2026-12-10T01:00:00Z", ended_at: null,
    round_type: "technical", difficulty: "medium", language: "vi", target_position: "Backend", interview_date: null,
    duration_minutes: 15, input_mode: "text", planned_questions: 5, fit_analyses: null, ...over,
  });
  const question = (id: string, position: number, answer: unknown = null, kind = "main") => ({
    id, position, kind, topic: "API", content: `Câu ${position}?`, created_at: "2026-12-10T01:01:00Z", answers: answer,
  });
  const answer = { id: A1, content: "Em dùng REST.", input_mode: "voice", duration_seconds: "42.5", created_at: "2026-12-10T01:02:00Z" };

  it("new session: not started, no start time, no questions yet", async () => {
    db.on("from:interview_sessions", { data: sessionRow() }, { data: { practice_mode: null } }).on("from:questions", { data: [] });
    const res = await read(await getSession(jsonRequest(`/api/interview/${SESSION}`, "GET"), ctx(SESSION)));
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ startedAt: null, turns: [], resume: { state: "not_started", afterAnswerId: null }, practice: null });
  });

  it("reopened after the last answer was saved: ask for the next question after that answer", async () => {
    db.on("from:interview_sessions", { data: sessionRow() }, { data: null }).on("from:questions", { data: [question(Q1, 1, [answer])] });
    const res = await read(await getSession(jsonRequest(`/api/interview/${SESSION}`, "GET"), ctx(SESSION)));
    expect(res.json.resume).toEqual({ state: "awaiting_question", afterAnswerId: A1 });
    expect(res.json.turns[0].answer).toMatchObject({ id: A1, durationSeconds: 42.5, inputMode: "voice" });
    expect(res.json.progress).toEqual({ mainQuestionsAsked: 1, mainQuestionsAnswered: 1, plannedQuestions: 5 });
  });

  it("reopened while a question waits for its answer: show that question (follow-ups are not counted as main)", async () => {
    db.on("from:interview_sessions", { data: sessionRow() }, { data: null })
      .on("from:questions", { data: [question(Q2, 2, null, "follow_up"), question(Q1, 1, answer)] });
    const res = await read(await getSession(jsonRequest(`/api/interview/${SESSION}`, "GET"), ctx(SESSION)));
    expect(res.json.resume).toEqual({ state: "awaiting_answer", questionId: Q2 });
    expect(res.json.progress.mainQuestionsAsked).toBe(1);
  });

  it("an ended session is finished", async () => {
    db.on("from:interview_sessions", { data: sessionRow({ status: "completed", ended_at: "2026-12-10T01:20:00Z" }) }, { data: null })
      .on("from:questions", { data: [question(Q1, 1, answer)] });
    expect((await read(await getSession(jsonRequest(`/api/interview/${SESSION}`, "GET"), ctx(SESSION)))).json.resume).toEqual({ state: "finished" });
  });

  it("Practice session (UC-10): all questions go back to the report", async () => {
    db.on("from:interview_sessions", { data: sessionRow() },
      { data: { practice_mode: "all", practice_question_ids: ["p1", "p2", "p3"], practice_source_session_id: "src" } }).on("from:questions", { data: [] });
    const res = await read(await getSession(jsonRequest(`/api/interview/${SESSION}`, "GET"), ctx(SESSION)));
    expect(res.json.practice).toEqual({ mode: "all", total: 3, sourceSessionId: "src", returnTo: "report" });
  });

  it("Practice Similar Question (UC-08 AF3): one question from an answer goes back to the feedback", async () => {
    db.on("from:interview_sessions", { data: sessionRow() },
      { data: { practice_mode: "single", practice_question_ids: ["p1"], practice_source_session_id: 7 } })
      .on("from:questions", { data: [] })
      .on("from:practice_questions", { data: { source_answer_id: A1 } });
    const res = await read(await getSession(jsonRequest(`/api/interview/${SESSION}`, "GET"), ctx(SESSION)));
    expect(res.json.practice).toEqual({ mode: "single", total: 1, sourceSessionId: null, returnTo: "feedback" });
  });

  it("before the practice migration (column missing) the chat still opens as a normal interview", async () => {
    db.on("from:interview_sessions", { data: sessionRow() }, { error: { code: "42703" } }).on("from:questions", { data: [] });
    expect((await read(await getSession(jsonRequest(`/api/interview/${SESSION}`, "GET"), ctx(SESSION)))).json.practice).toBeNull();
  });

  it("404 for another user's session or a bad id, 500 on a database error, 401 signed out", async () => {
    db.on("from:interview_sessions", { data: null }).on("from:questions", { data: [] });
    expect((await getSession(jsonRequest(`/api/interview/${SESSION}`, "GET"), ctx(SESSION))).status).toBe(404);
    expect((await getSession(jsonRequest("/api/interview/1", "GET"), ctx("1"))).status).toBe(404);
    db.on("from:questions", { error: { message: "down" } });
    expect((await getSession(jsonRequest(`/api/interview/${SESSION}`, "GET"), ctx(SESSION))).status).toBe(500);
    state.client = fakeSupabase({ userId: null }).client;
    expect((await getSession(jsonRequest(`/api/interview/${SESSION}`, "GET"), ctx(SESSION))).status).toBe(401);
  });
});

describe("POST /api/interview/{id}/answers (save an answer)", () => {
  const body = (over: Record<string, unknown> = {}) => ({ questionId: Q1, content: "  Em dùng REST.  ", inputMode: "voice", durationSeconds: 42, ...over });
  const post = (b: unknown) => saveAnswer(jsonRequest(`/api/interview/${SESSION}/answers`, "POST", b), ctx(SESSION));
  const saved = (alreadySaved = false) => ({ data: { answer: { id: A1 }, alreadySaved } });

  it("201 for a new answer; the text is trimmed before saving", async () => {
    db.on("rpc:save_interview_answer", saved());
    expect((await post(body())).status).toBe(201);
    expect(db.calls[0].steps[0][1][0]).toEqual({ p_session_id: SESSION, p_question_id: Q1, p_content: "Em dùng REST.", p_input_mode: "voice", p_duration_seconds: 42 });
  });

  it("a retry with the same text returns the stored answer (200); with edited text → 409 ANSWER_CONFLICT", async () => {
    db.on("rpc:save_interview_answer", saved(true)).on("from:answers", { data: { content: "Em dùng REST." } }, { data: { content: "Khác" } });
    expect((await post(body())).status).toBe(200);
    expect((await read(await post(body()))).json.error.code).toBe("ANSWER_CONFLICT");
  });

  it.each([
    ["STALE_TURN", 409],
    ["SESSION_CLOSED", 409],
    ["NOT_FOUND", 404],
  ])("the database answers %s → %s", async (code, status) => {
    db.on("rpc:save_interview_answer", { data: { error: code } });
    expect((await post(body())).status).toBe(status);
  });

  it.each([
    ["typed answer without duration (null)", { inputMode: "text", durationSeconds: null }],
    ["input mode omitted (text by default)", { inputMode: undefined }],
    ["duration 0 (lower boundary)", { durationSeconds: 0 }],
    ["duration 3600 (upper boundary)", { durationSeconds: 3600 }],
    ["12000 characters (upper boundary)", { content: "a".repeat(12000) }],
  ])("accepted: %s", async (_, over) => {
    db.on("rpc:save_interview_answer", saved());
    expect((await post(body(over))).status).toBe(201);
  });

  it.each([
    ["duration −1", { durationSeconds: -1 }, "durationSeconds"],
    ["duration 3601", { durationSeconds: 3601 }, "durationSeconds"],
    ["duration as text", { durationSeconds: "42" }, "durationSeconds"],
    ["12001 characters", { content: "a".repeat(12001) }, "content"],
    ["only spaces", { content: "   " }, "content"],
    ["question id not a uuid", { questionId: "q1" }, "questionId"],
    ["input mode video", { inputMode: "video" }, "inputMode"],
    ["an unknown field", { score: 10 }, "score"],
  ])("400: %s", async (_, over, field) => {
    const res = await read(await post(body(over)));
    expect(res.status).toBe(400);
    expect(res.json.error.fields).toHaveProperty(field);
  });

  it("400 for broken JSON, 404 bad session id, 500 database error, 500 when the stored answer cannot be read", async () => {
    const broken = new Request(`http://localhost:3000/api/interview/${SESSION}/answers`, { method: "POST", body: "{" });
    expect((await saveAnswer(broken as never, ctx(SESSION))).status).toBe(400);
    expect((await saveAnswer(jsonRequest("/api/interview/x/answers", "POST", body()), ctx("x"))).status).toBe(404);
    db.on("rpc:save_interview_answer", { error: { code: "XX000", message: "down" } });
    expect((await post(body())).status).toBe(500);
    db.on("rpc:save_interview_answer", saved(true)).on("from:answers", { data: null });
    expect((await post(body())).status).toBe(500);
    state.client = fakeSupabase({ userId: null }).client;
    expect((await post(body())).status).toBe(401);
  });
});

describe("POST /api/interview/{id}/end (end the session)", () => {
  const post = (id = SESSION) => end(jsonRequest(`/api/interview/${id}/end`, "POST"), ctx(id));

  it("ends an in-progress session", async () => {
    db.on("from:interview_sessions", { data: { id: SESSION, status: "completed", ended_at: "2026-12-10T01:20:00Z" } });
    expect((await read(await post())).json).toEqual({ id: SESSION, status: "completed", endedAt: "2026-12-10T01:20:00Z" });
    expect(db.calls[0].steps).toContainEqual(["eq", ["status", "in_progress"]]);
  });

  it("pressing End again returns the current status without changing it", async () => {
    db.on("from:interview_sessions", { data: null }, { data: { id: SESSION, status: "completed", ended_at: "t" } });
    expect((await read(await post())).json.status).toBe("completed");
  });

  it("404 for another user's session or a bad id; 500 on database errors; 401 signed out", async () => {
    db.on("from:interview_sessions", { data: null }, { data: null });
    expect((await post()).status).toBe(404);
    expect((await post("nope")).status).toBe(404);
    db.on("from:interview_sessions", { error: { message: "down" } });
    expect((await post()).status).toBe(500);
    db.on("from:interview_sessions", { data: null }, { error: { message: "down" } });
    expect((await post()).status).toBe(500);
    state.client = fakeSupabase({ userId: null }).client;
    expect((await post()).status).toBe(401);
  });
});

describe("without Supabase configuration", () => {
  it("every interview route answers 500 SERVER_ERROR", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const [a, b, c, d] = await Promise.all([
      import("@/app/api/interview/route"),
      import("@/app/api/interview/[id]/route"),
      import("@/app/api/interview/[id]/answers/route"),
      import("@/app/api/interview/[id]/end/route"),
    ]);
    const r = jsonRequest(`/api/interview/${SESSION}`, "POST", {});
    const statuses = [(await a.POST(r)).status, (await b.GET(r, ctx(SESSION))).status, (await c.POST(r, ctx(SESSION))).status, (await d.POST(r, ctx(SESSION))).status];
    expect(statuses).toEqual([500, 500, 500, 500]);
    vi.unstubAllEnvs();
  });
});
