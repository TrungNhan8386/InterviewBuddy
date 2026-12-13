// QA reset safety (scripts/qa-seed.mjs): the reset wipes the QA accounts, so it must refuse any
// address that is not a QA test address, and refuse two accounts with the same address.
import test from 'node:test';
import assert from 'node:assert/strict';
import { QA_ACCOUNTS, qaEmail, qaEmails, resetQaAccounts } from '../scripts/qa-seed.mjs';

test('qaEmail uses the default QA address when the variable is not set', () => {
  assert.equal(qaEmail(QA_ACCOUNTS.base, {}), 'qa.base@interviewbuddy.test');
  assert.equal(qaEmail(QA_ACCOUNTS.uc17, { QA_UC17_EMAIL: '' }), 'qa.uc17@interviewbuddy.test');
});

test('qaEmail accepts another QA address and normalises case and spaces', () => {
  assert.equal(qaEmail(QA_ACCOUNTS.base, { QA_BASE_EMAIL: '  QA.Tai-1@InterviewBuddy.test ' }), 'qa.tai-1@interviewbuddy.test');
});

for (const email of [
  'nhan@gmail.com',
  'qa.base@interviewbuddy.test.evil.com',
  'qa.base@gmail.com',
  'base@interviewbuddy.test',
  'qa.@interviewbuddy.test',
  'qa.base@interviewbuddy.test\nx',
]) {
  test(`qaEmail refuses ${JSON.stringify(email)}`, () => {
    assert.throws(() => qaEmail(QA_ACCOUNTS.base, { QA_BASE_EMAIL: email }), /not a QA test address/);
  });
}

test('qaEmails refuses two accounts with the same address', () => {
  assert.throws(() => qaEmails({ QA_UC17_EMAIL: 'qa.base@interviewbuddy.test' }), /must be different/);
});

test('resetQaAccounts stops before connecting to Supabase when an address is not a QA address', async () => {
  const env = { QA_UC17_EMAIL: 'nhan@gmail.com', NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:9', SUPABASE_SERVICE_ROLE_KEY: 'x', SEED_USER_PASSWORD: 'x' };
  await assert.rejects(resetQaAccounts({ env, only: ['base'] }), /QA_UC17_EMAIL="nhan@gmail.com" is not a QA test address/);
});
