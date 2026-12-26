"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import SessionList from "@/components/history/SessionList";
import { loadHistory } from "@/lib/history/client";
import type { HistorySession, HistorySource } from "@/lib/history/types";

// Reports page (/reports). Owner: Tài. The finished mock interviews of the signed-in user, newest
// first, each with "Xem báo cáo" (UC-09). Practice sessions and unfinished interviews have no
// report, so they are left out; History (UC-11) still lists every session.
// Data: GET /api/history (lib/history/client.ts), the same source as the History page.

const T = {
  title: "Báo cáo",
  subtitle: "Báo cáo của các buổi phỏng vấn thử đã hoàn thành. Bấm Xem báo cáo để xem điểm, nhận xét và xuất PDF.",
  loading: "Đang tải danh sách báo cáo…",
  errorTitle: "Không tải được danh sách báo cáo",
  errorHint: "Kiểm tra kết nối mạng rồi thử lại. Dữ liệu của bạn không bị thay đổi.",
  retry: "Thử lại",
  emptyTitle: "Bạn chưa có báo cáo nào",
  emptyHint: "Hoàn thành một buổi phỏng vấn thử, báo cáo của buổi đó sẽ hiện ở đây.",
  startNew: "Bắt đầu phỏng vấn mới",
  sampleNotice: "Đang hiển thị dữ liệu mẫu vì chưa kết nối được dịch vụ lịch sử.",
  count: (n: number) => `${n} báo cáo`,
  history: "Xem toàn bộ lịch sử",
};

type State =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; sessions: HistorySession[]; source: HistorySource };

export default function ReportsView() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  const fetchSessions = useCallback(() => {
    const controller = new AbortController();
    loadHistory({ signal: controller.signal })
      .then(({ sessions, source }) => setState({ kind: "ready", sessions, source }))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState({ kind: "error" });
      });
    return () => controller.abort();
  }, []);

  useEffect(() => fetchSessions(), [fetchSessions, attempt]);

  const reports = useMemo(
    () => (state.kind === "ready" ? state.sessions.filter((s) => s.status === "completed" && !s.isPractice) : []),
    [state],
  );

  function retry() {
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  }

  const linkClass =
    "inline-flex min-h-11 items-center justify-center rounded-lg px-4 py-2 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600";

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{T.title}</h1>
        <p className="mt-1 text-sm text-slate-600">{T.subtitle}</p>
      </div>

      {state.kind === "ready" && state.source === "sample" && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800" role="note">
          {T.sampleNotice}
        </p>
      )}

      {state.kind === "loading" && (
        <Card aria-busy="true">
          <p className="flex items-center gap-2 text-sm text-slate-700" role="status">
            <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
            {T.loading}
          </p>
        </Card>
      )}

      {state.kind === "error" && (
        <Card role="alert" className="space-y-2 border-amber-200 bg-amber-50 text-amber-900">
          <h2 className="font-semibold">{T.errorTitle}</h2>
          <p className="text-sm">{T.errorHint}</p>
          <Button variant="secondary" onClick={retry}>
            {T.retry}
          </Button>
        </Card>
      )}

      {state.kind === "ready" && reports.length === 0 && (
        <Card className="py-10 text-center">
          <h2 className="text-lg font-semibold text-slate-900">{T.emptyTitle}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">{T.emptyHint}</p>
          <Link href="/interview/new" className={`${linkClass} mt-5 bg-indigo-600 text-white hover:bg-indigo-700`}>
            {T.startNew}
          </Link>
        </Card>
      )}

      {state.kind === "ready" && reports.length > 0 && (
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-slate-900">{T.count(reports.length)}</h2>
            <Link href="/history" className="text-sm font-medium text-indigo-700 hover:underline">
              {T.history}
            </Link>
          </div>
          <SessionList sessions={reports} />
        </Card>
      )}
    </div>
  );
}
