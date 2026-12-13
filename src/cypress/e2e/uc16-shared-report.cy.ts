// UC-16 View shared report (F11). Owner: Khang. SCRUM-293.
// The candidate (qa.base) creates a link through the real share API (UC-15); the mentor opens it
// without an account.
import { failRoute, noHorizontalOverflow, qa, shareReport } from "../support/helpers";

describe("UC-16 View shared report", () => {
  let ids: Record<string, string>;
  let text: Record<string, string | string[]>;

  before(() => {
    qa().then((data) => {
      ids = data.ids.base;
      text = data.text;
    });
  });

  // Creates a link as the owner, then signs out so the page is opened like a mentor would.
  function sharedUrl() {
    cy.loginAs("base");
    return shareReport(ids.techSession).then(({ url }) => {
      Cypress.session.clearAllSavedSessions();
      cy.clearAllCookies();
      cy.clearAllLocalStorage();
      return cy.wrap(url);
    });
  }

  beforeEach(() => {
    cy.resetData(["base"]);
  });

  it("UC-16-S1 [F11]: a mentor opens the link without an account and sees the read-only report", () => {
    sharedUrl().then((url) => {
      cy.visit(url);
      cy.location("pathname").should("eq", url);
      cy.contains("Báo cáo được chia sẻ · Chỉ xem").should("be.visible");
      cy.contains("6.2").should("be.visible");
      cy.contains(String(text.techQ1)).should("be.visible");
    });
  });

  it("UC-16-S2 [F11]: the shared copy hides the candidate's answers and every edit control", () => {
    sharedUrl().then((url) => {
      cy.visit(url);
      cy.contains("Báo cáo được chia sẻ · Chỉ xem").should("be.visible");
      cy.contains(String(text.techA1).slice(0, 40)).should("not.exist");
      cy.contains("button", "Chia sẻ báo cáo").should("not.exist");
      cy.contains("button", "Luyện câu này").should("not.exist");
      cy.get('button[aria-label="Đánh dấu câu hỏi"], button[aria-label="Bỏ đánh dấu câu hỏi"]').should("not.exist");
      cy.get("textarea, input:not([type=hidden])").should("not.exist");
    });
  });

  it("UC-16-S3 [F11]: after the candidate stops sharing, the old link says it is no longer available", () => {
    cy.loginAs("base");
    shareReport(ids.techSession).then(({ url }) => {
      cy.request("DELETE", `/api/report/${ids.techSession}/share`).its("body.shared").should("eq", false);
      cy.clearAllCookies();
      cy.visit(url);
      cy.contains("Đường link này không còn dùng được").should("be.visible");
      cy.contains("Link đã bị ứng viên thu hồi hoặc không đúng.").should("be.visible");
    });
  });

  it("UC-16-S4 [F11]: a wrong or malformed token shows the same unavailable message", () => {
    cy.visit("/share/not-a-real-token");
    cy.contains("Đường link này không còn dùng được").should("be.visible");
    cy.visit(`/share/${"A".repeat(43)}`);
    cy.contains("Đường link này không còn dùng được").should("be.visible");
    cy.location("pathname").should("not.eq", "/login");
  });

  it("UC-16-S5 [F11]: when the service fails the page offers Try again, which then opens the report", () => {
    sharedUrl().then((url) => {
      const api = failRoute("GET", "/api/share/*", 503, "SERVER_ERROR");
      cy.visit(url);
      cy.contains("Chưa mở được báo cáo").should("be.visible");
      cy.then(() => {
        api.on = false;
      });
      cy.contains("button", "Thử lại").click();
      cy.contains("Báo cáo được chia sẻ · Chỉ xem").should("be.visible");
    });
  });

  it("UC-16-S6 [F11]: sharing again after stopping gives a new link and only the new one works", () => {
    cy.loginAs("base");
    shareReport(ids.techSession).then((first) => {
      cy.request("DELETE", `/api/report/${ids.techSession}/share`);
      shareReport(ids.techSession).then((second) => {
        expect(second.token).to.match(/^[A-Za-z0-9_-]{43}$/).and.not.eq(first.token);
        cy.clearAllCookies();
        cy.visit(first.url);
        cy.contains("Đường link này không còn dùng được").should("be.visible");
        cy.visit(second.url);
        cy.contains("Báo cáo được chia sẻ · Chỉ xem").should("be.visible");
      });
    });
  });

  it("UC-16-S7 [F11]: the shared report fits a 360 px phone screen", () => {
    sharedUrl().then((url) => {
      cy.viewport(360, 740);
      cy.visit(url);
      cy.contains("Báo cáo được chia sẻ · Chỉ xem").should("be.visible");
      noHorizontalOverflow();
    });
  });
});
