// UC-02 Log in (F1). Owner: Tài. SCRUM-289.
// Real Supabase Auth with the seeded qa.base account; only the "e-mail not confirmed" and "service
// down" answers are stubbed, because they cannot be produced with a seeded account.

function signInForm(email: string, password: string) {
  cy.visit("/login");
  cy.get("#email").type(email);
  cy.get("#password").type(password, { log: false });
  cy.get('form button[type="submit"]').click();
}

describe("UC-02 Log in", () => {
  let email: string;
  let password: string;

  before(() => {
    cy.resetData(["base"]);
    cy.task<Record<string, { email: string }>>("seed:accounts").then((accounts) => {
      email = accounts.base.email;
    });
    cy.env<{ SEED_USER_PASSWORD: string }>(["SEED_USER_PASSWORD"], { log: false }).then(({ SEED_USER_PASSWORD }) => {
      password = String(SEED_USER_PASSWORD);
    });
  });

  it("UC-02-S1 [F1]: correct e-mail and password open the Dashboard", () => {
    signInForm(email, password);
    cy.location("pathname", { timeout: 30000 }).should("eq", "/dashboard");
    cy.contains("h1", "Dashboard").should("be.visible");
  });

  it("UC-02-S2 [F1]: a wrong password shows one general message and stays on the log-in page", () => {
    signInForm(email, `${password}-sai`);
    cy.contains('[role="alert"]', "Không thể đăng nhập. Hãy kiểm tra email, mật khẩu và thử lại.").should("be.visible");
    cy.location("pathname").should("eq", "/login");
    // The same message for an unknown e-mail: the page does not reveal which accounts exist.
    cy.get("#email").clear().type("khong.ton.tai@interviewbuddy.test");
    cy.get('form button[type="submit"]').click();
    cy.contains('[role="alert"]', "Không thể đăng nhập. Hãy kiểm tra email, mật khẩu và thử lại.").should("be.visible");
  });

  it("UC-02-S3 [F1]: spaces around the e-mail are ignored", () => {
    signInForm(`  ${email}  `, password);
    cy.location("pathname", { timeout: 30000 }).should("eq", "/dashboard");
  });

  it("UC-02-S4 [F1]: an account whose e-mail is not confirmed yet is told to confirm it first", () => {
    cy.intercept("POST", "**/auth/v1/token*", {
      statusCode: 400,
      body: { code: 400, error_code: "email_not_confirmed", msg: "Email not confirmed" },
    }).as("token");
    signInForm("chua.xac.nhan@interviewbuddy.test", "Matkhau123");
    cy.wait("@token");
    cy.contains('[role="alert"]', "Bạn cần xác nhận email trước khi đăng nhập.").should("be.visible");
    cy.location("pathname").should("eq", "/login");
  });

  it("UC-02-S5 [F1]: when the log-in service cannot be reached the user stays on the page with an error", () => {
    cy.intercept("POST", "**/auth/v1/token*", { forceNetworkError: true }).as("token");
    signInForm(email, password);
    cy.get('[role="alert"]').should("be.visible").invoke("text").should("match", /đăng nhập|kết nối/i);
    cy.location("pathname").should("eq", "/login");
    cy.get('form button[type="submit"]').should("not.be.disabled");
  });

  it("UC-02-S6 [F1]: private pages send a signed-out visitor to the log-in page", () => {
    for (const path of ["/dashboard", "/practice-plan", "/profile", "/reports/00000000-0000-4000-8000-0000000c0101"]) {
      cy.visit(path);
      cy.location("pathname").should("eq", "/login");
    }
  });

  it("UC-02-S7 [F1]: a signed-in user who opens the log-in page goes to the Dashboard", () => {
    cy.loginAs("base");
    cy.visit("/login");
    cy.location("pathname", { timeout: 30000 }).should("eq", "/dashboard");
  });

  it("UC-02-S8 [F1]: log out ends the session, and private pages ask to log in again", () => {
    signInForm(email, password);
    cy.location("pathname", { timeout: 30000 }).should("eq", "/dashboard");
    cy.get("button:visible").contains("Đăng xuất").click();
    cy.location("pathname", { timeout: 30000 }).should("eq", "/login");
    cy.visit("/dashboard");
    cy.location("pathname").should("eq", "/login");
  });
});
