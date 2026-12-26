// UA-04 Settings, Data & Security – /auth/callback, /api/health and the Supabase helpers of lib/supabase.
// @supabase/ssr, @supabase/supabase-js, next/headers and fetch (Gemini) are faked; no network is used.
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "../support/fake-supabase";

const state = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://unit-test.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "unit-test-anon-key";
  return {
    serverClient: null as unknown,
    ssrConfig: null as null | { cookies: { getAll: () => unknown; setAll: (c: unknown[], h?: Record<string, string>) => void } },
    ssrArgs: [] as unknown[],
    browserArgs: [] as unknown[],
    adminArgs: [] as unknown[],
    cookieSets: [] as unknown[],
    cookieSetThrows: false,
  };
});
vi.mock("@supabase/ssr", () => ({
  createServerClient: (url: string, key: string, config: never) => {
    state.ssrArgs = [url, key];
    state.ssrConfig = config;
    return state.serverClient;
  },
  createBrowserClient: (...args: unknown[]) => {
    state.browserArgs = args;
    return { browser: true };
  },
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: (...args: unknown[]) => {
    state.adminArgs = args;
    return { admin: true };
  },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [{ name: "sb-token", value: "v" }],
    set: (...args: unknown[]) => {
      if (state.cookieSetThrows) throw new Error("Cookies can only be modified in a Server Action");
      state.cookieSets.push(args);
    },
  }),
}));

import { GET as callback } from "@/app/auth/callback/route";
import { GET as health } from "@/app/api/health/route";
import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { createClient as createBrowserSupabase } from "@/lib/supabase/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { updateSession } from "@/lib/supabase/proxy";
import { assertSupabaseConfigured, isSupabaseConfigured } from "@/lib/supabase/env";

