import type { Metadata } from "next";
import SharedReportView from "@/components/shared-report/SharedReportView";
import { SHARED_REPORT_DEMOS, type SharedReportDemo } from "@/lib/shared-report/client";

// /share/{token} – shared report, read only, no sign-in (UC-16). Owner: Khang. Jira: SCRUM-240.
// Outside app/(workspace) and not in proxy.ts protectedRoutes, so a mentor without an account
// can open it. Not indexed by search engines, and the token is never sent as a Referer.
// Sample states: ?demo=ready | unavailable | error | loading
export const metadata: Metadata = {
  title: "Báo cáo được chia sẻ – InterviewBuddy",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

export default async function SharedReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ demo?: string }>;
}) {
  const [{ token }, { demo }] = await Promise.all([params, searchParams]);
  const variant = SHARED_REPORT_DEMOS.includes(demo as SharedReportDemo) ? (demo as SharedReportDemo) : undefined;
  return <SharedReportView token={token} demo={variant} />;
}
