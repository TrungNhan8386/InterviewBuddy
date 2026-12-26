"use client";

import BookmarkIcon from "./BookmarkIcon";

// Bookmark toggle next to a question (UC-12 step 2 / AF1). Owner: Khang. SCRUM-239.
// The parent keeps the state (useBookmarks); while saving the button is disabled.
type Props = {
  bookmarked: boolean;
  busy?: boolean;
  labels: { add: string; remove: string };
  onToggle: () => void;
};

export default function BookmarkButton({ bookmarked, busy = false, labels, onToggle }: Props) {
  const label = bookmarked ? labels.remove : labels.add;
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={busy}
      aria-pressed={bookmarked}
      aria-label={label}
      title={label}
      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-50 ${
        bookmarked ? "text-indigo-600" : "text-slate-400 hover:text-slate-700"
      }`}
    >
      <BookmarkIcon filled={bookmarked} />
    </button>
  );
}
