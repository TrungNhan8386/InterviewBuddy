// UC-18 The real AI routes, answered by the test-only fake Gemini. Owner: Tài. SCRUM-291.
//
// scripts/run-system-tests.mjs starts the app with cypress/support/fake-gemini.cjs, which answers every request
// to generativelanguage.googleapis.com on the server with a valid response (no key, no quota). So these
// scenarios call the real routes, services, providers, validators and database code and need no browser stub.
// They are skipped when the app was started without the fake (an app that was already running, or SYSTEM_TEST_FAKE_AI=0).
// A request whose text contains FAKE_AI_FAIL_<status> makes the fake answer with that HTTP error.
import { qa } from "../support/helpers";
import { vnDate } from "../support/tai-helpers";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const CV = "Sinh viên Frontend. Đã làm website bán sách bằng React và Git, làm việc nhóm bốn người trong một học kỳ.";
const JD = "Thực tập sinh Frontend cần biết React và Git. Ưu tiên có kinh nghiệm Docker khi triển khai.";

const post = (url: string, body: Json, headers: Record<string, string> = {}) =>
  cy.request({ method: "POST", url, body, headers, failOnStatusCode: false });

describe("UC-18 Real AI routes (fake Gemini)", () => {
  let ids: Record<string, string>;

  before(function () {
    if (String(Cypress.expose("FAKE_AI") ?? "") !== "1") this.skip();
    qa().then((data) => { ids = data.ids.base; });
  });

  beforeEach(() => {
    cy.resetData(["base"]);
    cy.loginAs("base");
  });

  /** Creates an interview with the saved analysis of qa.base and returns its id. */
  const createSession = (type = "technical", language = "vi") =>
    post("/api/interview", { type, difficulty: "medium", language, targetPosition: "Frontend Intern", durationMinutes: 15, inputMode: "text" })
      .then((res) => { expect(res.status, "create interview").to.eq(201); return res.body.sessionId as string; });

  /** Opens the first question, answers it and returns the ids. */
  const firstTurn = (sessionId: string, answerText: string) =>
    post("/api/interview/next", { sessionId, afterAnswerId: null }).then((next) => {
      expect(next.status, "first question").to.eq(200);
      expect(next.body.action).to.eq("next_topic");
      const questionId = next.body.question.id as string;
      return post(`/api/interview/${sessionId}/answers`, { questionId, content: answerText, inputMode: "text", durationSeconds: 20 })
        .then((saved) => { expect(saved.status, "save answer").to.eq(201); return { questionId, answerId: saved.body.answer.id as string }; });
    });

  it("UC-18-S1 [F5]: CV and JD analysis returns a fit score from the real route", () => {
    post("/api/analyze-fit", { cv: CV, jd: JD, language: "vi" }).then((res) => {
      expect(res.status).to.eq(200);
      expect(res.body.fitScore).to.be.a("number");
      expect(res.body.matched).to.have.length(1);
      expect(res.body.missing).to.have.length(1);
      expect(res.body.coaching.strengths).to.have.length(1);
    });
    post("/api/analyze-fit", { cv: CV, jd: JD, language: "en" }).its("body.recommendation").should("include", "Docker");
  });

  it("UC-18-S2 [F5]: the analysis route maps provider errors to its own error codes", () => {
    const failing = (status: number) => post("/api/analyze-fit", { cv: `${CV} FAKE_AI_FAIL_${status}`, jd: JD, language: "vi" });
    failing(429).then((res) => { expect(res.status).to.eq(429); expect(res.body.error.code).to.eq("RATE_LIMIT"); });
    failing(503).then((res) => { expect(res.status).to.be.gte(500); expect(res.body.error.code).to.eq("SERVER_ERROR"); });
    failing(401).then((res) => { expect(res.status).to.be.gte(500); expect(res.body.error.code).to.eq("SERVER_ERROR"); });
    post("/api/analyze-fit", { cv: "quá ngắn", jd: JD }).its("status").should("eq", 400);
  });

  it("UC-18-S3 [F4]: the interviewer writes questions (JSON and streamed) and the answer gets feedback", () => {
    createSession().then((sessionId) => {
      firstTurn(sessionId, "Em dùng try catch và Promise reject để bắt lỗi bất đồng bộ. Em ghi log lỗi.").then(({ answerId }) => {
        post("/api/evaluate-answer", { answerId }).then((fb) => {
          expect(fb.status, "evaluate").to.eq(201);
          expect(fb.body.feedback.schemaVersion).to.eq("uc08-feedback-v1");
          expect(fb.body.feedback.overallScore).to.be.a("number");
        });
        // The same answer again is replayed from the database without a new AI call.
        post("/api/evaluate-answer", { answerId }).its("body.alreadySaved").should("eq", true);
        // The next question is requested as a server-sent event stream.
        cy.request({
          method: "POST", url: "/api/interview/next", body: { sessionId, afterAnswerId: answerId },
          headers: { Accept: "text/event-stream" }, failOnStatusCode: false,
        }).then((stream) => {
          expect(stream.status).to.eq(200);
          expect(String(stream.headers["content-type"])).to.include("text/event-stream");
          const text = String(stream.body);
          expect(text).to.include("event: ready");
          expect(text).to.include("event: delta");
          expect(text).to.include("event: complete");
        });
        // A similar question to practise: the AI writes one question and a tip, saved as a practice session.
        post("/api/practice/similar", { answerId }).then((similar) => {
          expect(similar.status).to.be.oneOf([200, 201]);
          expect(similar.body.sessionId).to.be.a("string");
        });
      });
    });
  });

  it("UC-18-S4 [F4]: a behavioral interview in English is scored with the STAR criterion", () => {
    createSession("behavioral", "en").then((sessionId) => {
      firstTurn(sessionId, "At my club I set up a meeting between two editors. We agreed on a schedule and posts went out on time.").then(({ answerId }) => {
        post("/api/evaluate-answer", { answerId }).then((fb) => {
          expect(fb.status).to.eq(201);
          expect(fb.body.feedback.scores.star.applicable).to.eq(true);
          expect(fb.body.feedback.outline.kind).to.eq("star");
        });
      });
    });
  });

  it("UC-18-S5 [F4]: AI errors while answering keep the answer and report a clear error code", () => {
    createSession().then((sessionId) => {
      firstTurn(sessionId, "Em chưa rõ lắm. FAKE_AI_FAIL_503").then(({ answerId }) => {
        post("/api/evaluate-answer", { answerId }).then((fb) => {
          expect(fb.status).to.be.gte(500);
          expect(fb.body.error.code).to.eq("AI_UNAVAILABLE");
        });
        post("/api/interview/next", { sessionId, afterAnswerId: answerId }).then((next) => {
          expect(next.status).to.be.gte(500);
          expect(next.body.error.code).to.be.a("string");
        });
        cy.request(`/api/interview/${sessionId}`).its("body.turns.0.answer").should("not.be.null");
      });
    });
    createSession().then((sessionId) => {
      firstTurn(sessionId, "Em dùng Promise. FAKE_AI_FAIL_429").then(({ answerId }) => {
        post("/api/evaluate-answer", { answerId }).then((fb) => { expect(fb.status).to.eq(429); expect(fb.body.error.code).to.eq("AI_RATE_LIMITED"); });
        post("/api/interview/next", { sessionId, afterAnswerId: answerId }).its("status").should("eq", 429);
      });
    });
  });

  it("UC-18-S6 [F7]: the report summary, practice set and practice plan come from the AI", () => {
    createSession().then((sessionId) => {
      firstTurn(sessionId, "Em dùng try catch và Promise reject để bắt lỗi. Em ghi log và hiển thị thông báo.").then(({ answerId }) => {
        post("/api/evaluate-answer", { answerId }).its("status").should("eq", 201);
        post(`/api/interview/${sessionId}/end`, {}).its("status").should("eq", 200);
        cy.request(`/api/report/${sessionId}`).then((report) => {
          expect(report.status).to.eq(200);
          expect(report.body.summary.status).to.eq("ready");
          expect(report.body.summary.strengths).to.have.length(1);
        });
        // The practice set of a finished interview: the two weakest criteria, three questions each.
        post("/api/practice/generate", { sessionId }).then((set) => {
          expect(set.status).to.eq(201);
          expect(set.body.groups).to.have.length(2);
          expect(set.body.groups[0].questions.length).to.be.gte(3);
        });
        post("/api/practice/generate", { sessionId }).its("body.alreadySaved").should("eq", true);
        // The practice plan for the next three days, based on this report.
        post("/api/practice-plan", { interviewDate: vnDate(2), language: "vi", sourceSessionId: sessionId }).then((plan) => {
          expect(plan.status).to.eq(201);
          expect(plan.body.plan.tasks).to.have.length(3);
          expect(plan.body.plan.general).to.eq(false);
        });
        cy.request("/api/practice-plan").its("body.plan.tasks").should("have.length", 3);
        cy.request("/api/practice-plan/status").its("status").should("eq", 200);
      });
    });
  });

  it("UC-18-S7 [F7]: a general practice plan is written when the account has no scored report", () => {
    cy.loginAs("empty");
    post("/api/practice-plan", { interviewDate: vnDate(1), language: "en" }).its("body.error.code").should("eq", "GENERAL_PLAN_CONFIRMATION");
    post("/api/practice-plan", { interviewDate: vnDate(1), language: "en", acceptGeneralPlan: true, targetPosition: "Frontend Intern" }).then((plan) => {
      expect(plan.status).to.eq(201);
      expect(plan.body.plan.general).to.eq(true);
      expect(plan.body.plan.tasks).to.have.length(2);
    });
  });

  it("UC-18-S8 [F7]: a failing summary leaves the report available with a retry", () => {
    createSession().then((sessionId) => {
      firstTurn(sessionId, "Em làm theo hướng dẫn. FAKE_AI_FAIL_503").then(({ answerId }) => {
        // The answer is saved without feedback (the AI fails for this text); the report still opens.
        post("/api/evaluate-answer", { answerId }).its("status").should("be.gte", 500);
        post(`/api/interview/${sessionId}/end`, {}).its("status").should("eq", 200);
        cy.request({ url: `/api/report/${sessionId}`, failOnStatusCode: false }).then((report) => {
          expect(report.status).to.be.oneOf([200, 409]);
        });
      });
    });
  });

  it("UC-18-S9 [F8]: the seeded behavioral report gets its practice set from the AI", () => {
    post("/api/practice/generate", { sessionId: ids.behavSession }).then((set) => {
      expect(set.status).to.eq(201);
      expect(set.body.language).to.eq("en");
      expect(set.body.groups.length).to.eq(2);
    });
  });
});
