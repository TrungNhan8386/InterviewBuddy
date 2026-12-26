// UA-02 Report, PDF & Share – the database access of lib/report (report and share repositories, the
// public share reader) with a fake Supabase client, plus the report-service and summary-provider
// paths the legacy tests do not reach. Cases: normal, boundary, error.
import { describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "../support/fake-supabase";
import { buildSampleReport, questions, session, SESSION_ID } from "../support/report-fixture.mjs";
import { ReportError, createReportRepository, createReportService } from "@/lib/report/report-service.mjs";
import { ShareError, createShareRepository, createShareService, createSharedReportReader } from "@/lib/report/report-share.mjs";
import { ReportSummaryError, createReportSummaryProvider } from "@/lib/report/report-summary.mjs";

const TOKEN = "A".repeat(43);
// The .d.mts files describe the repositories as `unknown` (only the routes use them); the tests call their methods.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Repo = Record<string, (...args: any[]) => Promise<any>>;

describe("report repository (RLS client of the signed-in user)", () => {
  it("reads session, questions, saved report and saves with upsert on session_id", async () => {
    const db = fakeSupabase()
      .on("from:interview_sessions", { data: session() })
      .on("from:questions", { data: questions() })
      .on("from:reports", { data: { summary: "x" } }, { data: { created_at: "2026-12-01T03:13:00Z" } }, { data: null });
    const repo = createReportRepository(db.client) as Repo;
    expect((await repo.session(SESSION_ID)).id).toBe(SESSION_ID);
    expect(await repo.questions(SESSION_ID)).toHaveLength(2);
    expect(await repo.savedReport(SESSION_ID)).toEqual({ summary: "x" });
    expect(await repo.save({ session_id: SESSION_ID })).toEqual({ created_at: "2026-12-01T03:13:00Z" });
    await repo.refreshShared(SESSION_ID, { overview: {} });
    const upsert = db.calls.find((c) => c.steps.some(([m]) => m === "upsert"))!;
    expect(upsert.steps).toContainEqual(["upsert", [{ session_id: SESSION_ID }, { onConflict: "session_id" }]]);
    const refresh = db.calls.at(-1)!;
    expect(refresh.steps).toContainEqual(["not", ["share_token", "is", null]]);
  });

  it("previous: the latest earlier report with a score; none for an unfinished session", async () => {
    const db = fakeSupabase().on("from:interview_sessions",
      { data: [{ id: "p0", reports: [] }, { id: "p1", reports: [{ overall_score: null }] }, { id: "p2", reports: { overall_score: "6.5" } }] },
      { data: null });
    const repo = createReportRepository(db.client) as Repo;
    expect(await repo.previous(session())).toEqual({ sessionId: "p2", overallScore: 6.5 });
    expect(await repo.previous(session())).toBeNull();
    expect(await repo.previous(session({ ended_at: null }))).toBeNull();
  });

  it("any database error becomes ReportError SERVER_ERROR (500)", async () => {
    const repo = createReportRepository(fakeSupabase().on("from:interview_sessions", { error: { message: "down" } }).client) as Repo;
    await expect(repo.session(SESSION_ID)).rejects.toMatchObject({ name: "ReportError", code: "SERVER_ERROR", status: 500 });
  });
});

describe("report service paths", () => {
  const repository = (saved: unknown, refreshShared?: () => Promise<void>) => ({
    session: async () => session(),
    questions: async () => questions(),
    savedReport: async () => saved,
    previous: async () => null,
    save: async () => null,
    refreshShared,
  });

  it("UC-14: a saved report whose summary failed is not retried without ?retry=summary (no AI call)", async () => {
    const consume = vi.fn();
    const provider = { summarize: vi.fn() };
    const report = await createReportService({ repository: repository({ summary: null, strengths: null }), provider, consume, now: () => new Date("2026-12-02T00:00:00Z") })(SESSION_ID);
    expect(report.summary).toEqual({ status: "unavailable", errorCode: "SUMMARY_NOT_GENERATED", text: null, strengths: [], improvements: [] });
    expect(report.generatedAt).toBe("2026-12-02T00:00:00.000Z");
    expect(consume).not.toHaveBeenCalled();
    expect(provider.summarize).not.toHaveBeenCalled();
  });

  it("an unexpected error while building is not hidden", async () => {
    const broken = { ...repository(null), questions: async () => [{ position: 1, answers: { feedbacks: { get content_score() { throw new TypeError("bad row"); } } } }] };
    await expect(createReportService({ repository: broken, provider: { summarize: vi.fn() }, consume: vi.fn() })(SESSION_ID)).rejects.toThrow();
  });

  it("a shared report refreshes the mentor copy; a failure there never breaks the owner's report", async () => {
    const refresh = vi.fn(async () => { throw new Error("db down"); });
    const saved = { summary: "Tốt.", strengths: [], improvements: [], share_token: TOKEN };
    const report = await createReportService({ repository: repository(saved, refresh), provider: { summarize: vi.fn() }, consume: vi.fn() })(SESSION_ID);
    expect(report.summary.status).toBe("ready");
    expect(refresh).toHaveBeenCalledOnce();
  });
});

describe("share repository and service (UC-15)", () => {
  it("find: null for another user's session; the report row from an array or an object", async () => {
    const db = fakeSupabase().on("from:interview_sessions",
      { data: null },
      { data: { status: "completed", reports: [{ share_token: TOKEN, shared_at: "t" }] } },
      { data: { status: "completed", reports: [] } });
    const repo = createShareRepository(db.client) as Repo;
    expect(await repo.find(SESSION_ID)).toBeNull();
    expect(await repo.find(SESSION_ID)).toEqual({ status: "completed", report: { share_token: TOKEN, shared_at: "t" } });
    expect(await repo.find(SESSION_ID)).toEqual({ status: "completed", report: null });
  });

  it("setLink only fills an empty link; clearLink empties all three columns", async () => {
    const db = fakeSupabase().on("from:reports", { data: [{ share_token: TOKEN, shared_at: "t" }] }, { data: [] }, { data: null });
    const repo = createShareRepository(db.client) as Repo;
    expect(await repo.setLink(SESSION_ID, { token: TOKEN, sharedAt: "t", report: {} })).toEqual({ share_token: TOKEN, shared_at: "t" });
    expect(db.calls[0].steps).toContainEqual(["is", ["share_token", null]]);
    expect(await repo.setLink(SESSION_ID, { token: TOKEN, sharedAt: "t", report: {} })).toBeNull();
    await repo.clearLink(SESSION_ID);
    expect(db.calls.at(-1)!.steps).toContainEqual(["update", [{ share_token: null, shared_at: null, shared_report: null }]]);
    const failing = createShareRepository(fakeSupabase().on("from:reports", { error: { message: "x" } }).client) as Repo;
    await expect(failing.clearLink(SESSION_ID)).rejects.toMatchObject({ name: "ShareError", code: "SERVER_ERROR" });
  });

  it("two quick clicks: when another request made the link first, that link is returned", async () => {
    const report = await buildSampleReport();
    let finds = 0;
    const repository = {
      find: async () => (++finds === 1 ? { status: "completed", report: { share_token: null } } : { status: "completed", report: { share_token: TOKEN, shared_at: "t" } }),
      setLink: async () => null,
      clearLink: vi.fn(),
    };
    const share = createShareService({ repository, getReport: async () => report });
    expect(await share.create(SESSION_ID)).toEqual({ created: false, link: { shared: true, token: TOKEN, url: `/share/${TOKEN}`, sharedAt: "t" } });
  });

  it("if the link is still missing after the race, the error is SERVER_ERROR", async () => {
    const report = await buildSampleReport();
    const repository = { find: async () => ({ status: "completed", report: { share_token: null } }), setLink: async () => null, clearLink: vi.fn() };
    await expect(createShareService({ repository, getReport: async () => report }).create(SESSION_ID)).rejects.toMatchObject({ code: "SERVER_ERROR", status: 500 });
  });

  it("revoking a report that is not shared changes nothing", async () => {
    const clearLink = vi.fn();
    const share = createShareService({ repository: { find: async () => ({ status: "completed", report: null }), setLink: vi.fn(), clearLink }, getReport: vi.fn() });
    expect(await share.revoke(SESSION_ID)).toEqual({ shared: false, token: null, url: null, sharedAt: null });
    expect(clearLink).not.toHaveBeenCalled();
  });
});

describe("shared report reader (UC-16, anon key)", () => {
  it("returns the copy of a valid token, from an array or a single row", async () => {
    const db = fakeSupabase().on("rpc:get_shared_report", { data: [{ shared_at: "t", report: { a: 1 } }] }, { data: { shared_at: "t", report: { a: 2 } } });
    const read = createSharedReportReader(db.client);
    expect(await read(TOKEN)).toEqual({ sharedAt: "t", report: { a: 1 } });
    expect(await read(TOKEN)).toEqual({ sharedAt: "t", report: { a: 2 } });
    expect(db.calls[0].steps[0]).toEqual(["args", [{ p_token: TOKEN }]]);
  });

  it.each(["", "short", "A".repeat(42), "A".repeat(44), `${"A".repeat(42)}+`])("malformed token %j → LINK_NOT_AVAILABLE without a query", async (token) => {
    const db = fakeSupabase();
    await expect(createSharedReportReader(db.client)(token)).rejects.toMatchObject({ code: "LINK_NOT_AVAILABLE", status: 404 });
    expect(db.calls).toHaveLength(0);
  });

  it("revoked / unknown token → LINK_NOT_AVAILABLE; database error → SERVER_ERROR", async () => {
    const db = fakeSupabase().on("rpc:get_shared_report", { data: [] }, { error: { message: "x" } });
    const read = createSharedReportReader(db.client);
    await expect(read(TOKEN)).rejects.toMatchObject({ code: "LINK_NOT_AVAILABLE" });
    await expect(read(TOKEN)).rejects.toBeInstanceOf(ShareError);
  });
});

describe("report summary provider (Gemini) errors", () => {
  const input = { language: "vi" };
  const envelope = (parts: unknown, finishReason = "STOP") => Response.json({ candidates: [{ finishReason, content: { parts } }] });
  const provider = (response: Response | Error, env: Record<string, string> = { GEMINI_API_KEY: "k", GEMINI_MODEL: "gemini-test" }) =>
    createReportSummaryProvider({ env, fetchImpl: async () => { if (response instanceof Error) throw response; return response; } });

  it("AI_NOT_CONFIGURED without a key, AI_CONFIGURATION_ERROR for a bad model name", async () => {
    await expect(provider(Response.json({}), {}).summarize(input)).rejects.toMatchObject({ code: "AI_NOT_CONFIGURED" });
    await expect(provider(Response.json({}), { GEMINI_API_KEY: "k", GEMINI_MODEL: "bad model!" }).summarize(input)).rejects.toMatchObject({ code: "AI_CONFIGURATION_ERROR" });
  });

  it.each([
    ["no parts", envelope(null)],
    ["finish reason MAX_TOKENS", envelope([{ text: "{}" }], "MAX_TOKENS")],
    ["empty text", envelope([{ text: "" }])],
    ["text that is not JSON", envelope([{ text: "{not json" }])],
    ["JSON of the wrong shape", envelope([{ text: JSON.stringify({ text: 1 }) }])],
  ])("INVALID_OUTPUT for %s", async (_, response) => {
    await expect(provider(response).summarize(input)).rejects.toMatchObject({ code: "INVALID_OUTPUT" });
  });

  it.each([
    [429, "AI_RATE_LIMITED"],
    [403, "AI_CONFIGURATION_ERROR"],
    [503, "AI_UNAVAILABLE"],
  ])("HTTP %s → %s", async (status, code) => {
    await expect(provider(new Response("provider said: secret input", { status })).summarize(input)).rejects.toMatchObject({ code });
  });

  it("network failure → AI_UNAVAILABLE", async () => {
    await expect(provider(new TypeError("fetch failed")).summarize(input)).rejects.toBeInstanceOf(ReportSummaryError);
  });
});

it("ReportError keeps code and status", () => {
  const Ctor = ReportError as unknown as new (code: string, status: number) => Error;
  expect(new Ctor("NOT_FOUND", 404)).toMatchObject({ code: "NOT_FOUND", status: 404 });
});
