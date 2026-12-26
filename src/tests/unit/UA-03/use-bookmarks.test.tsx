// @vitest-environment happy-dom
// UA-03 History – lib/history/use-bookmarks.ts: bookmark state of one page (UC-12).
// lib/history/client is faked; the real hook runs in React (renderHook). Cases: add, remove, saving
// state, failure puts the icon back (AF3), load error and reload, "ready" only with the real API.
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  HISTORY_MOCK: false,
  loadBookmarks: vi.fn(),
  saveBookmark: vi.fn(),
}));
vi.mock("@/lib/history/client", () => api);

import { useBookmarks } from "@/lib/history/use-bookmarks";

const saved = {
  questionId: "q1",
  sessionId: "s1",
  question: "Tell me about a conflict.",
  type: "behavioral" as const,
  targetPosition: null,
  sessionStartedAt: "2026-12-01T03:00:00Z",
  createdAt: "2026-12-02T03:00:00Z",
  hasReport: true,
};

beforeEach(() => {
  api.HISTORY_MOCK = false;
  api.loadBookmarks.mockReset().mockResolvedValue({ bookmarks: [saved], source: "api" });
  api.saveBookmark.mockReset().mockResolvedValue("api");
});
afterEach(() => vi.useRealTimers());

async function mounted(options?: { allowSample?: boolean }) {
  const hook = renderHook(() => useBookmarks(options));
  await waitFor(() => expect(hook.result.current.source).not.toBeNull());
  return hook;
}

describe("useBookmarks", () => {
  it("loads the saved bookmarks and is ready with the real API", async () => {
    const { result } = await mounted();
    expect(result.current.ready).toBe(true);
    expect(result.current.items).toEqual([saved]);
    expect(result.current.isBookmarked("q1")).toBe(true);
    expect(result.current.isBookmarked("q2")).toBe(false);
  });

  it("adds a bookmark at once, saves it, shows 'added' and clears the message after 2.5 s", async () => {
    const { result } = await mounted();
    vi.useFakeTimers();
    await act(async () => {
      await result.current.toggle("q2", { sessionId: "s2", question: "Why us?", type: "hr", hasReport: false });
    });
    expect(api.saveBookmark).toHaveBeenCalledWith("q2", true);
    expect(result.current.items[0]).toMatchObject({ questionId: "q2", sessionId: "s2", question: "Why us?", type: "hr", hasReport: false });
    expect(result.current.saved).toBe("added");
    expect(result.current.isBusy("q2")).toBe(false);
    act(() => {
      vi.advanceTimersByTime(2500);
    });
    expect(result.current.saved).toBeNull();
  });

  it("removes an existing bookmark (a follow-up question works the same way)", async () => {
    const { result } = await mounted();
    await act(async () => {
      await result.current.toggle("q1");
    });
    expect(api.saveBookmark).toHaveBeenCalledWith("q1", false);
    expect(result.current.items).toEqual([]);
    expect(result.current.saved).toBe("removed");
  });

  it("defaults for a bookmark added without details", async () => {
    const { result } = await mounted();
    await act(async () => {
      await result.current.toggle("q9");
    });
    expect(result.current.items[0]).toMatchObject({ questionId: "q9", sessionId: "", question: "", type: "technical", targetPosition: null, hasReport: true });
  });

  it("AF3: a failed save puts the icon back and reports 'save'", async () => {
    api.saveBookmark.mockRejectedValueOnce(new Error("SERVER_ERROR"));
    const { result } = await mounted();
    await act(async () => {
      await result.current.toggle("q1");
    });
    expect(result.current.items).toEqual([saved]);
    expect(result.current.error).toBe("save");
    expect(result.current.isBusy("q1")).toBe(false);
  });

  it("ignores a second click while the first save is running", async () => {
    let finish!: (v: string) => void;
    api.saveBookmark.mockImplementationOnce(() => new Promise((r) => (finish = r)));
    const { result } = await mounted();
    let first!: Promise<void>;
    act(() => {
      first = result.current.toggle("q2");
    });
    expect(result.current.isBusy("q2")).toBe(true);
    await act(async () => {
      await result.current.toggle("q2");
    });
    expect(api.saveBookmark).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish("api");
      await first;
    });
    expect(result.current.isBookmarked("q2")).toBe(true);
  });

  it("a load error is shown and reload tries again", async () => {
    api.loadBookmarks.mockRejectedValueOnce(new Error("NETWORK_ERROR"));
    const { result } = renderHook(() => useBookmarks());
    await waitFor(() => expect(result.current.error).toBe("load"));
    expect(result.current.ready).toBe(false);
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.error).toBeNull());
    expect(result.current.items).toEqual([saved]);
  });

  it("an aborted load (page left) is not an error", async () => {
    api.loadBookmarks.mockRejectedValueOnce(new DOMException("Aborted", "AbortError"));
    const { result, unmount } = renderHook(() => useBookmarks());
    await act(async () => undefined);
    expect(result.current.error).toBeNull();
    unmount();
  });

  it("sample data is ready only where allowed (History page) or in mock mode", async () => {
    api.loadBookmarks.mockResolvedValue({ bookmarks: [], source: "sample" });
    expect((await mounted()).result.current.ready).toBe(false);
    expect((await mounted({ allowSample: true })).result.current.ready).toBe(true);
    api.HISTORY_MOCK = true;
    expect((await mounted()).result.current.ready).toBe(true);
  });

  it("unmounting clears the pending message timer", async () => {
    const { result, unmount } = await mounted();
    vi.useFakeTimers();
    await act(async () => {
      await result.current.toggle("q3");
    });
    await act(async () => {
      await result.current.toggle("q4");
    });
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
