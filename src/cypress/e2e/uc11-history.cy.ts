// UC-11 View history and progress (F9). Owner: Khang. SCRUM-293.
// Data: qa.base has 4 sessions (2 completed with scores 7.0 and 6.2, 2 in progress); qa.empty has none.
import { qa, noHorizontalOverflow } from "../support/helpers";

describe("UC-11 View history and progress", () => {
  beforeEach(() => {
    cy.resetData(["base", "empty"]);
  });

  it("UC-11-S1 [F9]: lists every session newest first with type, status and score", () => {
    cy.loginAs("base");
    cy.visit("/history");
    cy.contains("4 buổi").should("be.visible");
    cy.get("table tbody tr").should("have.length", 4);
    cy.get("table tbody tr").eq(2).should("contain", "Frontend Intern").and("contain", "Kỹ thuật").and("contain", "6.2");
    cy.get("table tbody tr").eq(3).should("contain", "Marketing Intern").and("contain", "Hành vi").and("contain", "7");
    cy.get("table tbody tr").eq(0).should("contain", "Chưa xong").and("contain", "Tiếp tục");
  });

  it("UC-11-S2 [F9]: filters the sessions by interview type", () => {
    cy.loginAs("base");
    cy.visit("/history");
    cy.contains("label, fieldset, div", "Loại phỏng vấn").find("select").first().select("Hành vi");
    cy.get("table tbody tr").should("have.length", 1).and("contain", "Marketing Intern");
    cy.contains("1 / 4 buổi").should("be.visible");
    cy.contains("label, fieldset, div", "Loại phỏng vấn").find("select").first().select("HR");
    cy.get("table tbody tr").should("have.length", 1).and("contain", "HR");
  });

  it("UC-11-S3 [F9]: the 7-day filter hides older sessions and Clear filters shows all again", () => {
    cy.loginAs("base");
    cy.visit("/history");
    cy.contains("label, fieldset, div", "Thời gian").find("select").first().select("7 ngày qua");
    cy.get("table tbody tr").should("have.length", 3).and("not.contain", "Marketing Intern");
    cy.contains("label, fieldset, div", "Loại phỏng vấn").find("select").first().select("Hành vi");
    cy.contains("Không có buổi nào khớp bộ lọc.").should("be.visible");
    cy.contains("button", "Xóa bộ lọc").click();
    cy.get("table tbody tr").should("have.length", 4);
  });

  it("UC-11-S4 [F9]: the progress overview shows average, best and latest score", () => {
    cy.loginAs("base");
    cy.visit("/history");
    cy.contains("Trung bình").parent().should("contain", "6.6");
    cy.contains("Cao nhất").parent().should("contain", "7");
    cy.contains("Gần nhất").parent().should("contain", "6.2");
    cy.contains("-0.8 so với buổi đầu").should("be.visible");
  });

  it("UC-11-S5 [F9]: View report opens the report and Continue reopens an unfinished interview", () => {
    qa().then(({ ids }) => {
      cy.loginAs("base");
      cy.visit("/history");
      cy.get("table tbody tr").eq(2).contains("Xem báo cáo").click();
      cy.location("pathname").should("eq", `/reports/${ids.base.techSession}`);
      cy.contains("Báo cáo kết quả phỏng vấn").should("be.visible");
      cy.visit("/history");
      cy.get("table tbody tr").contains("tr", "HR").contains("Tiếp tục").click();
      cy.location("pathname").should("eq", `/interview/${ids.base.openSession}`);
    });
  });

  it("UC-11-S6 [F9]: a new account sees the empty state with Start New Interview", () => {
    cy.loginAs("empty");
    cy.visit("/history");
    cy.contains("Bạn chưa có buổi phỏng vấn nào").should("be.visible");
    cy.contains("a, button", "Start New Interview").should("be.visible");
  });

  it("UC-11-S7 [F9]: a server error shows a message and Try again loads the list", () => {
    // Fails until the test switches it off (the dev server may load the list twice).
    let failing = true;
    cy.intercept("GET", "/api/history*", (req) => {
      if (failing) req.reply({ statusCode: 500, body: { error: { code: "SERVER_ERROR", message: "Stub" } } });
    }).as("history");
    cy.loginAs("base");
    cy.visit("/history");
    cy.contains("Không tải được lịch sử").should("be.visible");
    cy.then(() => { failing = false; });
    cy.contains("button", "Thử lại").click();
    cy.get("table tbody tr").should("have.length", 4);
  });

  it("UC-11-S8 [F9]: the history page fits a 360 px screen", () => {
    cy.viewport(360, 740);
    cy.loginAs("base");
    cy.visit("/history");
    cy.contains("Frontend Intern").should("exist");
    noHorizontalOverflow();
  });
});
