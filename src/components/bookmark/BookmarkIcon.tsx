// Bookmark icon (UC-12). Filled when the question is bookmarked. Owner: Khang. SCRUM-239.
export default function BookmarkIcon({ filled, className = "h-5 w-5" }: { filled: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
      <path strokeLinejoin="round" d="M6 3.75h12a.75.75 0 0 1 .75.75v16.19a.5.5 0 0 1-.79.41L12 17l-5.96 4.1a.5.5 0 0 1-.79-.41V4.5A.75.75 0 0 1 6 3.75Z" />
    </svg>
  );
}
