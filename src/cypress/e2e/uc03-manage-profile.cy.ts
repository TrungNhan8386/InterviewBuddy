// UC-03 Manage profile (F1). Owner: Tài. SCRUM-289.
// Real data: qa.base is seeded with field "Information Technology", position "Frontend Intern",
// level "student" and language "vi". The profile is read and saved through Supabase (RLS) for real.
import { noHorizontalOverflow } from "../support/helpers";

function openProfile() {
  cy.visit("/profile");
  cy.contains("h1", "Hồ sơ cá nhân").should("be.visible");
  cy.get("#field-of-study").should("have.value", "Information Technology");
}

describe("UC-03 Manage profile", () => {
  beforeEach(() => {
    cy.resetData(["base"]);
    cy.loginAs("base");
  });

  it("UC-03-S1 [F1]: the profile page shows the saved goals of the signed-in user", () => {
    openProfile();
    cy.get("#profile-target-position").should("have.value", "Frontend Intern");
    cy.get("#experience-level").should("have.value", "student");
    cy.get("#preferred-language").should("have.value", "vi");
  });

  it("UC-03-S2 [F1]: changes are saved, confirmed and still there after reloading the page", () => {
    openProfile();
    cy.get("#field-of-study").clear().type("Kỹ thuật phần mềm");
    cy.get("#profile-target-position").clear().type("Backend Intern");
    cy.get("#experience-level").select("fresher");
    cy.get("#preferred-language").select("en");
    cy.contains("button", "Lưu thay đổi").click();
    cy.contains("Đã lưu hồ sơ của bạn.").should("be.visible");
    cy.reload();
    cy.get("#field-of-study").should("have.value", "Kỹ thuật phần mềm");
    cy.get("#profile-target-position").should("have.value", "Backend Intern");
    cy.get("#experience-level").should("have.value", "fresher");
    cy.get("#preferred-language").should("have.value", "en");
  });

  it("UC-03-S3 [F1]: a field of study or position made only of spaces is not saved", () => {
    cy.intercept("PATCH", "**/rest/v1/profiles*").as("save");
    openProfile();
    cy.get("#field-of-study").clear().type("   ");
    cy.contains("button", "Lưu thay đổi").click();
    cy.contains('[role="alert"]', "Vui lòng nhập ngành học và vị trí mục tiêu.").should("be.visible");
    cy.get("@save.all").should("have.length", 0);
  });

  it("UC-03-S4 [F1]: Cancel puts back the saved values", () => {
    openProfile();
    cy.get("#profile-target-position").clear().type("Data Analyst");
    cy.get("#experience-level").select("career_changer");
    cy.contains("button", "Hủy thay đổi").click();
    cy.get("#profile-target-position").should("have.value", "Frontend Intern");
    cy.get("#experience-level").should("have.value", "student");
  });

  it("UC-03-S5 [F1]: when saving fails the typed values stay on the form with an error", () => {
    cy.intercept("PATCH", "**/rest/v1/profiles*", { statusCode: 500, body: { message: "Stubbed failure" } }).as("save");
    openProfile();
    cy.get("#profile-target-position").clear().type("QA Intern");
    cy.contains("button", "Lưu thay đổi").click();
    cy.wait("@save");
    cy.contains('[role="alert"]', "Chưa lưu được hồ sơ. Thông tin đang nhập vẫn được giữ, vui lòng thử lại.").should("be.visible");
    cy.get("#profile-target-position").should("have.value", "QA Intern");
  });

  it("UC-03-S6 [F1]: text fields stop at 120 characters", () => {
    openProfile();
    cy.get("#profile-target-position").should("have.attr", "maxlength", "120");
    cy.get("#profile-target-position").clear().type("A".repeat(130), { delay: 0 });
    cy.get("#profile-target-position").invoke("val").its("length").should("eq", 120);
  });

  it("UC-03-S7 [F1]: the saved position and language are used to fill in a new interview", () => {
    openProfile();
    cy.get("#profile-target-position").clear().type("Mobile Intern");
    cy.get("#preferred-language").select("en");
    cy.contains("button", "Lưu thay đổi").click();
    cy.contains("Đã lưu hồ sơ của bạn.").should("be.visible");
    cy.visit("/interview/new");
    cy.get("#target-position").should("have.value", "Mobile Intern");
    cy.get('input[name="language"][value="en"]').should("be.checked");
  });

  it("UC-03-S8 [F1]: the profile page fits a 360 px phone screen", () => {
    cy.viewport(360, 740);
    openProfile();
    noHorizontalOverflow();
  });
});
