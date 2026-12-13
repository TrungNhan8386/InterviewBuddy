// UC-17 Delete personal data (F1). Owner of the tests: Khang (SCRUM-293); feature: Nhân (SCRUM-279).
// Uses ONLY the qa.uc17 account, because these tests wipe its data.
import { failRoute, qa, shareReport } from "../support/helpers";

const DIALOG = '[data-testid="delete-dialog"]';

describe("UC-17 Delete personal data", () => {
  let ids: Record<string, string>;

  before(() => {
    qa().then((data) => {
      ids = data.ids.uc17;
    });
  });

  beforeEach(() => {
    cy.resetData(["uc17"]);
    cy.loginAs("uc17");
  });

  function openDialog() {
    cy.visit("/settings");
    cy.contains("button", "Xóa dữ liệu của tôi").click();
    cy.get(DIALOG).should("be.visible");
  }

  it("UC-17-S1 [F1]: the dialog lists what will be deleted and warns that share links stop working", () => {
    openDialog();
    cy.get(DIALOG).within(() => {
      cy.contains("Xóa dữ liệu của bạn?").should("be.visible");
      cy.contains("Nội dung CV, mô tả công việc (JD) và kết quả phân tích CV–JD").should("be.visible");
      cy.contains("Các phiên phỏng vấn, câu trả lời và phản hồi").should("be.visible");
      cy.contains("Báo cáo, câu hỏi luyện tập, câu hỏi đã đánh dấu và kế hoạch luyện tập").should("be.visible");
      cy.contains("Mọi link chia sẻ báo cáo sẽ ngừng hoạt động.").should("be.visible");
    });
  });

  it("UC-17-S2 [F1]: Delete stays disabled until exactly DELETE is typed", () => {
    openDialog();
    cy.get('[data-testid="delete-confirm"]').should("be.disabled");
    for (const wrong of ["delete", "DELET", "DELETE ", " DELETE"]) {
      cy.get('[data-testid="delete-confirm-input"]').clear().type(wrong);
      cy.get('[data-testid="delete-confirm"]').should("be.disabled");
    }
    cy.get('[data-testid="delete-confirm-input"]').clear().type("DELETE");
    cy.get('[data-testid="delete-confirm"]').should("be.enabled");
  });

  it("UC-17-S3 [F1]: Cancel closes the dialog and keeps every session", () => {
    openDialog();
    cy.get('[data-testid="delete-confirm-input"]').type("DELETE");
    cy.get('[data-testid="delete-cancel"]').click();
    cy.get(DIALOG).should("not.be.visible");
    cy.visit("/history");
    cy.contains("1 buổi").should("be.visible");
  });

  it("UC-17-S4 [F1]: confirming deletes sessions and analyses but keeps the account signed in", () => {
    openDialog();
    cy.get('[data-testid="delete-confirm-input"]').type("DELETE");
    cy.get('[data-testid="delete-confirm"]').click();
    cy.get('[data-testid="settings-status"]')
      .should("contain", "Đã xóa dữ liệu của bạn: 1 phiên phỏng vấn và 1 phân tích CV/JD.")
      .and("contain", "Tài khoản và hồ sơ được giữ lại.");
    cy.visit("/history");
    cy.contains("Bạn chưa có buổi phỏng vấn nào").should("be.visible");
    cy.contains('[role="tab"]', "Bookmarked questions").click();
    cy.contains("Bạn chưa đánh dấu câu hỏi nào").should("be.visible");
    cy.request({ url: `/api/interview/${ids.session}`, failOnStatusCode: false }).its("status").should("eq", 404);
  });

  it("UC-17-S5 [F1]: after deletion the old share link no longer opens", () => {
    shareReport(ids.session).then(({ url }) => {
      openDialog();
      cy.get('[data-testid="delete-confirm-input"]').type("DELETE");
      cy.get('[data-testid="delete-confirm"]').click();
      cy.get('[data-testid="settings-status"]').should("contain", "Mọi link chia sẻ đã ngừng hoạt động.");
      cy.clearAllCookies();
      cy.visit(url);
      cy.contains("Đường link này không còn dùng được").should("be.visible");
    });
  });

  it("UC-17-S6 [F1]: when the server fails the dialog stays open, says nothing was deleted and offers Try again", () => {
    const api = failRoute("DELETE", "/api/settings/data", 500, "SERVER_ERROR");
    openDialog();
    cy.get('[data-testid="delete-confirm-input"]').type("DELETE");
    cy.get('[data-testid="delete-confirm"]').click();
    cy.get(DIALOG).should("be.visible").and("contain", "Chưa xóa được toàn bộ dữ liệu của bạn. Đừng xem như đã xóa xong: hãy thử lại.");
    cy.get('[data-testid="delete-retry"]').should("be.enabled");
    cy.then(() => {
      api.on = false;
    });
    cy.get('[data-testid="delete-retry"]').click();
    cy.get('[data-testid="settings-status"]').should("contain", "Đã xóa dữ liệu của bạn");
  });

  it("UC-17-S7 [F1]: the preferred language and the account are kept after deletion", () => {
    openDialog();
    cy.get('[data-testid="delete-confirm-input"]').type("DELETE");
    cy.get('[data-testid="delete-confirm"]').click();
    cy.get('[data-testid="settings-status"]').should("contain", "Đã xóa dữ liệu của bạn");
    cy.request("/api/settings").its("body.preferredLanguage").should("eq", "vi");
    cy.reload();
    cy.location("pathname").should("eq", "/settings");
  });
});
