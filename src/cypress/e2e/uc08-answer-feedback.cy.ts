// UC-08 View answer feedback (F6). Owner: Khang. SCRUM-293.
// Saved feedback comes from the seed (real GET /api/evaluate-answer); new feedback after an answer
// comes from stubEvaluateAnswer (no Gemini call) unless AI_MOCK=1.
import { stubAiError, stubEvaluateAnswer } from "../support/ai-stubs";
import { qa } from "../support/helpers";

describe("UC-08 View answer feedback", () => {
  let ids: Record<string, string>;
  let text: Record<string, string | string[]>;

  before(() => {
    qa().then((data) => {
      ids = data.ids.base;
      text = data.text;
    });
  });

  beforeEach(() => {
    cy.resetData(["base"]);
    cy.loginAs("base");
  });

  // Answers the seeded open HR question in the chat.
  function answerOpenQuestion(answer = "Em thích sản phẩm của công ty. Em đã dùng React hai năm và muốn học thêm từ đội ngũ.") {
    cy.visit(`/interview/${ids.openSession}`);
    cy.contains(String(text.openQ1)).should("be.visible");
    cy.get("textarea").first().type(answer, { delay: 0 });
    cy.contains("button", /^Gửi$/).click();
  }

  it("UC-08-S1 [F6]: the report opens the saved feedback of a technical answer with its scores", () => {
    cy.visit(`/reports/${ids.techSession}`);
    cy.contains(String(text.techQ1)).parent().contains("Xem nhận xét").click();
    cy.location("pathname").should("eq", `/reports/${ids.techSession}/answers/${ids.techA1}`);
    cy.contains("Nhận xét câu trả lời").should("be.visible");
    cy.contains("7.0").should("be.visible");
    cy.contains("Nội dung").parent().should("contain", "8/10");
    cy.contains("Không chấm STAR vì đây không phải câu hỏi hành vi.").should("be.visible");
  });

  it("UC-08-S2 [F6]: a behavioral answer in English shows the STAR score and the STAR outline", () => {
    cy.visit(`/reports/${ids.behavSession}/answers/${ids.behavA1}`);
    cy.contains("Answer feedback").should("be.visible");
    cy.contains("STAR structure").should("be.visible");
    cy.contains("Situation").should("be.visible");
    cy.contains("Result").should("be.visible");
    cy.contains(String(text.behavQ1)).should("be.visible");
  });

  it("UC-08-S3 [F6]: after an answer is sent, the chat shows its feedback and Continue interview", () => {
    stubEvaluateAnswer(ids.openSession);
    answerOpenQuestion();
    cy.wait("@evaluate");
    cy.contains("Nhận xét câu trả lời").should("be.visible");
    cy.contains("7.0").should("be.visible");
    cy.contains("Điểm mạnh mẫu cho kiểm thử.").should("be.visible");
    cy.contains("button", "Tiếp tục phỏng vấn").should("be.enabled");
  });

  it("UC-08-S4 [F6]: when the AI fails, the answer stays saved and the user can retry or continue without feedback", () => {
    stubAiError("POST", "/api/evaluate-answer", 502, "AI_UNAVAILABLE", "evaluate");
    answerOpenQuestion();
    cy.wait("@evaluate");
    cy.contains("Chưa tạo được nhận xét cho câu trả lời này. Câu trả lời của bạn vẫn được lưu.").should("be.visible");
    cy.contains("button", "Thử lại").should("be.visible");
    cy.contains("button", "Tiếp tục không cần nhận xét").should("be.visible");
    cy.request(`/api/interview/${ids.openSession}`).its("body.turns.0.answer").should("not.be.null");
  });

  it("UC-08-S5 [F6]: Back to report returns from the feedback page to the report", () => {
    cy.visit(`/reports/${ids.techSession}/answers/${ids.techA2}`);
    cy.contains(String(text.techQ2)).should("be.visible");
    cy.contains("a, button", "Quay lại báo cáo").first().click();
    cy.location("pathname").should("eq", `/reports/${ids.techSession}`);
  });

  it("UC-08-S6 [F6]: an answer that does not exist or belongs to someone else is not shown", () => {
    cy.visit(`/reports/${ids.techSession}/answers/00000000-0000-4000-8000-00000000dead`);
    cy.contains(/Không tìm thấy/).should("be.visible");
    cy.contains("button, a", "Quay lại báo cáo").should("be.visible");
    cy.request({ url: "/api/evaluate-answer?answerId=00000000-0000-4000-8000-0000000d0121", failOnStatusCode: false })
      .its("status")
      .should("eq", 404);
  });

  it("UC-08-S7 [F6]: the daily AI limit message is shown and the interview can still continue", () => {
    stubAiError("POST", "/api/evaluate-answer", 429, "AI_DAILY_LIMIT", "evaluate");
    answerOpenQuestion();
    cy.wait("@evaluate");
    cy.contains("Bạn đã dùng hết lượt AI hôm nay.").should("be.visible");
    cy.contains("button", "Tiếp tục không cần nhận xét").should("be.visible");
  });
});
