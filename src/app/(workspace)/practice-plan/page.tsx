import type { Metadata } from "next";
import PracticePlanLoader from "@/components/practice-plan/PracticePlanLoader";
import PracticePlanView from "@/components/practice-plan/PracticePlanView";
import { PLAN_DEMOS, mockPlan } from "@/lib/practice-plan/mock";
import type { PlanDemo } from "@/lib/practice-plan/types";

export const metadata: Metadata = {
  title: "Kế hoạch luyện tập – InterviewBuddy",
};

// Practice Plan (UC-13), /practice-plan. Owner: Tài.
// SCRUM-201 (W8): skeleton with sample data. Try the states with ?demo=empty | general | default.
// SCRUM-247 (W9): without ?demo the page loads the saved plan and creates one through /api/practice-plan.
// Later (SCRUM-248): save task status through the plan API.
export default async function PracticePlanPage({
  searchParams,
}: {
  searchParams: Promise<{ demo?: string }>;
}) {
  const { demo } = await searchParams;
  // Today in Vietnam time, from the server, so server and browser render the same dates.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());

  if (!PLAN_DEMOS.includes(demo as PlanDemo)) return <PracticePlanLoader today={today} />;
  return <PracticePlanView today={today} plan={mockPlan(today, demo as PlanDemo)} />;
}
