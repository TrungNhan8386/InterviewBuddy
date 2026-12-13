// cy.task handlers for test data (SCRUM-292). Owner: Khang.
// Register them in cypress.config.* → setupNodeEvents:  on('task', seedTasks());
//
//   cy.task('seed:reset')                 wipe + seed every QA account (qa.base, qa.uc17, qa.empty)
//   cy.task('seed:reset', ['uc17'])       only some accounts
//   cy.task('seed:accounts')              { base: { email }, uc17: { email }, empty: { email } } without touching data
//   cy.task('seed:ids')                   fixed ids of the seeded sessions, questions and answers (QA_IDS)
// The tasks run in Node with the service_role key, which never reaches the browser.
import { QA_ACCOUNTS, QA_IDS, QA_TEXT, qaEmail, resetQaAccounts } from '../../scripts/qa-seed.mjs';

export function seedTasks(env = process.env) {
  return {
    async 'seed:reset'(only) {
      const list = Array.isArray(only) ? only : typeof only === 'string' ? [only] : undefined;
      return resetQaAccounts({ env, only: list });
    },
    'seed:accounts'() {
      return Object.fromEntries(Object.values(QA_ACCOUNTS).map((a) => [a.key, { email: qaEmail(a, env) }]));
    },
    'seed:ids'() {
      return { ids: QA_IDS, text: QA_TEXT };
    },
  };
}
