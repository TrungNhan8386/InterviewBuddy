"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import BookmarkList from "@/components/history/BookmarkList";
import ProgressChart from "@/components/history/ProgressChart";
import SessionList from "@/components/history/SessionList";
import { loadHistory } from "@/lib/history/client";
import type { HistoryDemo } from "@/lib/history/mock";
import { HISTORY_TEXT as t } from "@/lib/history/text";
import type { HistoryDateFilter, HistorySession, HistorySource, HistoryTypeFilter } from "@/lib/history/types";
import { useBookmarks } from "@/lib/history/use-bookmarks";

// History page (UC-11). Owner: Khang. Jira: SCRUM-206 (W8 skeleton), SCRUM-238/239 (W9):
// session list, Progress Overview chart, filters by type and date, empty / no-match /
// loading / error states, and the bookmarked questions (UC-11 AF4, UC-12 AF2).
// Data: lib/history/client.ts (Hưng's History API; sample data while it is not deployed).

type State =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; sessions: HistorySession[]; loadedAt: number; source: HistorySource };
type Tab = "sessions" | "bookmarks";

const DAYS: Record<HistoryDateFilter, number | null> = { all: null, "7d": 7, "30d": 30 };

export default function HistoryView({ demo = "default" }: { demo?: HistoryDemo }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [type, setType] = useState<HistoryTypeFilter>("all");
  const [range, setRange] = useState<HistoryDateFilter>("all");
  const [tab, setTab] = useState<Tab>("sessions");
  const [attempt, setAttempt] = useState(0);
  // On this page the sample bookmarks may be shown (with the notice) while the API is missing.
  const bookmarks = useBookmarks({ allowSample: true });

  // State changes only in the promise callbacks (the first render already shows "loading").
  const fetchSessions = useCallback(() => {
    if (demo === "loading") return undefined;
    const controller = new AbortController();
    loadHistory({ signal: controller.signal, demo })
      .then(({ sessions, source }) => setState({ kind: "ready", sessions, loadedAt: Date.now(), source }))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState({ kind: "error" });
      });
    return () => controller.abort();
  }, [demo]);

  useEffect(() => fetchSessions(), [fetchSessions, attempt]);

  function retry() {
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  }

  const all = useMemo(() => (state.kind === "ready" ? state.sessions : []), [state]);
  const loadedAt = state.kind === "ready" ? state.loadedAt : 0;
  const filtered = useMemo(() => {
    const days = DAYS[range];
    // "Last 7 days" counts from when the list was loaded.
    const since = days === null ? null : loadedAt - days * 24 * 60 * 60 * 1000;
    return all.filter((s) => (type === "all" || s.type === type) && (since === null || Date.parse(s.startedAt) >= since));
  }, [all, type, range, loadedAt]);
  const filtering = type !== "all" || range !== "all";

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t.title}</h1>
        <p className="mt-1 text-sm text-slate-600">{t.subtitle}</p>
      </div>
      {((state.kind === "ready" && state.source === "sample") || (tab === "bookmarks" && bookmarks.source === "sample")) && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800" role="note">
          {t.sampleNotice}
        </p>
      )}

      {/* Sessions | Bookmarked questions (UC-11 AF4) */}
      <div role="tablist" aria-label={t.title} className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 sm:inline-grid sm:w-auto">
        {(["sessions", "bookmarks"] as Tab[]).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`min-h-11 rounded-md px-3 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-indigo-600 ${
              tab === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {t.tabs[k]}
            {k === "bookmarks" && bookmarks.items.length > 0 && (
              <span className="ml-1.5 rounded-full bg-indigo-50 px-1.5 text-xs text-indigo-700">{bookmarks.items.length}</span>
            )}
          </button>
        ))}
      </div>

      {tab === "bookmarks" && <BookmarkList controls={bookmarks} />}

      {tab === "sessions" && state.kind === "loading" && (
        <Card aria-busy="true">
          <p className="flex items-center gap-2 text-sm text-slate-700" role="status">
            <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
            {t.loading}
          </p>
          <div className="mt-4 space-y-3" aria-hidden="true">
            <div className="h-36 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
          </div>
        </Card>
      )}

      {tab === "sessions" && state.kind === "error" && (
        <Card role="alert" className="space-y-2 border-amber-200 bg-amber-50 text-amber-900">
          <h2 className="font-semibold">{t.errorTitle}</h2>
          <p className="text-sm">{t.errorHint}</p>
          <Button variant="secondary" onClick={retry}>
            {t.retry}
          </Button>
        </Card>
      )}

      {tab === "sessions" && state.kind === "ready" && all.length === 0 && (
        <Card className="py-10 text-center">
          <h2 className="text-lg font-semibold text-slate-900">{t.emptyTitle}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">{t.emptyHint}</p>
          <Link
            href="/interview/new"
            className="mt-5 inline-flex min-h-11 items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            {t.startNew}
          </Link>
        </Card>
      )}

      {tab === "sessions" && state.kind === "ready" && all.length > 0 && (
        <>
          {/* Filters: one row above the chart and the list, both follow them (UC-11 step 4–5). */}
          <div className="grid grid-cols-2 gap-3 sm:flex sm:items-end">
            <label className="block min-w-0 text-xs font-medium text-slate-600">
              {t.filterType}
              <select
                value={type}
                onChange={(e) => setType(e.target.value as HistoryTypeFilter)}
                className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 sm:w-44"
              >
                {(Object.keys(t.types) as HistoryTypeFilter[]).map((k) => (
                  <option key={k} value={k}>
                    {t.types[k]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block min-w-0 text-xs font-medium text-slate-600">
              {t.filterDate}
              <select
                value={range}
                onChange={(e) => setRange(e.target.value as HistoryDateFilter)}
                className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 sm:w-44"
              >
                {(Object.keys(t.dates) as HistoryDateFilter[]).map((k) => (
                  <option key={k} value={k}>
                    {t.dates[k]}
                  </option>
                ))}
              </select>
            </label>
            {filtering && (
              <Button variant="secondary" className="col-span-2 sm:col-span-1" onClick={() => { setType("all"); setRange("all"); }}>
                {t.clearFilters}
              </Button>
            )}
          </div>

          <ProgressChart sessions={filtered} />

          <Card>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold">{t.sessionsTitle}</h2>
              <span className="text-xs text-slate-500">{t.count(filtered.length, all.length)}</span>
            </div>
            {filtered.length === 0 ? (
              <div className="mt-4 rounded-lg bg-slate-50 px-3 py-6 text-center text-sm text-slate-600">
                <p>{t.noMatch}</p>
                <Button variant="secondary" className="mt-3" onClick={() => { setType("all"); setRange("all"); }}>
                  {t.clearFilters}
                </Button>
              </div>
            ) : (
              <div className="mt-2">
                <SessionList sessions={filtered} />
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
