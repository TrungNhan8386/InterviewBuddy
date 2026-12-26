// UA-02 Report, PDF & Share – route handlers: GET /api/report/{id}, GET /api/report/{id}/pdf,
// GET/POST/DELETE /api/report/{id}/share and GET /api/share/{token}.
// The report and share services are replaced by controllable fakes (their logic is tested in
// report-data.test.ts and the legacy report*.test.mjs); the real routes, error mapping, headers and
// PDF rendering run. The PDF route must never call the AI (UC-14).
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "../support/fake-supabase";
import { buildSampleReport, SESSION_ID } from "../support/report-fixture.mjs";

const state = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://unit-test.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "unit-test-anon-key";
  return {
    client: null as unknown,
    anonClient: null as unknown,
    anonArgs: [] as unknown[],
    getReport: vi.fn(),
    share: { status: vi.fn(), create: vi.fn(), revoke: vi.fn() },
  };
});
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => state.client }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: (...args: unknown[]) => {
    state.anonArgs = args;
    return state.anonClient;
  },
}));
vi.mock("@/lib/report/report-service.mjs", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createReportService: () => state.getReport,
}));
vi.mock("@/lib/report/report-share.mjs", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createShareService: () => state.share,
}));

import { GET as getReportRoute } from "@/app/api/report/[sessionId]/route";
import { GET as getPdf } from "@/app/api/report/[sessionId]/pdf/route";
import { DELETE as revokeShare, GET as shareStatus, POST as createShare } from "@/app/api/report/[sessionId]/share/route";
import { GET as readShared } from "@/app/api/share/[token]/route";
import { ReportError } from "@/lib/report/report-service.mjs";
import { ShareError } from "@/lib/report/report-share.mjs";

// The .mjs error classes take (code, status); TypeScript only sees the Error constructor.
const shareError = (code: string, status: number) => new (ShareError as unknown as new (c: string, s: number) => Error)(code, status);
const reportError = (code: string, status: number) => new (ReportError as unknown as new (c: string, s: number) => Error)(code, status);
const TOKEN = "Zx9_".repeat(10) + "abc";
const req = (path: string, method = "GET") => new NextRequest(`http://localhost:3000${path}`, { method });
const ctx = (sessionId: string) => ({ params: Promise.resolve({ sessionId }) }) as never;
const realService = async () => (await vi.importActual<typeof import("@/lib/report/report-service.mjs")>("@/lib/report/report-service.mjs")).createReportService;
const sample = async (summary = true) => buildSampleReport({ summary, createService: await realService() });
const read = async (res: Response) => ({ status: res.status, json: await res.json(), cache: res.headers.get("cache-control") });

