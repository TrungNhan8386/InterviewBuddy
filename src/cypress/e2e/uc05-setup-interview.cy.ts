// UC-05 Set up mock interview (F3). Owner: Tài. SCRUM-289.
// The session is created for real (POST /api/interview, Supabase). The chat page that opens next asks
// the AI for the first question; that call is answered with an error stub so no test calls Gemini.
import { stubAiError } from "../support/ai-stubs";
import { noHorizontalOverflow } from "../support/helpers";
import { dmy, fakeSpeech, vnDate } from "../support/tai-helpers";

function openSetup(options: Partial<Cypress.VisitOptions> = {}) {
  cy.visit("/interview/new", options);
  cy.get("#target-position").should("have.value", "Frontend Intern"); // filled in from the profile
}

const choose = (name: string, value: string) => cy.get(`input[name="${name}"][value="${value}"]`).check({ force: true });

describe("UC-05 Set up mock interview", () => {
  beforeEach(() => {
    cy.resetData(["base"]);
    cy.loginAs("base");
    stubAiError("POST", "/api/interview/next*", 503, "AI_UNAVAILABLE", "next");
  });

  it("UC-05-S1 [F3]: the form starts from the profile and the preview follows every choice", () => {
    openSetup();
    cy.get('input[name="language"][value="vi"]').should("be.checked");
    choose("round-type", "behavioral");
    choose("difficulty", "hard");
    choose("language", "en");
    choose("duration", "45");
    cy.get("#interview-date").type(vnDate(5));
    cy.get('[aria-labelledby="session-preview-title"]').within(() => {
      cy.contains("Frontend Intern").should("be.visible");
      cy.contains("Behavioral").should("be.visible");
      cy.contains("Khó").should("be.visible");
      cy.contains("English").should("be.visible");
      cy.contains("45 phút").should("be.visible");
      cy.contains(dmy(vnDate(5))).should("be.visible");
    });
  });

  it("UC-05-S2 [F3]: an empty position and a missing date are explained and nothing is created", () => {
    cy.intercept("POST", "/api/interview").as("create");
    openSetup();
    cy.get("#target-position").clear();
    cy.contains("button", "Bắt đầu phỏng vấn").click();
    cy.contains("Vui lòng nhập vị trí mục tiêu.").should("be.visible");
    cy.contains("Chọn ngày hợp lệ, từ hôm nay trở đi (giờ Việt Nam).").should("be.visible");
    cy.contains("Vui lòng kiểm tra thông tin đã nhập.").should("be.visible");
    cy.get("@create.all").should("have.length", 0);
  });

  it("UC-05-S3 [F3]: a date in the past is refused, today is accepted", () => {
    cy.intercept("POST", "/api/interview").as("create");
    openSetup();
    cy.get("#interview-date").type(vnDate(-1));
    cy.contains("button", "Bắt đầu phỏng vấn").click();
    cy.contains("Chọn ngày hợp lệ, từ hôm nay trở đi (giờ Việt Nam).").should("be.visible");
    cy.get("@create.all").should("have.length", 0);
    cy.get("#interview-date").clear().type(vnDate(0));
    cy.contains("button", "Bắt đầu phỏng vấn").click();
    cy.wait("@create").its("response.statusCode").should("eq", 201);
  });

  it("UC-05-S4 [F3]: a valid setup saves the session with the chosen settings and opens the interview", () => {
    cy.intercept("POST", "/api/interview").as("create");
    openSetup();
    cy.get("#target-position").clear().type("Software Engineer Intern");
    choose("round-type", "behavioral");
    choose("difficulty", "easy");
    choose("language", "en");
    choose("duration", "15");
    choose("answer-mode", "text");
    cy.get("#interview-date").type(vnDate(7));
    cy.contains("button", "Bắt đầu phỏng vấn").click();
    cy.wait("@create").then(({ response }) => {
      expect(response?.statusCode).to.eq(201);
      const id = response?.body.sessionId as string;
      cy.location("pathname", { timeout: 30000 }).should("eq", `/interview/${id}`);
      cy.request(`/api/interview/${id}`).its("body.settings").should((settings) => {
        expect(settings).to.include({
          type: "behavioral",
          difficulty: "easy",
          language: "en",
          targetPosition: "Software Engineer Intern",
          interviewDate: vnDate(7),
          durationMinutes: 15,
          inputMode: "text",
        });
      });
    });
  });

  it("UC-05-S5 [F3]: clicking Start twice creates only one session", () => {
    cy.intercept("POST", "/api/interview", (req) => {
      req.on("response", (res) => {
        res.setDelay(1000);
      });
    }).as("create");
    openSetup();
    cy.get("#interview-date").type(vnDate(3));
    cy.contains("button", "Bắt đầu phỏng vấn").click();
    cy.get('#interview-setup-form button[type="submit"]').should("be.disabled").and("contain", "Đang tạo phiên…");
    cy.get('button[form="interview-setup-form"]').click({ force: true });
    cy.wait("@create");
    cy.location("pathname", { timeout: 30000 }).should("match", /^\/interview\/[0-9a-f-]{36}$/);
    cy.get("@create.all").should("have.length", 1);
  });

  it("UC-05-S6 [F3]: when the server cannot create the session the form stays filled in with a message", () => {
    cy.intercept("POST", "/api/interview", {
      statusCode: 500,
      body: { error: { code: "SERVER_ERROR", message: "Không tạo được phiên. Hãy thử lại." } },
    }).as("create");
    openSetup();
    cy.get("#interview-date").type(vnDate(2));
    cy.contains("button", "Bắt đầu phỏng vấn").click();
    cy.wait("@create");
    cy.contains("Không tạo được phiên. Hãy thử lại.").should("be.visible");
    cy.location("pathname").should("eq", "/interview/new");
    cy.get("#target-position").should("have.value", "Frontend Intern");
    cy.contains("button", "Bắt đầu phỏng vấn").should("not.be.disabled");
  });

  it("UC-05-S7 [F3]: choosing voice explains how it works and saves the voice answer mode", () => {
    cy.intercept("POST", "/api/interview").as("create");
    openSetup({ onBeforeLoad: fakeSpeech(true) });
    choose("answer-mode", "voice");
    cy.contains("Trong buổi phỏng vấn, bấm “Trả lời bằng giọng nói” để nói").should("be.visible");
    cy.contains("Ứng dụng không ghi lại âm thanh.").should("be.visible");
    cy.get("#interview-date").type(vnDate(4));
    cy.contains("button", "Bắt đầu phỏng vấn").click();
    cy.wait("@create").its("request.body.inputMode").should("eq", "voice");
  });

  it("UC-05-S8 [F3]: a browser without speech recognition can only choose typing", () => {
    cy.intercept("POST", "/api/interview").as("create");
    openSetup({ onBeforeLoad: fakeSpeech(false) });
    cy.get('input[name="answer-mode"][value="voice"]').should("be.disabled");
    cy.get('input[name="answer-mode"][value="text"]').should("be.checked");
    cy.contains("Trình duyệt này không hỗ trợ nhận giọng nói, nên chỉ trả lời bằng cách gõ được.").should("be.visible");
    cy.get("#interview-date").type(vnDate(4));
    cy.contains("button", "Bắt đầu phỏng vấn").click();
    cy.wait("@create").its("request.body.inputMode").should("eq", "text");
  });

  it("UC-05-S9 [F3]: the setup page fits a 360 px phone screen", () => {
    cy.viewport(360, 740);
    openSetup();
    noHorizontalOverflow();
  });
});
