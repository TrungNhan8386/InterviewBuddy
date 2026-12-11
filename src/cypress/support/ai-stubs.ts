// Stubs for the AI routes (SCRUM-293). Owner: Khang.
//
// The system tests must not call Gemini: it costs quota and its answers change between runs.
// Until Hưng's server-side AI_MOCK (SCRUM-285) is on, these helpers answer the AI routes in the
// browser with fixtures that follow the API contracts in docs/api/. With AI_MOCK=1 the success
// stubs step aside and the real routes answer from Hưng's mock; error stubs always apply, because
// they test how the page reacts to a given error.
// Everything else (Supabase, sessions, answers, reports, bookmarks, share links) runs for real.

export const aiMockOn = () => String(Cypress.expose("AI_MOCK") ?? "") === "1";

type Language = "vi" | "en";
type RoundType = "technical" | "behavioral" | "hr";

/** POST /api/analyze-fit answers with cypress/fixtures/ai/analyze-fit.<language>.json. */
export function stubAnalyzeFit(language: Language = "vi") {
  if (aiMockOn()) return cy.intercept("POST", "/api/analyze-fit").as("analyzeFit");
  return cy.intercept("POST", "/api/analyze-fit", { fixture: `ai/analyze-fit.${language}.json` }).as("analyzeFit");
}

/** Any AI route answers with an error envelope { error: { code, message } }. */
export function stubAiError(method: "GET" | "POST", url: string, status: number, code: string, alias = "aiError") {
  return cy.intercept(method, url, { statusCode: status, body: { error: { code, message: `Stubbed ${code}` } } }).as(alias);
}

type SessionTurn = { question: { id: string; content: string }; answer: { id: string; content: string } | null };

/**
 * POST /api/evaluate-answer answers with a valid uc08-feedback-v1 result for the answer that was
 * just saved. The handler reads the session (real API) to find the question of that answer, so
 * the ids in the stub match the database. GET (saved feedback) keeps using the real route.
 */
export function stubEvaluateAnswer(sessionId: string, opts: { overall?: number } = {}) {
  if (aiMockOn()) return cy.intercept("POST", "/api/evaluate-answer").as("evaluate");
  return cy
    .intercept("POST", "/api/evaluate-answer", async (req) => {
      const { answerId } = req.body as { answerId: string };
      const session = await (await fetch(`/api/interview/${sessionId}`, { cache: "no-store" })).json();
      const turn = (session.turns as SessionTurn[]).find((t) => t.answer?.id === answerId);
      if (!turn?.answer) {
        req.reply({ statusCode: 404, body: { error: { code: "NOT_FOUND", message: "Stub: answer not found" } } });
        return;
      }
      req.reply({
        statusCode: 201,
        body: {
          feedback: feedbackFor({
            answerId,
            questionId: turn.question.id,
            sessionId,
            type: session.settings.type as RoundType,
            language: session.settings.language as Language,
            answer: turn.answer.content,
            overall: opts.overall,
          }),
          state: "ready",
          alreadySaved: false,
        },
      });
    })
    .as("evaluate");
}

/** A feedback object in the shape of docs/api/examples/evaluate-answer.*.response.json. */
export function feedbackFor(p: {
  answerId: string; questionId: string; sessionId: string; type: RoundType; language: Language; answer: string; overall?: number;
}) {
  const quote = p.answer.trim().split(/(?<=[.!?])\s+/)[0].replace(/[.!?]$/, "");
  const vi = p.language === "vi";
  const item = (score: number) => ({ score, reason: vi ? "Lý do mẫu cho kiểm thử." : "Sample reason for the test.", quotes: [quote], applicable: true });
  const behavioral = p.type === "behavioral";
  return {
    id: "00000000-0000-4000-8000-00000000f001",
    answerId: p.answerId,
    questionId: p.questionId,
    sessionId: p.sessionId,
    createdAt: new Date().toISOString(),
    schemaVersion: "uc08-feedback-v1",
    rubricVersion: "uc08-rubric-v1",
    language: p.language,
    questionType: p.type,
    confidenceBasis: "text_estimated",
    scores: {
      content: item(8),
      star: behavioral ? item(6) : { score: null, reason: null, quotes: [], applicable: false },
      clarity: item(7),
      confidence: item(6),
    },
    overallScore: p.overall ?? (behavioral ? 6.8 : 7),
    strengths: [vi ? "Điểm mạnh mẫu cho kiểm thử." : "Sample strength."],
    improvements: [vi ? "Điểm cần cải thiện mẫu cho kiểm thử." : "Sample improvement."],
    outline: behavioral
      ? { kind: "star", sections: ["Situation", "Task", "Action", "Result"].map((label) => ({ label, guidance: `Sample ${label}.` })) }
      : { kind: "key_points", sections: [{ label: vi ? "Ý chính" : "Key point", guidance: vi ? "Gợi ý mẫu." : "Sample guidance." }] },
    labels: vi
      ? { content: "Nội dung", star: "Cấu trúc STAR", clarity: "Rõ ràng", confidence: "Tự tin (ước tính từ văn bản)", notApplicable: "Không áp dụng" }
      : { content: "Content", star: "STAR structure", clarity: "Clarity", confidence: "Confidence (text-estimated)", notApplicable: "Not applicable" },
    disclaimer: vi ? "Nhận xét do AI tạo, chỉ để luyện tập." : "AI feedback is for practice only.",
  };
}

/** POST /api/practice/generate answers with a new practice set (docs/api/PRACTICE_API_v1.md). */
export function stubPracticeGenerate(sessionId: string, language: Language = "en") {
  if (aiMockOn()) return cy.intercept("POST", "/api/practice/generate").as("generate");
  const q = (n: number, text: string) => ({ id: `00000000-0000-4000-8000-00000000a${String(n).padStart(3, "0")}`, position: n, question: text, tip: "Sample tip.", practiceSessionId: null });
  return cy
    .intercept("POST", "/api/practice/generate", {
      statusCode: 201,
      body: {
        sessionId,
        state: "ready",
        language,
        generatedAt: new Date().toISOString(),
        noMajorWeakness: false,
        alreadySaved: false,
        groups: [
          { criterion: "structure", score: 6, questions: [q(1, "Describe a project using the STAR structure."), q(2, "Tell me about a deadline you missed and what you learned.")] },
          { criterion: "content", score: 7, questions: [q(3, "Give a concrete example of feedback you acted on.")] },
        ],
      },
    })
    .as("generate");
}
