// UA-04 Settings, Data & Security – GET/PATCH /api/settings and DELETE /api/settings/data (UC-17).
// Database and auth are faked (tests/unit/support/fake-supabase.ts); the real route code, request checks
// and lib/interview/http.ts (cookie and Bearer sign-in) run. Cases: normal, boundary (BVA), error.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, jsonRequest, ORIGIN } from "../support/fake-supabase";

const state = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://unit-test.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "unit-test-anon-key";
  return { cookieClient: null as unknown, bearerClient: null as unknown, bearerArgs: [] as unknown[] };
});
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => state.cookieClient }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: (...args: unknown[]) => {
    state.bearerArgs = args;
    return state.bearerClient;
  },
}));

import { GET, PATCH } from "@/app/api/settings/route";
import { DELETE } from "@/app/api/settings/data/route";

const USER = "00000000-0000-4000-8000-0000000000a1";
let db: ReturnType<typeof fakeSupabase>;
beforeEach(() => {
  db = fakeSupabase({ userId: USER });
  state.cookieClient = db.client;
});
afterEach(() => vi.unstubAllEnvs());

const body = async (response: Response) => ({ status: response.status, json: await response.json(), cache: response.headers.get("cache-control") });

describe("GET /api/settings", () => {
  it("returns the preferred language of the signed-in user, never cached", async () => {
    db.on("from:profiles", { data: { preferred_language: "en" } });
    const res = await body(await GET(jsonRequest("/api/settings", "GET")));
    expect(res).toEqual({ status: 200, json: { preferredLanguage: "en" }, cache: "no-store" });
    expect(db.calls[0].steps).toContainEqual(["eq", ["id", USER]]);
  });

  it("401 when there is no signed-in user", async () => {
    state.cookieClient = fakeSupabase({ userId: null }).client;
    expect((await GET(jsonRequest("/api/settings", "GET"))).status).toBe(401);
  });

  it("404 when the profile row is missing and 500 when the read fails", async () => {
    db.on("from:profiles", { data: null }, { error: { message: "boom" } });
    expect((await GET(jsonRequest("/api/settings", "GET"))).status).toBe(404);
    expect((await GET(jsonRequest("/api/settings", "GET"))).status).toBe(500);
  });

  it("accepts an Authorization: Bearer token (Postman, scripts) and refuses a malformed one", async () => {
    const bearer = fakeSupabase({ userId: USER }).on("from:profiles", { data: { preferred_language: "vi" } });
    state.bearerClient = bearer.client;
    const ok = await GET(jsonRequest("/api/settings", "GET", undefined, { authorization: "Bearer abc.def.ghi" }));
    expect(ok.status).toBe(200);
    expect(JSON.stringify(state.bearerArgs)).toContain("Bearer abc.def.ghi");

    state.bearerClient = fakeSupabase({ claimsThrow: true }).client;
    expect((await GET(jsonRequest("/api/settings", "GET", undefined, { authorization: "Bearer broken" }))).status).toBe(401);
    state.bearerClient = fakeSupabase({ userId: null }).client;
    expect((await GET(jsonRequest("/api/settings", "GET", undefined, { authorization: "Bearer expired" }))).status).toBe(401);
  });
});

describe("PATCH /api/settings", () => {
  it("saves vi or en for the caller only", async () => {
    db.on("from:profiles", { data: { preferred_language: "vi" } });
    const res = await body(await PATCH(jsonRequest("/api/settings", "PATCH", { preferredLanguage: "vi" })));
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ preferredLanguage: "vi" });
    expect(db.calls[0].steps).toEqual(expect.arrayContaining([["update", [{ preferred_language: "vi" }]], ["eq", ["id", USER]]]));
  });

  it.each([
    ["another language", { preferredLanguage: "fr" }],
    ["upper case", { preferredLanguage: "EN" }],
    ["an extra field", { preferredLanguage: "en", userId: "someone-else" }],
    ["an empty object", {}],
    ["an array", ["en"]],
    ["invalid JSON", "{not json"],
  ])("400 for %s, nothing is written", async (_, input) => {
    const res = await PATCH(jsonRequest("/api/settings", "PATCH", input));
    expect(res.status).toBe(400);
    expect(db.calls).toHaveLength(0);
  });

  it("403 for a cross-site request before touching auth or the database", async () => {
    expect((await PATCH(jsonRequest("/api/settings", "PATCH", { preferredLanguage: "en" }, { origin: "https://evil.example" }))).status).toBe(403);
    expect((await PATCH(jsonRequest("/api/settings", "PATCH", { preferredLanguage: "en" }, { "sec-fetch-site": "cross-site" }))).status).toBe(403);
    expect(db.calls).toHaveLength(0);
  });

  it("401 signed out, 404 no profile, 500 write error", async () => {
    state.cookieClient = fakeSupabase({ userId: null }).client;
    expect((await PATCH(jsonRequest("/api/settings", "PATCH", { preferredLanguage: "en" }))).status).toBe(401);
    state.cookieClient = db.client;
    db.on("from:profiles", { data: null }, { error: { message: "x" } });
    expect((await PATCH(jsonRequest("/api/settings", "PATCH", { preferredLanguage: "en" }))).status).toBe(404);
    expect((await PATCH(jsonRequest("/api/settings", "PATCH", { preferredLanguage: "en" }))).status).toBe(500);
  });
});