const USER = "00000000-0000-4000-8000-0000000000a4";
let db: ReturnType<typeof fakeSupabase>;
beforeEach(() => {
  db = fakeSupabase({ userId: USER });
  state.serverClient = db.client;
  state.cookieSets = [];
  state.cookieSetThrows = false;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("GET /auth/callback (Google sign-in, UC-02)", () => {
  const go = async (query: string) => (await callback(new NextRequest(`http://localhost:3000/auth/callback${query}`))).headers.get("location");

  it("exchanges the code and sends the user to the dashboard", async () => {
    db.on("auth:exchange", { error: null });
    expect(await go("?code=abc")).toBe("http://localhost:3000/dashboard");
  });

  it.each([
    ["the provider cancelled", "?error=access_denied&code=abc"],
    ["there is no code", ""],
    ["the code is empty", "?code="],
  ])("back to /login?error=auth_callback when %s", async (_, query) => {
    expect(await go(query)).toBe("http://localhost:3000/login?error=auth_callback");
  });

  it("back to /login when the exchange fails or throws", async () => {
    db.on("auth:exchange", { error: { message: "invalid grant" } });
    expect(await go("?code=used")).toContain("/login?error=auth_callback");
    state.serverClient = { auth: { exchangeCodeForSession: async () => { throw new Error("network"); } } };
    expect(await go("?code=abc")).toContain("/login?error=auth_callback");
  });
});

describe("GET /api/health", () => {
  const call = async (query = "") => {
    const res = await health(new NextRequest(`http://localhost:3000/api/health${query}`));
    return { status: res.status, json: await res.json() };
  };
  const geminiReplies = (...responses: (Response | Error)[]) => {
    const fetchMock = vi.fn(async () => {
      const next = responses.length > 1 ? responses.shift()! : responses[0];
      if (next instanceof Error) throw next;
      return next.clone();
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };
  beforeEach(() => {
    vi.stubEnv("GEMINI_API_KEY", "unit-test-gemini-key");
    vi.stubEnv("GEMINI_MODEL", "gemini-test");
  });

  it("200 when the database, auth and the Gemini model are reachable; never returns the key", async () => {
    db.on("from:profiles", { error: null, count: 1 });
    const fetchMock = geminiReplies(Response.json({ name: "models/gemini-test" }));
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.json.ok).toBe(true);
    expect(res.json.supabase).toEqual({ database: { status: "ok" }, auth: { status: "ok", detail: "signed in" } });
    expect(res.json.gemini.generate.status).toBe("skipped");
    expect(JSON.stringify(res.json)).not.toContain("unit-test-gemini-key");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("503 when the database answers with an error", async () => {
    db.on("from:profiles", { error: { message: "relation does not exist" } });
    geminiReplies(Response.json({}));
    const res = await call();
    expect(res.status).toBe(503);
    expect(res.json.supabase.database).toEqual({ status: "error", detail: "relation does not exist" });
  });

  it("503 when the Supabase client throws, or Gemini settings are missing", async () => {
    state.serverClient = { from: () => { throw new Error("fetch failed"); } };
    vi.stubEnv("GEMINI_API_KEY", "");
    const res = await call();
    expect(res.status).toBe(503);
    expect(res.json.supabase.database.detail).toBe("fetch failed");
    expect(res.json.gemini.model.status).toBe("error");
    expect(res.json.gemini.modelName).toBe("gemini-test");
  });

  it("reports an unknown model and an unreachable Gemini as errors", async () => {
    db.on("from:profiles", { error: null });
    geminiReplies(Response.json({ error: { message: "model not found" } }, { status: 404 }));
    expect((await call()).json.gemini.model).toEqual({ status: "error", detail: "404 model not found" });
    geminiReplies(new Error("getaddrinfo ENOTFOUND"));
    expect((await call()).json.gemini.model).toEqual({ status: "error", detail: "getaddrinfo ENOTFOUND" });
    geminiReplies(new Response("not json", { status: 500 }));
    expect((await call()).json.gemini.model).toEqual({ status: "error", detail: "500" });
  });

  it("?ai=1 is refused when signed out in production (protects the free quota)", async () => {
    state.serverClient = fakeSupabase({ userId: null }).client;
    vi.stubEnv("NODE_ENV", "production");
    geminiReplies(Response.json({}));
    const res = await call("?ai=1");
    expect(res.json.supabase.auth.detail).toBe("not signed in");
    expect(res.json.gemini.generate).toEqual({ status: "skipped", detail: "sign in first (protects the free quota)" });
  });

  it("?ai=1 asks Gemini for one reply when signed in", async () => {
    db.on("from:profiles", { error: null });
    geminiReplies(Response.json({}), Response.json({ candidates: [{ content: { parts: [{ text: "OK" }, {}] } }] }));
    const res = await call("?ai=1");
    expect(res.status).toBe(200);
    expect(res.json.gemini.generate.detail).toMatch(/^AI replied "OK" in \d+\.\ds$/);
  });

  it("?ai=1 reports quota (429), timeouts and network errors", async () => {
    db.on("from:profiles", { error: null });
    geminiReplies(Response.json({}), Response.json({ error: { message: "quota" } }, { status: 429 }));
    expect((await call("?ai=1")).json.gemini.generate.detail).toMatch(/^429 after \d+\.\ds: quota$/);
    const timeout = Object.assign(new Error("timed out"), { name: "TimeoutError" });
    geminiReplies(Response.json({}), timeout);
    expect((await call("?ai=1")).json.gemini.generate.detail).toBe("no reply within 20s (Gemini overloaded?)");
    geminiReplies(Response.json({}), new Error("socket hang up"));
    expect((await call("?ai=1")).json.gemini.generate.detail).toBe("socket hang up");
    geminiReplies(Response.json({}), Response.json({}));
    expect((await call("?ai=1")).json.gemini.generate.detail).toMatch(/^AI replied "" in/);
  });
});

describe("lib/supabase helpers", () => {
  it("env: configured from NEXT_PUBLIC_* and assert passes", () => {
    expect(isSupabaseConfigured).toBe(true);
    expect(() => assertSupabaseConfigured()).not.toThrow();
  });

  it("server client acts as the signed-in user through the request cookies", async () => {
    await createServerSupabase();
    expect(state.ssrArgs).toEqual(["https://unit-test.supabase.co", "unit-test-anon-key"]);
    expect(state.ssrConfig!.cookies.getAll()).toEqual([{ name: "sb-token", value: "v" }]);
    state.ssrConfig!.cookies.setAll([{ name: "sb-token", value: "new", options: { path: "/" } }]);
    expect(state.cookieSets).toEqual([["sb-token", "new", { path: "/" }]]);
    // Server Components cannot set cookies: the error is ignored (proxy.ts refreshes the session).
    state.cookieSetThrows = true;
    expect(() => state.ssrConfig!.cookies.setAll([{ name: "a", value: "b" }])).not.toThrow();
  });

  it("browser client uses only the public URL and anon key", () => {
    expect(createBrowserSupabase()).toEqual({ browser: true });
    expect(state.browserArgs).toEqual(["https://unit-test.supabase.co", "unit-test-anon-key"]);
  });

  it("admin client needs SUPABASE_SERVICE_ROLE_KEY and never persists a session", () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(() => createAdminClient()).toThrow(/SUPABASE_SERVICE_ROLE_KEY is not set/);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "unit-service-key");
    expect(createAdminClient()).toEqual({ admin: true });
    expect(state.adminArgs).toEqual(["https://unit-test.supabase.co", "unit-service-key", { auth: { persistSession: false, autoRefreshToken: false } }]);
  });

  it("proxy refreshes the session cookie and returns the user id", async () => {
    const request = new NextRequest("http://localhost:3000/dashboard", { headers: { cookie: "sb-token=old" } });
    state.serverClient = fakeSupabase({ userId: USER }).client;
    const { response, userId } = await updateSession(request);
    expect(userId).toBe(USER);
    expect(state.ssrConfig!.cookies.getAll()).toEqual([{ name: "sb-token", value: "old" }]);
    state.ssrConfig!.cookies.setAll([{ name: "sb-token", value: "fresh", options: { path: "/" } }], { "cache-control": "private, no-store" });
    expect(response.status).toBe(200);
    expect(request.cookies.get("sb-token")?.value).toBe("fresh");

    state.serverClient = fakeSupabase({ userId: null }).client;
    expect((await updateSession(new NextRequest("http://localhost:3000/"))).userId).toBeNull();
  });

  it("without configuration: assert throws, every factory refuses, proxy lets the request through", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    const env = await import("@/lib/supabase/env");
    expect(env.isSupabaseConfigured).toBe(false);
    expect(() => env.assertSupabaseConfigured()).toThrow(/Supabase is not configured/);
    await expect((await import("@/lib/supabase/server")).createClient()).rejects.toThrow(/not configured/);
    const browser = await import("@/lib/supabase/client");
    expect(() => browser.createClient()).toThrow(/not configured/);
    const proxy = await import("@/lib/supabase/proxy");
    const out = await proxy.updateSession(new NextRequest("http://localhost:3000/"));
    expect(out.userId).toBeNull();
    const healthRoute = await import("@/app/api/health/route");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    const res = await healthRoute.GET(new NextRequest("http://localhost:3000/api/health"));
    expect((await res.json()).supabase.database).toEqual({ status: "error", detail: "NEXT_PUBLIC_SUPABASE_* is not set" });
  });
});
