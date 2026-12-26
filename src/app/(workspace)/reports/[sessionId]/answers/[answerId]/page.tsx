import type { Metadata } from "next";
import ReportAnswerFeedback from "@/components/report/ReportAnswerFeedback";

export const metadata: Metadata = {
  title: "Nhận xét câu trả lời – InterviewBuddy",
};

// Saved feedback of one answer, opened from the Report timeline (UC-09 step 7). Owner: Tài. SCRUM-226.
export default async function ReportAnswerPage({
  params,
}: {
  params: Promise<{ sessionId: string; answerId: string }>;
}) {
  const { sessionId, answerId } = await params;
  return <ReportAnswerFeedback sessionId={sessionId} answerId={answerId} />;
}
