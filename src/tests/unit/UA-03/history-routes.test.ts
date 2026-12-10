// UA-03 History – GET /api/history, GET /api/bookmarks, PUT/DELETE /api/bookmarks/{questionId}.
// Auth and database are faked; the real request validation (type, from, to) and error mapping run.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, jsonRequest } from "../support/fake-supabase";

const state = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://unit-test.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "unit-test-anon-key";
  return { client: null as unknown };
});
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => state.client }));

import { GET as history } from "@/app/api/history/route";
import { GET as bookmarks } from "@/app/api/bookmarks/route";
import { DELETE as unmark, PUT as mark } from "@/app/api/bookmarks/[questionId]/route";

const QUESTION = "8f14e45f-ceea-467a-9575-6b6e0f0f8d11";
let db: ReturnType<typeof fakeSupabase>;
beforeEach(() => {
  db = fakeSupabase({ userId: "00000000-0000-4000-8000-0000000000a3" });
  state.client = db.client;
});
const read = async (res: Response) => ({ status: res.status, json: await res.json(), cache: res.headers.get("cache-control") });
const args = () => (db.calls.at(-1)?.steps[0][1] as unknown[])[0];

describe("GET /api/history (UC-11)", () => {
  it("no filter: every session of the caller", async () => {
    db.on("rpc:read_interview_history", { data: { sessions: [{ id: "s1" }] } });
    const res = await read(await history(jsonRequest("/api/history", "GET")));
    expect(res).toEqual({ status: 200, json: { sessions: [{ id: "s1" }] }, cache: "no-store" });
    expect(args()).toEqual({ p_type: null, p_from: null, p_to: null });
  });

  it("type and date range are passed on; the same day for from and to is allowed (boundary)", async () => {
    db.on("rpc:read_interview_history", { data: { sessions: [] } });
    await history(jsonRequest("/api/history?type=behavioral&from=2026-12-01&to=2026-12-01", "GET"));
    expect(args()).toEqual({ p_type: "behavioral", p_from: "2026-12-01", p_to: "2026-12-01" });
  });

  it.each([
    ["an unknown type", "?type=coding"],
    ["an unknown parameter", "?sort=asc"],
    ["a repeated parameter", "?type=hr&type=technical"],
    ["from after to", "?from=2026-12-02&to=2026-12-01"],
    ["an impossible date", "?from=2026-02-30"],
    ["a date in another format", "?to=01/12/2026"],
  ])("400 BAD_INPUT for %s, the database is not called", async (_, query) => {
    const res = await read(await history(jsonRequest(`/api/history${query}`, "GET")));
    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe("BAD_INPUT");
    expect(db.calls).toHaveLength(0);
  });

  it("401 when signed out", async () => {
    state.client = fakeSupabase({ userId: null }).client;
    expect((await history(jsonRequest("/api/history", "GET"))).status).toBe(401);
  });

  it("503 when the history function is not migrated, 500 for other database errors (UC-11 AF4)", async () => {
    db.on("rpc:read_interview_history", { error: { code: "PGRST202" } }, { error: { code: "XX000" } });
    const missing = await read(await history(jsonRequest("/api/history", "GET")));
    expect([missing.status, missing.json.error.code]).toEqual([503, "DATABASE_NOT_READY"]);
    const failed = await read(await history(jsonRequest("/api/history", "GET")));
    expect([failed.status, failed.json.error.code]).toEqual([500, "SERVER_ERROR"]);
  });
});

describe("bookmarks (UC-12)", () => {
  const ctx = (questionId: string) => ({ params: Promise.resolve({ questionId }) });

  it("lists the caller's bookmarks", async () => {
    db.on("rpc:read_question_bookmarks", { data: { bookmarks: [] } });
    expect((await read(await bookmarks(jsonRequest("/api/bookmarks", "GET")))).json).toEqual({ bookmarks: [] });
  });

  it("PUT adds and DELETE removes one question", async () => {
    db.on("rpc:set_question_bookmark", { data: { questionId: QUESTION, bookmarked: true } });
    expect((await mark(jsonRequest(`/api/bookmarks/${QUESTION}`, "PUT"), ctx(QUESTION))).status).toBe(200);
    expect(args()).toEqual({ p_question_id: QUESTION, p_completed: true });
    await unmark(jsonRequest(`/api/bookmarks/${QUESTION}`, "DELETE"), ctx(QUESTION));
    expect(args()).toEqual({ p_question_id: QUESTION, p_completed: false });
  });

  it.each(["not-a-uuid", "", `${QUESTION}x`])("400 for question id %j", async (id) => {
    expect((await mark(jsonRequest("/api/bookmarks/x", "PUT"), ctx(id))).status).toBe(400);
    expect(db.calls).toHaveLength(0);
  });

  it("404 for a question of another user (the function answers NOT_FOUND)", async () => {
    db.on("rpc:set_question_bookmark", { data: { error: "NOT_FOUND" } });
    const res = await read(await mark(jsonRequest(`/api/bookmarks/${QUESTION}`, "PUT"), ctx(QUESTION)));
    expect(res.status).toBe(404);
  });

  it("UC-12 AF3: a database failure is reported, never as saved", async () => {
    db.on("rpc:set_question_bookmark", { error: { code: "XX000" } });
    const res = await read(await unmark(jsonRequest(`/api/bookmarks/${QUESTION}`, "DELETE"), ctx(QUESTION)));
    expect(res.status).toBe(500);
    expect(res.json.error.code).toBe("SERVER_ERROR");
    expect(res.json.bookmarked).toBeUndefined();
  });
});

describe("without Supabase configuration", () => {
  it("503 DATABASE_NOT_READY", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const route = await import("@/app/api/history/route");
    const res = await route.GET(jsonRequest("/api/history", "GET"));
    expect(res.status).toBe(503);
    vi.unstubAllEnvs();
  });
});
