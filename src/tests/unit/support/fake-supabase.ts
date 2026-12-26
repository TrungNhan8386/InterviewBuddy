// A fake Supabase client for route-handler unit tests (no network). Owner: Nhân (UA-01..UA-04).
// - auth.getClaims() returns the configured user id (or none).
// - from(table) returns a chain: every builder method (select, eq, update, insert, order, ...) returns
//   the chain; maybeSingle()/single() and awaiting the chain give the next queued result for that table.
// - rpc(name, args) gives the next queued result for that function.
// Every call is recorded in `calls`, so a test can check what the route asked the database for.
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";

export type Result = { data?: unknown; error?: { code?: string; message?: string } | null; count?: number | null };
type Call = { kind: "from" | "rpc"; name: string; steps: [string, unknown[]][] };

export function fakeSupabase(options: { userId?: string | null; claimsThrow?: boolean } = {}) {
  const queues = new Map<string, Result[]>();
  const calls: Call[] = [];
  const next = (key: string): Result => {
    const queue = queues.get(key) ?? [];
    const value = queue.length > 1 ? queue.shift()! : (queue[0] ?? { data: null, error: null });
    return { data: null, error: null, ...value };
  };

  function chain(key: string, call: Call) {
    const target: Record<string, unknown> = {};
    const proxy: unknown = new Proxy(target, {
      get(_, prop: string) {
        if (prop === "then") {
          const result = next(key);
          return (resolve: (v: Result) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(result).then(resolve, reject);
        }
        if (prop === "maybeSingle" || prop === "single") return async () => next(key);
        return (...args: unknown[]) => {
          call.steps.push([prop, args]);
          return proxy;
        };
      },
    });
    return proxy;
  }

  const client = {
    auth: {
      getClaims: async () => {
        if (options.claimsThrow) throw new Error("Invalid JWT");
        return { data: options.userId ? { claims: { sub: options.userId } } : null, error: null };
      },
      exchangeCodeForSession: async () => next("auth:exchange"),
    },
    from(table: string) {
      const call: Call = { kind: "from", name: table, steps: [] };
      calls.push(call);
      return chain(`from:${table}`, call);
    },
    rpc(name: string, args?: unknown) {
      const call: Call = { kind: "rpc", name, steps: [["args", [args]]] };
      calls.push(call);
      return chain(`rpc:${name}`, call);
    },
    storage: { from: () => ({ remove: async () => ({ data: [], error: null }) }) },
  };

  return {
    // Typed as the real client so it can be passed to repositories; only the methods above exist.
    client: client as unknown as SupabaseClient,
    calls,
    /** Queue results for a table ("from:profiles"), a function ("rpc:name") or "auth:exchange". */
    on(key: string, ...results: Result[]) {
      queues.set(key, results);
      return this;
    },
  };
}

export const ORIGIN = "http://localhost:3000";

/** A same-origin JSON request (the Settings page sends these). */
export function jsonRequest(path: string, method: string, body?: unknown, headers: Record<string, string> = {}) {
  return new NextRequest(`${ORIGIN}${path}`, {
    method,
    headers: { "content-type": "application/json", origin: ORIGIN, "sec-fetch-site": "same-origin", ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}
