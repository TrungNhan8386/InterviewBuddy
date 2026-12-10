// UA-03 History – lib/history/client.ts: reading History (UC-11) and bookmarks (UC-12) from the API.
// fetch is faked. Cases: normal data, boundary values (score 0 / 10 / out of range, empty lists), and
// errors (signed out, server error, network, aborted, API not deployed yet → sample data).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadBookmarks, loadHistory, parseBookmarks, parseHistory, saveBookmark } from "@/lib/history/client";
import { HistoryLoadError } from "@/lib/history/types";

const session = (over: Record<string, unknown> = {}) => ({
  id: "s1",
  targetPosition: "Frontend Intern",
  type: "technical",
  difficulty: "hard",
  language: "en",
  status: "completed",
  isPractice: false,
  startedAt: "2026-12-01T03:00:00Z",
  endedAt: "2026-12-01T03:20:00Z",
  durationSeconds: 1200,
  overallScore: 7.5,
  ...over,
});
const bookmark = (over: Record<string, unknown> = {}) => ({
  questionId: "q1",
  sessionId: "s1",
  question: "  Tell me about a conflict.  ",
  type: "behavioral",
  targetPosition: "Intern",
  sessionStartedAt: "2026-12-01T03:00:00Z",
  createdAt: "2026-12-02T03:00:00Z",
  hasReport: true,
  ...over,
});

let fetchMock: ReturnType<typeof vi.fn>;
const reply = (...responses: (Response | Error)[]) => {
  fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    const next = responses.length > 1 ? responses.shift()! : responses[0];
    if (init?.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    if (next instanceof Error) throw next;
    return next.clone();
  });
  vi.stubGlobal("fetch", fetchMock);
};
const html404 = () => new Response("<html>404</html>", { status: 404, headers: { "content-type": "text/html" } });

beforeEach(() => reply(Response.json({ sessions: [] })));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("parseHistory", () => {
  it("keeps the API fields and the Practice flag (Practice sessions are labelled, UC-11)", () => {
    const [s, p] = parseHistory({ sessions: [session(), session({ id: "p1", isPractice: true })] });
    expect(s).toEqual(session());
    expect(p.isPractice).toBe(true);
  });

  it("unfinished sessions keep null end, duration and score", () => {
    const [s] = parseHistory({ sessions: [session({ status: "in_progress", endedAt: null, durationSeconds: null, overallScore: null })] });
    expect(s).toMatchObject({ status: "in_progress", endedAt: null, durationSeconds: null, overallScore: null });
  });

  it.each([
    [0, 0],
    [10, 10],
    [10.01, null],
    [-0.1, null],
    [Number.NaN, null],
    ["7", null],
  ])("score boundary %s → %s", (input, expected) => {
    expect(parseHistory({ sessions: [session({ overallScore: input })] })[0].overallScore).toBe(expected);
  });

  it("falls back to safe defaults for unknown enum values", () => {
    const [s] = parseHistory({ sessions: [session({ difficulty: "extreme", language: "fr", status: "weird", targetPosition: "  ", isPractice: "yes", endedAt: "not a date", durationSeconds: -1 })] });
    expect(s).toMatchObject({ difficulty: "medium", language: "vi", status: "completed", targetPosition: null, isPractice: false, endedAt: null, durationSeconds: null });
    expect(parseHistory({ sessions: [session({ difficulty: "easy", status: "abandoned" })] })[0]).toMatchObject({ difficulty: "easy", status: "abandoned" });
  });

  it("drops rows without id, with an unknown type or a bad start date", () => {
    const rows = [session({ id: "" }), session({ type: "coding" }), session({ startedAt: "yesterday" }), null, session({ id: "ok" })];
    expect(parseHistory({ sessions: rows }).map((s) => s.id)).toEqual(["ok"]);
  });

  it("an empty list is valid (no sessions yet, UC-11 AF1); a missing list is not", () => {
    expect(parseHistory({ sessions: [] })).toEqual([]);
    expect(() => parseHistory({})).toThrow(HistoryLoadError);
    expect(() => parseHistory(null)).toThrow(HistoryLoadError);
  });
});

describe("parseBookmarks", () => {
  it("trims the question and keeps report availability", () => {
    expect(parseBookmarks({ bookmarks: [bookmark()] })[0]).toEqual({ ...bookmark(), question: "Tell me about a conflict." });
    expect(parseBookmarks({ bookmarks: [bookmark({ hasReport: false })] })[0].hasReport).toBe(false);
  });

  it("missing optional fields fall back; rows without ids are dropped", () => {
    const [b] = parseBookmarks({ bookmarks: [bookmark({ targetPosition: null, sessionStartedAt: "bad", createdAt: "bad", hasReport: undefined }), bookmark({ questionId: "" }), bookmark({ type: "x" })] });
    expect(b).toMatchObject({ targetPosition: null, sessionStartedAt: "bad", createdAt: "", hasReport: true });
    expect(parseBookmarks({ bookmarks: [bookmark({ sessionStartedAt: undefined, createdAt: undefined })] })[0].sessionStartedAt).toBe("");
  });

  it("empty list is valid (UC-12 AF2), missing list is invalid", () => {
    expect(parseBookmarks({ bookmarks: [] })).toEqual([]);
    expect(() => parseBookmarks({ items: [] })).toThrow(/INVALID_RESPONSE|HistoryLoadError/);
  });
});

