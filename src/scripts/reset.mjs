// Reset the QA test accounts (SCRUM-292). Owner: Khang.
//
//   npm run seed:reset            all QA accounts (qa.base, qa.uc17, qa.empty)
//   npm run seed:reset -- uc17    only the listed accounts
//
// Wipes the data of the QA accounts only, then seeds the fixed sample data again,
// so every system test starts from the same state. Real users are never touched.
// Reads .env.test if present, otherwise .env.local (see package.json).
import { QA_ACCOUNTS, resetQaAccounts } from './qa-seed.mjs';

const only = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const unknown = only.filter((key) => !QA_ACCOUNTS[key]);
if (unknown.length) {
  console.error(`✗ Unknown account: ${unknown.join(', ')}. Use: ${Object.keys(QA_ACCOUNTS).join(', ')}`);
  process.exit(1);
}

try {
  console.log(`Resetting QA accounts on ${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://missing').host} ...`);
  await resetQaAccounts({ only: only.length ? only : undefined, log: console.log });
  console.log('Done. Sign in with the emails above and SEED_USER_PASSWORD.');
} catch (error) {
  console.error(`✗ ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
