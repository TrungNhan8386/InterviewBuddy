// UC-12 Bookmark a question (F9). Owner: Khang. SCRUM-293.
// Data: on the technical report of qa.base, question 1 is bookmarked and question 2 is not.
import { failRoute, qa } from "../support/helpers";

const ADD = "Đánh dấu câu hỏi";
const REMOVE = "Bỏ đánh dấu câu hỏi";

describe("UC-12 Bookmark a question", () => {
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

  it("UC-12-S1 [F9]: the report shows which questions are already bookmarked", () => {
    cy.loginAs("base");
    cy.visit(`/reports/${ids.techSession}`);
    cy.get(`button[aria-label="${REMOVE}"]`).should("have.length", 1).and("have.attr", "aria-pressed", "true");
    cy.get(`button[aria-label="${ADD}"]`).should("have.length", 1).and("have.attr", "aria-pressed", "false");
  });

  it("UC-12-S2 [F9]: bookmarking a question on the report adds it to History > Bookmarked questions", () => {
    cy.loginAs("base");
    cy.visit(`/reports/${ids.techSession}`);
    cy.get(`button[aria-label="${ADD}"]`).click();
    cy.contains("Đã đánh dấu. Xem lại trong History → Bookmarked questions.").should("be.visible");
    cy.get(`button[aria-label="${REMOVE}"]`).should("have.length", 2);
    cy.visit("/history");
    cy.contains('[role="tab"]', "Bookmarked questions").click();
    cy.contains(String(text.techQ1)).should("be.visible");
    cy.contains(String(text.techQ2)).should("be.visible");
  });

  it("UC-12-S3 [F9]: removing a bookmark on the report is kept after reloading", () => {
    cy.loginAs("base");
    cy.visit(`/reports/${ids.techSession}`);
    cy.get(`button[aria-label="${REMOVE}"]`).click();
    cy.contains("Đã bỏ đánh dấu.").should("be.visible");
    cy.reload();
    cy.get(`button[aria-label="${ADD}"]`).should("have.length", 2);
    cy.get(`button[aria-label="${REMOVE}"]`).should("not.exist");
  });

  it("UC-12-S4 [F9]: a bookmark can be removed from the History bookmark list", () => {
    cy.loginAs("base");
    cy.visit("/history");
    cy.contains('[role="tab"]', "Bookmarked questions").click();
    cy.contains(String(text.techQ1)).should("be.visible");
    cy.get('[role="tabpanel"], main').find(`button[aria-pressed="true"]`).first().click();
    cy.contains(String(text.techQ1)).should("not.exist");
    cy.contains("Bạn chưa đánh dấu câu hỏi nào").should("be.visible");
  });

  it("UC-12-S5 [F9]: when saving fails the icon goes back and an error is shown", () => {
    failRoute("PUT", "/api/bookmarks/*", 500, "SERVER_ERROR");
    cy.loginAs("base");
    cy.visit(`/reports/${ids.techSession}`);
    cy.get(`button[aria-label="${ADD}"]`).click();
    cy.contains("Chưa lưu được đánh dấu. Biểu tượng đã trở lại như cũ, hãy bấm lại.").should("be.visible");
    cy.get(`button[aria-label="${ADD}"]`).should("have.length", 1);
    cy.get(`button[aria-label="${REMOVE}"]`).should("have.length", 1);
  });

  it("UC-12-S6 [F9]: an account without bookmarks sees the empty bookmark list", () => {
    cy.loginAs("empty");
    cy.visit("/history");
    cy.contains('[role="tab"]', "Bookmarked questions").click();
    cy.contains("Bạn chưa đánh dấu câu hỏi nào").should("be.visible");
  });

  it("UC-12-S7 [F9]: another user cannot bookmark a question that is not theirs", () => {
    cy.loginAs("empty");
    cy.request({ method: "PUT", url: `/api/bookmarks/${ids.techQ2}`, failOnStatusCode: false })
      .its("status")
      .should("eq", 404);
  });
});