beforeEach(() => {
  state.client = fakeSupabase({ userId: "00000000-0000-4000-8000-0000000000a2" }).client;
  state.getReport.mockReset();
  for (const fn of Object.values(state.share)) fn.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("GET /api/report/{sessionId} (UC-09)", () => {
  it("200 with the report, never cached; ?retry=summary is passed on", async () => {
    const report = await sample();
    state.getReport.mockResolvedValue(report);
    const res = await read(await getReportRoute(req(`/api/report/${SESSION_ID}?retry=summary`), ctx(SESSION_ID)));
    expect(res.status).toBe(200);
    expect(res.json.sessionId).toBe(SESSION_ID);
    expect(res.cache).toBe("no-store");
    expect(state.getReport).toHaveBeenCalledWith(SESSION_ID, expect.objectContaining({ retrySummary: true }));
  });

  it.each([
    ["NOT_FOUND", 404],
    ["SESSION_NOT_COMPLETED", 409],
    ["NO_SCORED_ANSWERS", 409],
  ])("%s → %s", async (code, status) => {
    state.getReport.mockRejectedValue(reportError(code, status));
    const res = await read(await getReportRoute(req(`/api/report/${SESSION_ID}`), ctx(SESSION_ID)));
    expect([res.status, res.json.error.code]).toEqual([status, code]);
  });

  it("an unknown id is 404 without a query; signed out is 401; an unexpected error is 500", async () => {
    expect((await getReportRoute(req("/api/report/abc"), ctx("abc"))).status).toBe(404);
    expect(state.getReport).not.toHaveBeenCalled();
    state.getReport.mockRejectedValue(new Error("boom"));
    expect((await getReportRoute(req(`/api/report/${SESSION_ID}`), ctx(SESSION_ID))).status).toBe(500);
    state.client = fakeSupabase({ userId: null }).client;
    expect((await getReportRoute(req(`/api/report/${SESSION_ID}`), ctx(SESSION_ID))).status).toBe(401);
  });
});

describe("GET /api/report/{sessionId}/pdf (UC-14)", () => {
  it("returns a PDF attachment with Vietnamese text, private and not cached; no retry of the AI summary", async () => {
    state.getReport.mockResolvedValue(await sample(false));
    const res = await getPdf(req(`/api/report/${SESSION_ID}/pdf`), ctx(SESSION_ID));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="interviewbuddy-[^"]+\.pdf"$/);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    expect(state.getReport).toHaveBeenCalledWith(SESSION_ID, expect.not.objectContaining({ retrySummary: true }));
  });

  it("409 when the report is not ready: no file is created", async () => {
    state.getReport.mockRejectedValue(reportError("NO_SCORED_ANSWERS", 409));
    const res = await getPdf(req(`/api/report/${SESSION_ID}/pdf`), ctx(SESSION_ID));
    expect(res.status).toBe(409);
    expect(res.headers.get("content-type")).toContain("application/json");
  });

  it("404 for a bad id, 401 signed out, 500 unexpected", async () => {
    expect((await getPdf(req("/api/report/x/pdf"), ctx("x"))).status).toBe(404);
    state.getReport.mockRejectedValue(new Error("render failed"));
    expect((await getPdf(req(`/api/report/${SESSION_ID}/pdf`), ctx(SESSION_ID))).status).toBe(500);
    state.client = fakeSupabase({ userId: null }).client;
    expect((await getPdf(req(`/api/report/${SESSION_ID}/pdf`), ctx(SESSION_ID))).status).toBe(401);
  });
});

describe("/api/report/{sessionId}/share (UC-15)", () => {
  const link = { shared: true, token: TOKEN, url: `/share/${TOKEN}`, sharedAt: "2026-12-01T03:20:00Z" };

  it("GET: private by default (no link)", async () => {
    state.share.status.mockResolvedValue({ shared: false, token: null, url: null, sharedAt: null });
    expect((await read(await shareStatus(req(`/api/report/${SESSION_ID}/share`), ctx(SESSION_ID)))).json.shared).toBe(false);
  });

  it("POST creates (201), POST again returns the same link (200)", async () => {
    state.share.create.mockResolvedValueOnce({ created: true, link }).mockResolvedValueOnce({ created: false, link });
    const first = await read(await createShare(req(`/api/report/${SESSION_ID}/share`, "POST"), ctx(SESSION_ID)));
    const again = await read(await createShare(req(`/api/report/${SESSION_ID}/share`, "POST"), ctx(SESSION_ID)));
    expect([first.status, again.status]).toEqual([201, 200]);
    expect(again.json.token).toBe(first.json.token);
  });

  it("DELETE revokes", async () => {
    state.share.revoke.mockResolvedValue({ shared: false, token: null, url: null, sharedAt: null });
    expect((await read(await revokeShare(req(`/api/report/${SESSION_ID}/share`, "DELETE"), ctx(SESSION_ID)))).json.shared).toBe(false);
  });

  it.each([
    [shareError("REPORT_NOT_READY", 409), 409, "REPORT_NOT_READY"],
    [shareError("NOT_FOUND", 404), 404, "NOT_FOUND"],
    [reportError("NO_SCORED_ANSWERS", 409), 409, "NO_SCORED_ANSWERS"],
    [new Error("db down"), 500, "SERVER_ERROR"],
  ])("errors are mapped: %s", async (error, status, code) => {
    state.share.create.mockRejectedValue(error);
    const res = await read(await createShare(req(`/api/report/${SESSION_ID}/share`, "POST"), ctx(SESSION_ID)));
    expect([res.status, res.json.error.code]).toEqual([status, code]);
  });

  it("404 for a bad id, 401 signed out", async () => {
    expect((await createShare(req("/api/report/1/share", "POST"), ctx("1"))).status).toBe(404);
    state.client = fakeSupabase({ userId: null }).client;
    expect((await revokeShare(req(`/api/report/${SESSION_ID}/share`, "DELETE"), ctx(SESSION_ID))).status).toBe(401);
  });
});

describe("GET /api/share/{token} (UC-16, no sign-in)", () => {
  const open = (token: string) => readShared(req(`/api/share/${token}`), { params: Promise.resolve({ token }) } as never);

  it("returns the shared copy with no-store, no-referrer and noindex; uses the anon key without a session", async () => {
    state.anonClient = fakeSupabase().on("rpc:get_shared_report", { data: [{ shared_at: "t", report: { sessionId: "x" } }] }).client;
    const res = await open(TOKEN);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sharedAt: "t", report: { sessionId: "x" } });
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(state.anonArgs).toEqual(["https://unit-test.supabase.co", "unit-test-anon-key", { auth: { persistSession: false, autoRefreshToken: false } }]);
  });

  it("revoked, unknown and malformed tokens all get the same 404", async () => {
    state.anonClient = fakeSupabase().on("rpc:get_shared_report", { data: [] }).client;
    const a = await read(await open(TOKEN));
    const b = await read(await open("not-a-token"));
    expect([a.status, b.status]).toEqual([404, 404]);
    expect(a.json).toEqual(b.json);
  });

  it("a database error is 500, never the report", async () => {
    state.anonClient = fakeSupabase().on("rpc:get_shared_report", { error: { message: "x" } }).client;
    expect((await read(await open(TOKEN))).json.error.code).toBe("SERVER_ERROR");
  });
});

describe("without Supabase configuration", () => {
  it("report, PDF, share and shared routes answer 500 SERVER_ERROR", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const routes = await Promise.all([
      import("@/app/api/report/[sessionId]/route"),
      import("@/app/api/report/[sessionId]/pdf/route"),
      import("@/app/api/report/[sessionId]/share/route"),
    ]);
    for (const r of routes) expect((await r.GET(req(`/api/report/${SESSION_ID}`), ctx(SESSION_ID))).status).toBe(500);
    const shared = await import("@/app/api/share/[token]/route");
    expect((await shared.GET(req("/api/share/x"), { params: Promise.resolve({ token: TOKEN }) } as never)).status).toBe(500);
    vi.unstubAllEnvs();
  });
});