describe("DELETE /api/settings/data (UC-17)", () => {
  const remove = (input: unknown, headers?: Record<string, string>) => DELETE(jsonRequest("/api/settings/data", "DELETE", input, headers));

  it("deletes the caller's practice data through delete_own_practice_data and returns the counts", async () => {
    db.on("rpc:delete_own_practice_data", { data: { sessionsDeleted: 3, analysesDeleted: 2 } });
    const res = await body(await remove({ confirmation: "DELETE" }));
    expect(res).toEqual({ status: 200, json: { sessionsDeleted: 3, analysesDeleted: 2 }, cache: "no-store" });
    expect(db.calls.map((c) => c.name)).toEqual(["delete_own_practice_data"]);
  });

  it("AF3: nothing to delete still succeeds with 0", async () => {
    db.on("rpc:delete_own_practice_data", { data: { sessionsDeleted: 0, analysesDeleted: 0 } });
    expect((await body(await remove({ confirmation: "DELETE" }))).json).toEqual({ sessionsDeleted: 0, analysesDeleted: 0 });
  });

  it.each([
    ["lower case", { confirmation: "delete" }],
    ["a trailing space", { confirmation: "DELETE " }],
    ["one letter short", { confirmation: "DELET" }],
    ["an extra field", { confirmation: "DELETE", userId: "other" }],
    ["no body", undefined],
    ["null", null],
  ])("AF4: %s does not delete anything (400)", async (_, input) => {
    const res = await remove(input);
    expect(res.status).toBe(400);
    expect(db.calls).toHaveLength(0);
  });

  it("403 for another origin, 401 when signed out", async () => {
    expect((await remove({ confirmation: "DELETE" }, { origin: "https://evil.example" })).status).toBe(403);
    state.cookieClient = fakeSupabase({ userId: null }).client;
    expect((await remove({ confirmation: "DELETE" })).status).toBe(401);
  });

  it("AF2: a database error is never reported as deleted", async () => {
    db.on("rpc:delete_own_practice_data", { error: { code: "XX000", message: "deadlock" } });
    const res = await body(await remove({ confirmation: "DELETE" }));
    expect(res.status).toBe(500);
    expect(res.json.error.message).toMatch(/Không xóa được/);
  });

  it.each(["42883", "PGRST202"])("503 when the delete function is missing (%s)", async (code) => {
    db.on("rpc:delete_own_practice_data", { error: { code, message: "function does not exist" } });
    expect((await remove({ confirmation: "DELETE" })).status).toBe(503);
  });
});

describe("without Supabase configuration", () => {
  it("every settings route answers 503 instead of crashing", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    const settings = await import("@/app/api/settings/route");
    const data = await import("@/app/api/settings/data/route");
    expect((await settings.GET(jsonRequest("/api/settings", "GET"))).status).toBe(503);
    expect((await settings.PATCH(jsonRequest("/api/settings", "PATCH", { preferredLanguage: "en" }))).status).toBe(503);
    expect((await data.DELETE(jsonRequest("/api/settings/data", "DELETE", { confirmation: "DELETE" }))).status).toBe(503);
  });
});

it("the request helper builds same-origin requests", () => {
  expect(new URL(jsonRequest("/x", "GET").url).origin).toBe(ORIGIN);
});
