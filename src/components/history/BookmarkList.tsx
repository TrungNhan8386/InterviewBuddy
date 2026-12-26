"use client";

import Link from "next/link";
import BookmarkButton from "@/components/bookmark/BookmarkButton";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { HISTORY_TEXT as t } from "@/lib/history/text";
import type { BookmarkControls } from "@/lib/history/use-bookmarks";

// Bookmarked questions on the History page (UC-11 AF4, UC-12 AF2). Owner: Khang. SCRUM-239.
// Each row: question, interview type, session date, link to the report (or to the session when it
// has no report, e.g. a practice session), and the icon to remove the bookmark (UC-12 AF1).

const LABELS = { add: "Đánh dấu câu hỏi", remove: "Bỏ đánh dấu câu hỏi" };

function day(iso: string) {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return "";
  return new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric" }).format(time);
}

export default function BookmarkList({ controls }: { controls: BookmarkControls }) {
  const { items, error, source } = controls;

  if (error === "load") {
    return (
      <Card role="alert" className="space-y-2 border-amber-200 bg-amber-50 text-amber-900">
        <h2 className="font-semibold">{t.bookmarksError}</h2>
        <p className="text-sm">{t.errorHint}</p>
        <Button variant="secondary" onClick={controls.reload}>
          {t.retry}
        </Button>
      </Card>
    );
  }

  if (source === null) {
    return (
      <Card aria-busy="true">
        <p className="text-sm text-slate-700" role="status">
          {t.loading}
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <h2 className="text-base font-semibold">{t.bookmarksTitle}</h2>
      <p className="mt-1 text-sm text-slate-600">{t.bookmarksHint}</p>
      {error === "save" && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          {SAVE_ERROR}
        </p>
      )}
      {controls.saved === "removed" && (
        <p className="mt-3 text-sm text-emerald-700" role="status">
          {REMOVED}
        </p>
      )}
      {items.length === 0 ? (
        <div className="mt-4 rounded-lg bg-slate-50 px-3 py-8 text-center">
          <p className="font-medium text-slate-900">{t.bookmarksEmptyTitle}</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">{t.bookmarksEmptyHint}</p>
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100">
          {items.map((b) => (
            <li key={b.questionId} className="flex items-start gap-2 py-3">
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm text-slate-900">{b.question}</p>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700">{t.typeShort[b.type]}</span>
                  {b.targetPosition && <span className="break-words">{b.targetPosition}</span>}
                  <span>{day(b.sessionStartedAt)}</span>
                </p>
                <Link
                  href={b.hasReport ? `/reports/${b.sessionId}` : `/interview/${b.sessionId}`}
                  className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-indigo-700 hover:underline"
                >
                  {b.hasReport ? t.openReport : t.openSession} →
                </Link>
              </div>
              <BookmarkButton
                bookmarked
                busy={controls.isBusy(b.questionId)}
                labels={LABELS}
                onToggle={() => void controls.toggle(b.questionId)}
              />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const SAVE_ERROR = "Chưa lưu được thay đổi. Biểu tượng đã trở lại như cũ, hãy bấm lại.";
const REMOVED = "Đã bỏ đánh dấu.";