describe("loadHistory / loadBookmarks", () => {
  it("reads /api/history without cache and returns the API data", async () => {
    reply(Response.json({ sessions: [session()] }));
    expect(await loadHistory()).toEqual({ sessions: [session()], source: "api" });
    expect(fetchMock).toHaveBeenCalledWith("/api/history", expect.objectContaining({ cache: "no-store" }));
  });

  it.each([
    [401, "UNAUTHORIZED"],
    [500, "SERVER_ERROR"],
    [503, "SERVER_ERROR"],
  ])("HTTP %s → %s", async (status, code) => {
    reply(Response.json({ error: { code: "X" } }, { status }));
    await expect(loadHistory()).rejects.toMatchObject({ code });
  });

  it("a 200 with an error body is still an error, and an HTML 404 means the API is not deployed (sample data)", async () => {
    reply(Response.json({ error: { code: "SERVER_ERROR" } }));
    await expect(loadHistory()).rejects.toMatchObject({ code: "SERVER_ERROR" });
    reply(html404());
    expect((await loadHistory()).source).toBe("sample");
    reply(new Response("", { status: 405 }));
    expect((await loadBookmarks()).source).toBe("sample");
  });

  it("a JSON 404 is a real error, not the sample", async () => {
    reply(Response.json({ error: { code: "NOT_FOUND" } }, { status: 404 }));
    await expect(loadHistory()).rejects.toMatchObject({ code: "SERVER_ERROR" });
  });

  it("network failure → NETWORK_ERROR; aborted → AbortError", async () => {
    reply(new TypeError("fetch failed"));
    await expect(loadHistory()).rejects.toMatchObject({ code: "NETWORK_ERROR" });
    const controller = new AbortController();
    controller.abort();
    await expect(loadBookmarks({ signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
  });

  it("invalid JSON body → INVALID_RESPONSE", async () => {
    reply(new Response("{oops", { status: 200, headers: { "content-type": "application/json" } }));
    await expect(loadHistory()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });

  it("demo pages use the sample and never call the API", async () => {
    expect((await loadHistory({ demo: "empty" })).source).toBe("sample");
    await expect(loadHistory({ demo: "error" })).rejects.toMatchObject({ code: "SERVER_ERROR" });
    expect((await loadBookmarks({ demo: "empty" })).bookmarks).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("bookmarks: API data and errors", async () => {
    reply(Response.json({ bookmarks: [bookmark()] }));
    expect((await loadBookmarks()).bookmarks).toHaveLength(1);
    reply(Response.json({}, { status: 401 }));
    await expect(loadBookmarks()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("saveBookmark (UC-12)", () => {
  it("PUT adds, DELETE removes, the id is URL-encoded", async () => {
    reply(Response.json({ questionId: "a/b", bookmarked: true }));
    expect(await saveBookmark("a/b", true)).toBe("api");
    expect(fetchMock).toHaveBeenLastCalledWith("/api/bookmarks/a%2Fb", expect.objectContaining({ method: "PUT" }));
    expect(await saveBookmark("q1", false)).toBe("api");
    expect(fetchMock).toHaveBeenLastCalledWith("/api/bookmarks/q1", expect.objectContaining({ method: "DELETE" }));
  });

  it("not deployed → sample; a failure is thrown (UC-12 AF3 puts the icon back)", async () => {
    reply(html404());
    expect(await saveBookmark("q1", true)).toBe("sample");
    reply(Response.json({ error: { code: "NOT_FOUND" } }, { status: 404 }));
    await expect(saveBookmark("q1", true)).rejects.toMatchObject({ code: "SERVER_ERROR" });
  });
});

describe("NEXT_PUBLIC_HISTORY_MODE=mock", () => {
  it("uses sample data everywhere and never calls the API", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_HISTORY_MODE", "mock");
    vi.useFakeTimers();
    try {
      const mocked = await import("@/lib/history/client");
      expect(mocked.HISTORY_MOCK).toBe(true);
      expect((await mocked.loadHistory()).source).toBe("sample");
      expect((await mocked.loadBookmarks()).source).toBe("sample");
      const saving = mocked.saveBookmark("q1", true);
      await vi.advanceTimersByTimeAsync(300);
      expect(await saving).toBe("sample");
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
