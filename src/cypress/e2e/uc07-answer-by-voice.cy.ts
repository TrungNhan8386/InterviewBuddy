// UC-07 Answer by voice (F5). Owner: Tài. SCRUM-289.
// The browser's speech recognition is replaced by a fake (support/tai-helpers.ts → fakeSpeech) that the
// test drives, so no microphone is needed. Answers are saved for real; the interview is a practice
// session of qa.base whose questions are saved in advance (no AI), and the AI scoring is stubbed.
import { stubEvaluateAnswer } from "../support/ai-stubs";
import { qa } from "../support/helpers";
import { fakeSpeech, speech } from "../support/tai-helpers";

const T = {
  start: "Trả lời bằng giọng nói",
  stop: "Dừng ghi",
  listening: "Đang nghe… Nói câu trả lời của bạn",
  stopFirst: "Bấm “Dừng ghi” trước, kiểm tra và sửa bản chép lời rồi mới gửi.",
  denied: "Trình duyệt chưa được phép dùng micro.",
  noSpeech: "Không nghe thấy tiếng nói. Hãy nói gần micro hơn rồi thử lại, hoặc gõ câu trả lời.",
  network: "Mất kết nối tới dịch vụ nhận giọng nói. Phần đã nhận được vẫn ở trong ô",
  unsupported: "Trình duyệt này không hỗ trợ nhận giọng nói, nên chỉ trả lời bằng cách gõ được.",
};

describe("UC-07 Answer by voice", () => {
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

  /** Starts a practice interview (saved questions, no AI) and opens it with the given speech support. */
  function openInterview(supported = true) {
    return cy
      .request<{ sessionId: string }>("POST", "/api/practice/start", { practiceQuestionId: ids.practiceQ1, mode: "all" })
      .its("body.sessionId")
      .then((sessionId: string) => {
        cy.visit(`/interview/${sessionId}`, { onBeforeLoad: fakeSpeech(supported) });
        cy.contains(practice[0]).should("be.visible");
        return cy.wrap(sessionId);
      });
  }

  const mic = () => cy.contains("button", new RegExp(`^(${T.start}|${T.stop})$`));
  const send = () => cy.contains("button", /^Gửi$/);

  it("UC-07-S1 [F5]: the microphone button starts listening in the interview language and locks Send until it stops", () => {
    openInterview();
    mic().should("contain", T.start).click();
    speech().its("lang").should("eq", "vi-VN");
    mic().should("contain", T.stop).and("have.attr", "aria-pressed", "true");
    cy.contains(T.listening).should("be.visible");
    cy.get("#answer").should("have.attr", "readonly");
    cy.contains(T.stopFirst).should("be.visible");
    send().should("be.disabled");
    mic().click();
    mic().should("contain", T.start);
    cy.get("#answer").should("not.have.attr", "readonly");
  });

  it("UC-07-S2 [F5]: recognised words appear in the answer box while speaking and stay there after Stop", () => {
    openInterview();
    mic().click();
    speech().then((s) => s.say("Em đã làm", false));
    cy.get("#answer").should("have.value", "Em đã làm");
    speech().then((s) => s.say("Em đã làm website bán sách bằng React."));
    cy.get("#answer").should("have.value", "Em đã làm website bán sách bằng React.");
    mic().click();
    cy.get("#answer").should("have.value", "Em đã làm website bán sách bằng React.");
  });

  it("UC-07-S3 [F5]: the edited transcript is what is sent, saved as a voice answer with its speaking time", () => {
    openInterview().then((sessionId) => {
      stubEvaluateAnswer(sessionId);
      cy.intercept("POST", `/api/interview/${sessionId}/answers`).as("save");
      mic().click();
      speech().then((s) => s.say("Em phụ trách phần giỏ hàng."));
      cy.wait(1200); // speaking time is measured from the first to the last new words
      speech().then((s) => s.say("Em dùng useState để lưu giỏ hàng."));
      mic().click();
      // Replace the text without emptying the box: emptying it starts a new answer and forgets the speaking time.
      cy.get("#answer").type("{selectall}Em phụ trách phần giỏ hàng và dùng useState để lưu dữ liệu.", { delay: 0 });
      send().click();
      cy.wait("@save").then(({ request, response }) => {
        expect(response?.statusCode).to.be.oneOf([200, 201]);
        expect(request.body.content).to.eq("Em phụ trách phần giỏ hàng và dùng useState để lưu dữ liệu.");
        expect(request.body.inputMode).to.eq("voice");
        expect(request.body.durationSeconds).to.be.within(1.5, 10);
      });
      cy.request(`/api/interview/${sessionId}`).its("body.turns").should((turns: { answer: { content: string; inputMode?: string } | null }[]) => {
        const answer = turns.find((t) => t.answer)?.answer;
        expect(answer?.content).to.eq("Em phụ trách phần giỏ hàng và dùng useState để lưu dữ liệu.");
      });
    });
  });

  it("UC-07-S4 [F5]: speech is added after text already typed, with one space between them", () => {
    openInterview();
    cy.get("#answer").type("Mở đầu:", { delay: 0 });
    mic().click();
    speech().then((s) => s.say("em thích làm giao diện."));
    mic().click();
    cy.get("#answer").should("have.value", "Mở đầu: em thích làm giao diện.");
  });

  it("UC-07-S5 [F5]: when microphone access is refused, the page explains how to allow it and typing still works", () => {
    openInterview();
    cy.get("#answer").type("Câu trả lời gõ tay", { delay: 0 });
    mic().click();
    speech().then((s) => s.fail("not-allowed"));
    cy.contains('[role="alert"]', T.denied).should("be.visible");
    mic().should("contain", T.start);
    cy.get("#answer").should("have.value", "Câu trả lời gõ tay").type(" vẫn gõ được.", { delay: 0 });
    cy.get("#answer").should("have.value", "Câu trả lời gõ tay vẫn gõ được.");
    send().should("not.be.disabled");
  });

  it("UC-07-S6 [F5]: if nothing is said the microphone stops by itself after 7 seconds and the box is left exactly as it was", () => {
    openInterview();
    cy.get("#answer").type("Draft: ", { delay: 0 });
    mic().click();
    mic().should("contain", T.stop);
    // 7 s of silence from the moment the microphone listens (BUG-02); the trailing space stays (BUG-03).
    cy.contains('[role="alert"]', T.noSpeech, { timeout: 12000 }).should("be.visible");
    mic().should("contain", T.start);
    cy.get("#answer").should("have.value", "Draft: ");
    cy.contains('[role="alert"]', T.noSpeech).contains("button", "Đóng").click();
    cy.contains(T.noSpeech).should("not.exist");
  });

  it("UC-07-S7 [F5]: a network error while speaking keeps the words recognised so far", () => {
    openInterview();
    mic().click();
    speech().then((s) => s.say("Phần đầu câu trả lời"));
    speech().then((s) => s.fail("network"));
    cy.contains('[role="alert"]', T.network).should("be.visible");
    cy.get("#answer").should("have.value", "Phần đầu câu trả lời").and("not.have.attr", "readonly");
  });

  it("UC-07-S8 [F5]: a browser without speech recognition hides the microphone and keeps typing", () => {
    openInterview(false);
    cy.contains("button", T.start).should("not.exist");
    cy.contains(T.unsupported).should("be.visible");
    cy.get("#answer").type("Em trả lời bằng cách gõ.", { delay: 0 });
    send().should("not.be.disabled");
  });
});
