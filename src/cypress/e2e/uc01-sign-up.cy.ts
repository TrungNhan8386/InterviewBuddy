// UC-01 Sign up (F1). Owner: Tài. SCRUM-289.
// Sign-up goes from the browser straight to Supabase Auth. The Supabase sign-up call is stubbed so the
// tests never create real accounts or send e-mails (Supabase limits sign-up e-mails per hour); the
// page logic (checks, messages, switching modes) runs for real.
import { noHorizontalOverflow } from "../support/helpers";

const NEUTRAL =
  "Nếu địa chỉ này đủ điều kiện đăng ký, bạn sẽ nhận được email xác nhận. Hãy kiểm tra hộp thư và mục spam. Nếu đã có tài khoản, hãy chuyển sang đăng nhập.";

/** A Supabase sign-up answer that needs e-mail confirmation (no session). */
function signupUser(email: string, identities: unknown[] = [{ id: "1", provider: "email" }]) {
  const now = new Date().toISOString();
  return {
    id: "00000000-0000-4000-8000-00000000e999",
    aud: "authenticated",
    role: "",
    email,
    phone: "",
    confirmation_sent_at: now,
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: {},
    identities,
    created_at: now,
    updated_at: now,
  };
}

function openSignup() {
  cy.visit("/login");
  // next dev sends the HTML before React attaches its handlers: wait for them, or the click is lost.
  cy.contains("button", /^Đăng ký$/)
    .should(($button) => {
      expect(Object.keys($button[0]).some((key) => key.startsWith("__reactProps$"))).to.eq(true);
    })
    .click();
  cy.contains("h1", "Tạo tài khoản").should("be.visible");
}

describe("UC-01 Sign up", () => {
  it("UC-01-S1 [F1]: passwords that do not match are rejected before anything is sent", () => {
    cy.intercept("POST", "**/auth/v1/signup*").as("signup");
    openSignup();
    cy.get("#email").type("new.candidate@interviewbuddy.test");
    cy.get("#password").type("Matkhau123");
    cy.get("#confirm-password").type("Matkhau124");
    cy.get('form button[type="submit"]').click();
    cy.contains('[role="alert"]', "Mật khẩu nhập lại không khớp.").should("be.visible");
    cy.get("@signup.all").should("have.length", 0);
    cy.location("pathname").should("eq", "/login");
  });

  it("UC-01-S2 [F1]: the password field asks for at least 8 characters and a weak password from the service is explained", () => {
    cy.intercept("POST", "**/auth/v1/signup*", {
      statusCode: 422,
      body: { code: 422, error_code: "weak_password", msg: "Password should be at least 8 characters." },
    }).as("signup");
    openSignup();
    cy.get("#password").should("have.attr", "minlength", "8").and("have.attr", "placeholder", "Ít nhất 8 ký tự");
    cy.get("#email").type("new.candidate@interviewbuddy.test");
    cy.get("#password").type("12345678");
    cy.get("#confirm-password").type("12345678");
    cy.get('form button[type="submit"]').click();
    cy.wait("@signup");
    cy.contains('[role="alert"]', "Password should be at least 8 characters.").should("be.visible");
    cy.location("pathname").should("eq", "/login");
  });

  it("UC-01-S3 [F1]: a valid sign-up sends the trimmed e-mail, shows the confirmation message and clears the passwords", () => {
    cy.intercept("POST", "**/auth/v1/signup*", (req) => {
      req.reply({ statusCode: 200, body: signupUser(String(req.body.email)) });
    }).as("signup");
    openSignup();
    cy.get("#email").type("  new.candidate@interviewbuddy.test  ");
    cy.get("#password").type("Matkhau123");
    cy.get("#confirm-password").type("Matkhau123");
    cy.get('form button[type="submit"]').click();
    cy.wait("@signup").then(({ request }) => {
      expect(request.body.email).to.eq("new.candidate@interviewbuddy.test");
      expect(request.body.password).to.eq("Matkhau123");
      // The confirmation link comes back to the app (UC-01 step 4).
      expect(decodeURIComponent(request.url)).to.include("/auth/callback");
    });
    cy.contains('[role="status"]', NEUTRAL).should("be.visible");
    cy.get("#password").should("have.value", "");
    cy.get("#confirm-password").should("have.value", "");
    cy.location("pathname").should("eq", "/login");
  });

  it("UC-01-S4 [F1]: an e-mail that already has an account gets the same message, so accounts cannot be guessed", () => {
    // Supabase answers an existing, confirmed address with a user without identities.
    cy.intercept("POST", "**/auth/v1/signup*", (req) => {
      req.reply({ statusCode: 200, body: signupUser(String(req.body.email), []) });
    }).as("signup");
    openSignup();
    cy.get("#email").type("qa.base@interviewbuddy.test");
    cy.get("#password").type("Matkhau123");
    cy.get("#confirm-password").type("Matkhau123");
    cy.get('form button[type="submit"]').click();
    cy.wait("@signup");
    cy.contains('[role="status"]', NEUTRAL).should("be.visible");
    cy.get('[role="alert"]').should("not.exist");
  });

  it("UC-01-S5 [F1]: switching between sign-up and log-in clears the passwords and the messages", () => {
    openSignup();
    cy.get("#email").type("new.candidate@interviewbuddy.test");
    cy.get("#password").type("Matkhau123");
    cy.get("#confirm-password").type("Khac12345");
    cy.get('form button[type="submit"]').click();
    cy.contains("Mật khẩu nhập lại không khớp.").should("be.visible");
    cy.contains("button", /^Đăng nhập$/).click();
    cy.contains("h1", "Chào mừng trở lại").should("be.visible");
    cy.get("#confirm-password").should("not.exist");
    cy.get("#password").should("have.value", "");
    cy.contains("Mật khẩu nhập lại không khớp.").should("not.exist");
    cy.get("#email").should("have.value", "new.candidate@interviewbuddy.test");
  });

  it("UC-01-S6 [F1]: an expired or used confirmation link brings the user back to the form with an explanation", () => {
    cy.visit("/login?error=auth_callback");
    cy.contains('[role="alert"]', "Không thể hoàn tất xác thực.").should("be.visible");
    cy.contains("Nếu vừa đăng ký, hãy kiểm tra email xác nhận.").should("be.visible");
    cy.contains("button", /^Đăng ký$/)
      .should(($button) => {
        expect(Object.keys($button[0]).some((key) => key.startsWith("__reactProps$"))).to.eq(true);
      })
      .click();
    cy.contains("h1", "Tạo tài khoản").should("be.visible");
  });

  it("UC-01-S7 [F1]: the sign-up form fits a 360 px phone screen", () => {
    cy.viewport(360, 740);
    openSignup();
    cy.get("#confirm-password").should("be.visible");
    cy.contains("button", "Tiếp tục với Google").should("be.visible");
    noHorizontalOverflow();
  });
});
