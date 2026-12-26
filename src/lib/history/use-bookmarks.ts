"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HISTORY_MOCK, loadBookmarks, saveBookmark } from "./client";
import type { HistoryBookmark, HistorySource } from "./types";

// Bookmark state for one page (Report or History). Owner: Khang. SCRUM-239 (UC-12).
// toggle() changes the icon at once, saves, and puts the icon back with a message if saving
// fails (UC-12 AF3). `ready` is false while loading, and stays false on the Report page while the
// bookmark API is not deployed (source "sample"), so no button pretends to save.
export type BookmarkControls = {
  ready: boolean;
  source: HistorySource | null;
  isBookmarked: (questionId: string) => boolean;
  isBusy: (questionId: string) => boolean;
  toggle: (questionId: string, info?: Partial<HistoryBookmark>) => Promise<void>;
  items: HistoryBookmark[];
  error: "load" | "save" | null;
  saved: "added" | "removed" | null;
  reload: () => void;
};

export function useBookmarks({ allowSample = false }: { allowSample?: boolean } = {}): BookmarkControls {
  const [items, setItems] = useState<HistoryBookmark[]>([]);
  const [source, setSource] = useState<HistorySource | null>(null);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [error, setError] = useState<"load" | "save" | null>(null);
  const [saved, setSaved] = useState<"added" | "removed" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    loadBookmarks({ signal: controller.signal })
      .then((r) => {
        setItems(r.bookmarks);
        setSource(r.source);
        setError(null);
      })
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setError("load");
      });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const isBookmarked = useCallback((id: string) => items.some((b) => b.questionId === id), [items]);
  const isBusy = useCallback((id: string) => busy.has(id), [busy]);

  const toggle = useCallback(async (questionId: string, info: Partial<HistoryBookmark> = {}) => {
    if (busy.has(questionId)) return;
    const before = items;
    const on = !before.some((b) => b.questionId === questionId);
    const added: HistoryBookmark = {
      questionId,
      sessionId: info.sessionId ?? "",
      question: info.question ?? "",
      type: info.type ?? "technical",
      targetPosition: info.targetPosition ?? null,
      sessionStartedAt: info.sessionStartedAt ?? new Date().toISOString(),
      createdAt: new Date().toISOString(),
      hasReport: info.hasReport ?? true,
    };
    setItems(on ? [added, ...before] : before.filter((b) => b.questionId !== questionId));
    setBusy((s) => new Set(s).add(questionId));
    setError(null);
    try {
      await saveBookmark(questionId, on);
      setSaved(on ? "added" : "removed");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setSaved(null), 2500);
    } catch {
      setItems(before); // UC-12 AF3: the icon returns to its previous state
      setError("save");
    } finally {
      setBusy((s) => {
        const next = new Set(s);
        next.delete(questionId);
        return next;
      });
    }
  }, [busy, items]);

  return {
    // NEXT_PUBLIC_HISTORY_MODE=mock: sample bookmarks everywhere, to try the UI.
    ready: source === "api" || ((allowSample || HISTORY_MOCK) && source === "sample"),
    source,
    isBookmarked,
    isBusy,
    toggle,
    items,
    error,
    saved,
    reload: () => setAttempt((n) => n + 1),
  };
}
