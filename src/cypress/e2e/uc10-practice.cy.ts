// UC-10 Practice targeted questions (F8). Owner: Khang. SCRUM-293.
// The technical report of qa.base has 3 saved practice questions (no AI needed); the behavioral
// report has none, so opening it generates a set (stubbed unless AI_MOCK=1).
import { stubAiError, stubEvaluateAnswer, stubPracticeGenerate } from "../support/ai-stubs";
import { failRoute, qa } from "../support/helpers";

describe("UC-10 Practice targeted questions", () => {
  let ids: Record<string, string>;
  let practice: string[];

  before(() => {
    qa().then((data) => {
      ids = data.ids.base;
      practice = data.text.practice as string[];
    });
  });

  beforeEach(() => {
    cy.resetData(["base"]);
    cy.loginAs("base");
  });

  it("UC-10-S1 [F8]: the report groups the saved practice questions by the two weakest criteria", () => {
    cy.visit(`/reports/${ids.techSession}`);
    cy.contains("Câu hỏi luyện tập theo điểm yếu").should("be.visible");
    cy.contains("Điểm trung bình 5/10").should("exist");
    cy.contains("Điểm trung bình 6.5/10").should("exist");
    practice.forEach((q) => cy.contains(q).should("be.visible"));
    cy.contains("button", "Luyện câu này").should("have.length.at.least", 1);
  });

  it("UC-10-S2 [F8]: Practice this question opens a practice session without a time limit", () => {
    cy.visit(`/reports/${ids.techSession}`);
    cy.contains(practice[0]).parents("li, article, div").contains("button", "Luyện câu này").first().click();
    cy.location("pathname", { timeout: 20000 }).should("match", /^\/interview\/[0-9a-f-]{36}$/);
    cy.contains(practice[0]).should("be.visible");
    cy.contains("Không giới hạn thời gian").should("be.visible");
  });

  it("UC-10-S3 [F8]: a practice session for all questions moves to the next saved question after Continue", () => {
    cy.request<{ sessionId: string }>("POST", "/api/practice/start", { practiceQuestionId: ids.practiceQ1, mode: "all" }).then(({ body }) => {
      stubEvaluateAnswer(body.sessionId);
      cy.visit(`/interview/${body.sessionId}`);
      cy.contains(practice[0]).should("be.visible");
      cy.get("textarea").first().type("Em làm website bán sách bằng React. Em phụ trách giỏ hàng và giảm lỗi thanh toán.", { delay: 0 });
      cy.contains("button", /^Gửi$/).click();
      cy.wait("@evaluate");
      cy.contains("button", "Tiếp tục phỏng vấn").click();
      cy.contains(practice[1]).should("be.visible");
    });
  });

  it("UC-10-S4 [F8]: finishing a single practice question ends the session and links back to the report", () => {
    cy.request<{ sessionId: string }>("POST", "/api/practice/start", { practiceQuestionId: ids.practiceQ3, mode: "single" }).then(({ body }) => {
      stubEvaluateAnswer(body.sessionId);
      cy.visit(`/interview/${body.sessionId}`);
      cy.contains(practice[2]).should("be.visible");
      cy.get("textarea").first().type("Em chọn Next.js cho dự án vì cần SEO. Kết quả trang tải nhanh hơn.", { delay: 0 });
      cy.contains("button", /^Gửi$/).click();
      cy.wait("@evaluate");
      cy.contains("button", "Tiếp tục phỏng vấn").click();
      cy.contains("Đã xong phần luyện tập").should("be.visible");
      cy.contains("a, button", "Quay lại báo cáo").click();
      cy.location("pathname").should("eq", `/reports/${ids.techSession}`);
    });
  });

  it("UC-10-S5 [F8]: a report without saved questions generates a new practice set", () => {
    stubPracticeGenerate(ids.behavSession, "en");
    cy.visit(`/reports/${ids.behavSession}`);
    cy.wait("@generate");
    cy.contains("Targeted practice questions").should("be.visible");
    cy.contains("Describe a project using the STAR structure.").should("be.visible");
    cy.contains("Give a concrete example of feedback you acted on.").should("be.visible");
  });

  it("UC-10-S6 [F8]: when the daily AI limit is reached the page explains it without Try again", () => {
    stubAiError("POST", "/api/practice/generate", 429, "AI_DAILY_LIMIT", "generate");
    cy.visit(`/reports/${ids.behavSession}`);
    cy.wait("@generate");
    cy.contains("Could not create practice questions").scrollIntoView().should("be.visible");
    cy.contains("You have used all AI calls for today. The limit resets at 00:00 Vietnam time.").should("be.visible");
    cy.contains("button", "Try again").should("not.exist");
  });

  it("UC-10-S7 [F8]: when the AI is unavailable, Try again generates the questions", () => {
    stubPracticeGenerate(ids.behavSession, "en");
    const api = failRoute("POST", "/api/practice/generate", 502, "AI_UNAVAILABLE");
    cy.visit(`/reports/${ids.behavSession}`);
    cy.contains("Could not create practice questions").scrollIntoView().should("be.visible");
    cy.then(() => {
      api.on = false;
    });
    cy.contains("button", "Try again").click();
    cy.contains("Describe a project using the STAR structure.").should("be.visible");
  });

  it("UC-10-S8 [F8]: starting the same practice question twice reopens the open session instead of a new one", () => {
    cy.request<{ sessionId: string; resumed: boolean }>("POST", "/api/practice/start", { practiceQuestionId: ids.practiceQ2, mode: "single" }).then((first) => {
      expect(first.status).to.eq(201);
      cy.request<{ sessionId: string; resumed: boolean }>("POST", "/api/practice/start", { practiceQuestionId: ids.practiceQ2, mode: "single" }).then((second) => {
        expect(second.status).to.eq(200);
        expect(second.body.resumed).to.eq(true);
        expect(second.body.sessionId).to.eq(first.body.sessionId);
      });
    });
  });
});
