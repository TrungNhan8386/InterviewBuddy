// Shared commands for the system tests. Basic versions by Khang (SCRUM-292/293);
// Tài may replace loginAs with the shared login of SCRUM-288.

export type QaAccount = "base" | "uc17" | "empty";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Cypress {
    interface Chainable {
      /** Wipes and seeds the QA accounts (all, or only the listed ones). */
      resetData(only?: QaAccount[]): Chainable<Record<string, { email: string; userId: string }>>;
      /** Signs in through the login form as a seeded QA account; the session is cached per account. */
      loginAs(account?: QaAccount): Chainable<void>;
    }
  }
}

// seed:reset re-creates the QA users (new password, sessions revoked), so a session cached before
// a reset is useless (Supabase answers 403). Every reset therefore bumps a counter that is part of
// the session key, and the next loginAs signs in again.
let resets = 0;

Cypress.Commands.add("resetData", (only?: QaAccount[]) =>
  cy.task<Record<string, { email: string; userId: string }>>("seed:reset", only ?? null, { timeout: 60000 }).then((accounts) => {
    resets += 1;
    return accounts;
  }),
);

Cypress.Commands.add("loginAs", (account: QaAccount = "base") => {
  cy.task<Record<QaAccount, { email: string }>>("seed:accounts").then((accounts) => {
    const { email } = accounts[account];
    cy.session(
      ["qa-login", email, resets],
      () => {
        cy.visit("/login");
        cy.get("#email").type(email);
        cy.env<{ SEED_USER_PASSWORD: string }>(["SEED_USER_PASSWORD"], { log: false }).then(({ SEED_USER_PASSWORD }) => {
          cy.get("#password").type(String(SEED_USER_PASSWORD), { log: false });
        });
        cy.get('form button[type="submit"]').click();
        cy.location("pathname", { timeout: 30000 }).should("not.eq", "/login");
      },
      {
        validate() {
          cy.request({ url: "/api/settings", failOnStatusCode: false }).its("status").should("eq", 200);
        },
      },
    );
  });
});

export {};
