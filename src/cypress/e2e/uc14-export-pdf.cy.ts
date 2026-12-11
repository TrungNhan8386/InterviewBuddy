// UC-14 Export report as PDF (F11). Owner: Tài. SCRUM-289.
// The PDF is built for real by GET /api/report/{id}/pdf from the saved report (no AI). Its text is read
// with pdf-parse (task pdf:text). Only the server-error case is stubbed.
import { failRoute, qa } from "../support/helpers";
import { pdfText } from "../support/tai-helpers";

describe("UC-14 Export report as PDF", () => {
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
  });

  const openReport = (sessionId: string) => {
    cy.visit(`/reports/${sessionId}`);
    cy.contains("h1", /Báo cáo kết quả phỏng vấn|Interview results report/, { timeout: 30000 }).should("be.visible");
  };

  it("UC-14-S1 [F11]: Export PDF downloads a PDF file named after the date of the interview", () => {
    cy.loginAs("base");
    cy.intercept("GET", `/api/report/${ids.techSession}/pdf`).as("pdf");
    openReport(ids.techSession);
    cy.contains("button", "Xuất PDF").click();
    cy.wait("@pdf", { timeout: 60000 }).then(({ response }) => {
      expect(response?.statusCode).to.eq(200);
      expect(response?.headers["content-type"]).to.include("application/pdf");
      const disposition = String(response?.headers["content-disposition"] ?? "");
      const name = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? "";
      expect(name).to.match(/^interviewbuddy-report-\d{4}-\d{2}-\d{2}\.pdf$/);
      cy.readFile(`${Cypress.config("downloadsFolder")}/${name}`, "binary", { timeout: 30000 }).should((content: string) => {
        expect(content.slice(0, 5)).to.eq("%PDF-");
      });
    });
    cy.contains('[role="alert"]', "PDF").should("not.exist");
  });

  it("UC-14-S2 [F11]: while the PDF is being made the button says so and cannot be clicked again", () => {
    cy.loginAs("base");
    cy.intercept("GET", `/api/report/${ids.techSession}/pdf`, (req) => {
      req.on("response", (res) => {
        res.setDelay(1500);
      });
    }).as("pdf");
    openReport(ids.techSession);
    cy.contains("button", "Xuất PDF").click();
    cy.contains("button", "Đang tạo PDF…").should("be.disabled");
    cy.wait("@pdf", { timeout: 60000 });
    cy.contains("button", "Xuất PDF").should("not.be.disabled");
    cy.get("@pdf.all").should("have.length", 1);
  });

  it("UC-14-S3 [F11]: the PDF holds the scores, summary and questions, but not the candidate's answers", () => {
    cy.loginAs("base");
    cy.request({ url: `/api/report/${ids.techSession}/pdf`, encoding: "base64" }).then((res) => {
      expect(res.status).to.eq(200);
      expect(String(res.headers["cache-control"])).to.include("no-store");
      pdfText(res.body as string).then((pdf) => {
        const flat = pdf.replace(/\s+/g, " ");
        expect(flat).to.include("Frontend Intern");
        expect(flat).to.include("6.2");
        expect(flat).to.include("props");
        expect(flat).not.to.include(String(text.techA1).slice(0, 40));
        expect(flat).not.to.include("qa.base@interviewbuddy.test");
      });
    });
  });

  it("UC-14-S4 [F11]: when the PDF cannot be made the report stays on screen and Export PDF works again", () => {
    cy.loginAs("base");
    const api = failRoute("GET", `/api/report/${ids.techSession}/pdf`, 500, "SERVER_ERROR", "pdfFail");
    openReport(ids.techSession);
    cy.contains("button", "Xuất PDF").click();
    cy.contains('[role="alert"]', "Chưa tạo được PDF. Báo cáo trên màn hình không bị ảnh hưởng, hãy thử lại.").should("be.visible");
    cy.contains("h2", "Điểm theo tiêu chí").should("be.visible");
    cy.then(() => {
      api.on = false;
    });
    cy.intercept("GET", `/api/report/${ids.techSession}/pdf`).as("pdf");
    cy.contains("button", "Xuất PDF").click();
    cy.wait("@pdf", { timeout: 60000 }).its("response.statusCode").should("eq", 200);
    cy.contains("Chưa tạo được PDF.").should("not.exist");
  });

  it("UC-14-S5 [F11]: an English report is exported in English", () => {
    cy.loginAs("base");
    cy.request({ url: `/api/report/${ids.behavSession}/pdf`, encoding: "base64" }).then((res) => {
      expect(res.status).to.eq(200);
      pdfText(res.body as string).then((pdf) => {
        const flat = pdf.replace(/\s+/g, " ");
        expect(flat).to.include("Marketing Intern");
        expect(flat).to.include("Tell me about a time you handled a conflict in a team.");
      });
    });
  });

  it("UC-14-S6 [F11]: an unfinished interview cannot be exported", () => {
    cy.loginAs("base");
    cy.request({ url: `/api/report/${ids.openSession}/pdf`, failOnStatusCode: false }).then((res) => {
      expect(res.status).to.eq(409);
      expect(res.body.error.code).to.eq("SESSION_NOT_COMPLETED");
    });
  });

  it("UC-14-S7 [F11]: only the owner can download the PDF (signed out: 401, another user: 404)", () => {
    cy.request({ url: `/api/report/${ids.techSession}/pdf`, failOnStatusCode: false }).its("status").should("eq", 401);
    cy.resetData(["empty"]);
    cy.loginAs("empty");
    cy.request({ url: `/api/report/${ids.techSession}/pdf`, failOnStatusCode: false }).its("status").should("eq", 404);
  });
});
