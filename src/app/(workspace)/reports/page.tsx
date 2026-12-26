import type { Metadata } from "next";
import ReportsView from "@/components/reports/ReportsView";

export const metadata: Metadata = {
  title: "Báo cáo – InterviewBuddy",
};

// Reports, /reports. Owner: Tài. Lists the finished interviews that have a report (UC-09);
// each row opens /reports/{sessionId}. Same data as History (GET /api/history).
export default function ReportsPage() {
  return <ReportsView />;
}
