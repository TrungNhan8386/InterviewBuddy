"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AnswerFeedback from "@/components/answer-feedback/AnswerFeedback";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { FEEDBACK_TEXT } from "@/lib/answer-feedback/text";
import type { AnswerFeedback as Feedback } from "@/lib/answer-feedback/types";
import { loadChatSession } from "@/lib/interview-chat/client";
import type { ChatQuestion, InterviewLanguage } from "@/lib/interview-chat/types";
import { REPORT_STATE_TEXT } from "@/lib/report-view/text";
import { SavedFeedbackError, loadSavedFeedback } from "@/lib/report-view/saved-feedback";

// Saved feedback of one answer, opened from the Report timeline (UC-09 step 7, UC-08 AF "open from
// report"). Owner: Tài. Jira: SCRUM-226 (BUG-07). Route: /reports/{sessionId}/answers/{answerId}.
// Reads the session (question, answer text, language, duration) and GET /api/evaluate-answer only, so
// no AI call is made. Shown with Khang's AnswerFeedback component and one "Back to Report" button.

type Loaded = {
  language: InterviewLanguage;
  question: ChatQuestion;
  answer: string;
  durationSeconds: number | null;
};

type State =
  | { kind: "loading" }
  | { kind: "error"; message: "answerNotFound" | "feedbackError" | "unauthorized" | "notFound" }
  | { kind: "none"; loaded: Loaded }
  | { kind: "generating"; loaded: Loaded }
  | { kind: "ready"; loaded: Loaded; feedback: Feedback };

export default function ReportAnswerFeedback({ sessionId, answerId }: { sessionId: string; answerId: string }) {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [language, setLanguage] = useState<InterviewLanguage>("vi");
  const [attempt, setAttempt] = useState(0);
  const reportHref = `/reports/${encodeURIComponent(sessionId)}`;
  const S = REPORT_STATE_TEXT[language];

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const [session, saved] = await Promise.all([
          loadChatSession(sessionId),
          loadSavedFeedback(answerId, controller.signal),
        ]);
        if (controller.signal.aborted) return;
        const lang: InterviewLanguage = session.settings.language === "en" ? "en" : "vi";
        setLanguage(lang);
        const turn = session.turns.find((item) => item.answer?.id === answerId);
        if (!turn?.answer) return setState({ kind: "error", message: "answerNotFound" });
        const loaded: Loaded = {
          language: lang,
          question: turn.question,
          answer: turn.answer.content,
          durationSeconds: turn.answer.inputMode === "voice" ? turn.answer.durationSeconds ?? null : null,
        };
        if (saved.status === "ready") setState({ kind: "ready", loaded, feedback: saved.feedback });
        else if (saved.status === "generating") setState({ kind: "generating", loaded });
        else setState({ kind: "none", loaded });
      } catch (error) {
        if (controller.signal.aborted || (error instanceof DOMException && error.name === "AbortError")) return;
        const code = error instanceof SavedFeedbackError ? error.code : (error as { code?: string })?.code;
        setState({
          kind: "error",
          message: code === "UNAUTHORIZED" ? "unauthorized" : code === "NOT_FOUND" ? "notFound" : "feedbackError",
        });
      }
    })();
    return () => controller.abort();
  }, [sessionId, answerId, attempt]);

  const backLink = (
    <Link
      href={reportHref}
      className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-100"
    >
      {S.backToReport}
    </Link>
  );

  if (state.kind === "loading") {
    return (
      <p role="status" className="py-10 text-center text-sm text-slate-600">
        {S.loadingFeedback}
      </p>
    );
  }

  if (state.kind === "error") {
    const title =
      state.message === "unauthorized" ? S.errors.UNAUTHORIZED.title
        : state.message === "notFound" || state.message === "answerNotFound" ? S.errors.NOT_FOUND.title
          : S.feedbackErrorTitle;
    const body =
      state.message === "unauthorized" ? S.errors.UNAUTHORIZED.body
        : state.message === "answerNotFound" ? S.answerNotFound
          : state.message === "notFound" ? S.errors.NOT_FOUND.body
            : S.feedbackErrorBody;
    return (
      <Card className="mx-auto max-w-lg space-y-3 text-center" role="alert">
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="text-sm text-slate-600">{body}</p>
        <div className="flex flex-col justify-center gap-2 sm:flex-row">
          {state.message === "feedbackError" && <Button onClick={() => { setState({ kind: "loading" }); setAttempt((n) => n + 1); }}>{S.retry}</Button>}
          {backLink}
        </div>
      </Card>
    );
  }

  if (state.kind === "none" || state.kind === "generating") {
    const generating = state.kind === "generating";
    return (
      <Card className="mx-auto max-w-2xl space-y-3" role="status">
        <h1 className="text-lg font-semibold">{generating ? S.generatingTitle : S.noFeedbackTitle}</h1>
        <p className="break-words text-sm text-slate-700">{state.loaded.question.content}</p>
        <p className="text-sm text-slate-600">{generating ? S.generatingBody : S.noFeedbackBody}</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          {generating && <Button onClick={() => { setState({ kind: "loading" }); setAttempt((n) => n + 1); }}>{S.retry}</Button>}
          {backLink}
        </div>
      </Card>
    );
  }

  const { loaded, feedback } = state;
  const noop = () => undefined;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={reportHref} className="text-sm font-medium text-indigo-700 hover:underline">
        ← {S.backToReport}
      </Link>
      <AnswerFeedback
        text={FEEDBACK_TEXT[loaded.language]}
        language={loaded.language}
        question={loaded.question}
        answer={loaded.answer}
        durationSeconds={loaded.durationSeconds}
        state={{ kind: "ready", feedback }}
        collapsed={false}
        onBack={noop}
        onShow={noop}
        onRetry={noop}
        onContinue={noop}
        onCancel={noop}
        returnAction={{ label: S.backToReport, onClick: () => router.push(reportHref) }}
      />
    </div>
  );
}
