// UC-04 Analyze CV–JD fit (F2). Owner: Khang. SCRUM-293.
// PDF reading (/api/extract-cv) and saving the result run for real; only the AI analysis
// (/api/analyze-fit) is stubbed with cypress/fixtures/ai/analyze-fit.*.json unless AI_MOCK=1.
// BVA: the JD and the CV text need 30–3,000 characters (JD) and at least 30 characters (CV).
import { stubAiError, stubAnalyzeFit } from "../support/ai-stubs";
import { failRoute, fillReact, noHorizontalOverflow, text } from "../support/helpers";

const JD = "Frontend Intern. Required: JavaScript, React, Git. Preferred: unit testing, Docker.";
const CV = "Third-year IT student. Built two web projects with React and JavaScript. Uses Git in team projects.";
const SUBMIT = "Phân tích mức độ phù hợp";

describe("UC-04 Analyze CV–JD fit", () => {
  beforeEach(() => {
    cy.resetData(["base", "empty"]);
    cy.loginAs("empty");
    cy.visit("/analysis");
    cy.get("#jd").should("be.visible");
  });

  it("UC-04-S1 [F2]: the form explains what is missing and Analyze stays disabled", () => {
    cy.contains("button", SUBMIT).should("be.disabled");
    cy.contains("Cần nhập JD và tải CV (hoặc dán nội dung CV) để phân tích.").should("be.visible");
    fillReact("#jd", JD);
    cy.contains("button", SUBMIT).should("be.disabled");
  });

  it("UC-04-S2 [F2]: JD length limits: 29 too short, 30 and 3,000 accepted, 3,001 too long", () => {
    fillReact("#cv-text", CV);
    fillReact("#jd", text(29));
    cy.contains("JD quá ngắn, cần ít nhất 30 ký tự (hiện có 29).").should("be.visible");
    cy.contains("button", SUBMIT).should("be.disabled");
    fillReact("#jd", text(30));
    cy.contains("button", SUBMIT).should("be.enabled");
    fillReact("#jd", text(3000));
    cy.contains("button", SUBMIT).should("be.enabled");
    fillReact("#jd", text(3001));
    cy.contains("JD dài 3001 ký tự, vượt giới hạn 3000.").should("be.visible");
    cy.contains("button", SUBMIT).should("be.disabled");
  });

  it("UC-04-S3 [F2]: a text PDF is read, analysed, and the result is saved to the account", () => {
    stubAnalyzeFit("vi");
    fillReact("#jd", JD);
    cy.get('input[type="file"]').selectFile("cypress/fixtures/cv/cv-text.pdf", { force: true });
    cy.contains(/1 trang · \d+ ký tự/).should("be.visible");
    cy.contains("button", SUBMIT).click();
    cy.wait("@analyzeFit").its("request.body").should("include", { language: "vi" });
    cy.get('[role="img"][aria-label^="Điểm phù hợp"]').should("be.visible");
    cy.contains("Đã lưu vào tài khoản.").should("be.visible");
    cy.reload();
    cy.contains("Bản phân tích gần nhất").should("be.visible");
  });

  it("UC-04-S4 [F2]: a scanned PDF shows a warning and the pasted CV text is used instead", () => {
    stubAnalyzeFit("vi");
    fillReact("#jd", JD);
    cy.get('input[type="file"]').selectFile("cypress/fixtures/cv/cv-scanned.pdf", { force: true });
    cy.contains("PDF này gần như không có chữ (có thể là ảnh scan). Hãy dán nội dung CV vào ô bên dưới.").should("be.visible");
    cy.get("#cv-text").should("be.enabled");
    fillReact("#cv-text", CV);
    cy.contains("button", SUBMIT).click();
    cy.wait("@analyzeFit").its("request.body.cv").should("eq", CV);
  });

  it("UC-04-S5 [F2]: a broken PDF and a non-PDF file are rejected with a clear message", () => {
    cy.get('input[type="file"]').selectFile("cypress/fixtures/cv/cv-broken.pdf", { force: true });
    cy.contains("Không đọc được file PDF (file hỏng hoặc có mật khẩu).").should("be.visible");
    cy.get('input[type="file"]').selectFile("cypress/fixtures/cv/not-a-pdf.txt", { force: true });
    cy.contains("Chỉ hỗ trợ file PDF.").should("be.visible");
  });

  it("UC-04-S6 [F2]: when the AI fails the error is shown and Try again gets the result", () => {
    stubAnalyzeFit("vi");
    const api = failRoute("POST", "/api/analyze-fit", 500, "SERVER_ERROR");
    fillReact("#jd", JD);
    fillReact("#cv-text", CV);
    cy.contains("button", SUBMIT).click();
    cy.contains('[role="alert"]', "Có lỗi ở máy chủ. Vui lòng thử lại sau.").should("be.visible");
    cy.then(() => {
      api.on = false;
    });
    cy.contains('[role="alert"] button', "Thử lại").click();
    cy.get('[role="img"][aria-label^="Điểm phù hợp"]').should("be.visible");
  });

  it("UC-04-S7 [F2]: the daily AI limit is explained and nothing is saved", () => {
    stubAiError("POST", "/api/analyze-fit", 429, "AI_DAILY_LIMIT", "analyzeFit");
    fillReact("#jd", JD);
    fillReact("#cv-text", CV);
    cy.contains("button", SUBMIT).click();
    cy.wait("@analyzeFit");
    cy.contains('[role="alert"]', /hết lượt AI hôm nay|AI/).should("be.visible");
    cy.contains("Đã lưu vào tài khoản.").should("not.exist");
  });

  it("UC-04-S8 [F2]: choosing English shows the result in English", () => {
    stubAnalyzeFit("en");
    fillReact("#jd", JD);
    fillReact("#cv-text", CV);
    cy.contains("label", "English").click();
    cy.contains("button", SUBMIT).click();
    cy.wait("@analyzeFit").its("request.body.language").should("eq", "en");
    cy.contains("Analysis results").should("be.visible");
    cy.get('[role="img"][aria-label^="Fit score"]').should("exist");
  });

  it("UC-04-S9 [F2]: an older saved analysis (no coaching section) opens again without a crash or a new AI call", () => {
    cy.intercept("POST", "/api/analyze-fit").as("analyzeFit");
    cy.loginAs("base");
    cy.visit("/analysis");
    cy.contains("Bản phân tích gần nhất: 74/100").should("be.visible");
    cy.contains("button", "Xem lại").click();
    cy.get('[role="img"][aria-label="Điểm phù hợp 74%"]').should("be.visible");
    cy.get("@analyzeFit.all").should("have.length", 0);
  });

  it("UC-04-S10 [F2]: the analysis page fits a 360 px phone screen", () => {
    cy.viewport(360, 740);
    cy.get("#jd").should("be.visible");
    noHorizontalOverflow();
  });
});
