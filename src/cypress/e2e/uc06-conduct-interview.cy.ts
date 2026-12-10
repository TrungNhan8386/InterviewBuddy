// UC-06 Conduct mock interview (F4). Owner: Khang. SCRUM-293.
// Real data: the open HR session of qa.base has one saved question waiting for an answer, so the
// chat resumes without asking the AI. New AI questions are only stubbed for error cases; the
// multi-question flow uses a practice session, whose questions are saved in advance (no AI).
import { stubAiError, stubEvaluateAnswer } from "../support/ai-stubs";
import { fillReact, qa, text as chars, noHorizontalOverflow } from "../support/helpers";

describe("UC-06 Conduct mock interview", () => {
  let ids: Record<string, string>;
  let text: Record<string, string | string[]>;

  before(() => {
    qa().then((data) => {
      ids = data.ids.base;
      text = data.text;
    });
  });

  beforeEach(() => {
    cy.resetData(["base", "empty"]);
  });

  it("UC-06-S1 [F4]: reopening an unfinished interview shows the waiting question, progress and timer", () => {
    cy.loginAs("base");
    cy.visit(`/interview/${ids.openSession}`);
    cy.contains(String(text.openQ1)).should("be.visible");
    cy.contains("Câu 1 / 3").should("be.visible");
    cy.contains("Thời gian còn lại").should("be.visible");
    cy.contains("Phỏng vấn HR").should("be.visible");
  });

  it("UC-06-S2 [F4]: an empty answer is not sent", () => {
    cy.intercept("POST", `/api/interview/${ids.openSession}/answers`).as("save");
    cy.loginAs("base");
    cy.visit(`/interview/${ids.openSession}`);
    cy.contains(String(text.openQ1)).should("be.visible");
    cy.get("textarea").first().type("   ");
    cy.contains("button", /^Gửi$/).click({ force: true });
    cy.contains("Hãy viết câu trả lời trước khi gửi.").should("be.visible");
    cy.get("@save.all").should("have.length", 0);
  });

  it("UC-06-S3 [F4]: the answer box accepts 12,000 characters and blocks 12,001", () => {
    cy.loginAs("base");
    cy.visit(`/interview/${ids.openSession}`);
    cy.contains(String(text.openQ1)).should("be.visible");
    fillReact("textarea", chars(12000));
    cy.contains("12000/12000").should("be.visible");
    cy.contains("Câu trả lời dài quá").should("not.exist");
    fillReact("textarea", chars(12001));
    cy.contains("Câu trả lời dài quá 12000 ký tự, hãy rút gọn.").should("be.visible");
    cy.contains("button", /^Gửi$/).should("be.disabled");
  });

  it("UC-06-S4 [F4]: a sent answer is saved and the interview continues with the next question", () => {
    cy.loginAs("base");
    cy.request<{ sessionId: string }>("POST", "/api/practice/start", { practiceQuestionId: ids.practiceQ1, mode: "all" }).then(({ body }) => {
      stubEvaluateAnswer(body.sessionId);
      cy.intercept("POST", `/api/interview/${body.sessionId}/answers`).as("save");
      cy.visit(`/interview/${body.sessionId}`);
      cy.contains((text.practice as string[])[0]).should("be.visible");
      cy.get("textarea").first().type("Em làm website bán sách bằng React. Em phụ trách giỏ hàng.", { delay: 0 });
      cy.contains("button", /^Gửi$/).click();
      cy.wait("@save").its("response.statusCode").should("be.oneOf", [200, 201]);
      cy.contains("button", "Tiếp tục phỏng vấn").click();
      cy.contains((text.practice as string[])[1]).should("be.visible");
      cy.contains("Em làm website bán sách bằng React.").should("be.visible");
    });
  });

  it("UC-06-S5 [F4]: ending before any answer asks for confirmation, closes the interview and goes to the Dashboard", () => {
    cy.loginAs("base");
    cy.visit(`/interview/${ids.openSession}`);
    cy.contains(String(text.openQ1)).should("be.visible");
    cy.contains("button", "Kết thúc phỏng vấn").click();
    cy.contains("Kết thúc buổi phỏng vấn?").should("be.visible");
    cy.contains("Bạn đã trả lời 0 câu.").should("be.visible");
    cy.contains("button", "Tiếp tục phỏng vấn").click();
    cy.contains("Kết thúc buổi phỏng vấn?").should("not.exist");
    cy.contains("button", "Kết thúc phỏng vấn").click();
    cy.contains("button", /^Kết thúc$/).click();
    cy.location("pathname").should("eq", "/dashboard");
    cy.request(`/api/interview/${ids.openSession}`).its("body.status").should("not.eq", "in_progress");
  });

  it("UC-06-S6 [F4]: when the AI cannot write the first question, the chat shows the error and Try again", () => {
    stubAiError("POST", "/api/interview/next", 502, "AI_UNAVAILABLE", "next");
    cy.loginAs("base");
    cy.visit(`/interview/${ids.freshSession}`);
    cy.wait("@next");
    cy.contains("Không kết nối được AI. Hãy thử lại.").should("be.visible");
    cy.contains("button", "Thử lại").click();
    cy.wait("@next");
    cy.contains("Không kết nối được AI. Hãy thử lại.").should("be.visible");
  });

  it("UC-06-S7 [F4]: a wrong interview id shows that the interview was not found", () => {
    cy.loginAs("base");
    cy.visit("/interview/00000000-0000-4000-8000-00000000beef");
    cy.contains("Không mở được buổi phỏng vấn").should("be.visible");
    cy.contains("Không tìm thấy buổi phỏng vấn này, hoặc nó không thuộc tài khoản của bạn.").should("be.visible");
  });

  it("UC-06-S8 [F4]: another user cannot open someone else's interview", () => {
    cy.loginAs("empty");
    cy.visit(`/interview/${ids.openSession}`);
    cy.contains("Không tìm thấy buổi phỏng vấn này, hoặc nó không thuộc tài khoản của bạn.").should("be.visible");
    cy.contains(String(text.openQ1)).should("not.exist");
  });

  it("UC-06-S9 [F4]: the chat fits a 360 px phone screen", () => {
    cy.viewport(360, 740);
    cy.loginAs("base");
    cy.visit(`/interview/${ids.openSession}`);
    cy.contains(String(text.openQ1)).should("be.visible");
    cy.contains("button", /^Gửi$/).should("be.visible");
    noHorizontalOverflow();
  });

  it("UC-06-S10 [F4]: ending after some answers closes the session and shows the end screen", () => {
    cy.loginAs("base");
    cy.request<{ sessionId: string }>("POST", "/api/practice/start", { practiceQuestionId: ids.practiceQ1, mode: "all" }).then(({ body }) => {
      stubEvaluateAnswer(body.sessionId);
      cy.visit(`/interview/${body.sessionId}`);
      cy.get("textarea").first().type("Em làm website bán sách bằng React. Em phụ trách giỏ hàng.", { delay: 0 });
      cy.contains("button", /^Gửi$/).click();
      cy.wait("@evaluate");
      cy.contains("button", "Tiếp tục phỏng vấn").click();
      cy.contains((text.practice as string[])[1]).should("be.visible");
      cy.contains("button", "Kết thúc phỏng vấn").click();
      cy.contains("Bạn đã trả lời 1 câu.").should("be.visible");
      cy.contains("button", /^Kết thúc$/).click();
      cy.contains("Đã xong phần luyện tập").should("be.visible");
      cy.contains("a, button", "Quay lại báo cáo").should("be.visible");
      cy.request(`/api/interview/${body.sessionId}`).its("body.status").should("eq", "completed");
    });
  });
});
