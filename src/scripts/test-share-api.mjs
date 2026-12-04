// End-to-end test of the share link (UC-15, UC-16; SCRUM-251/252) against a running app
// and the shared Supabase project, signed in as the two seed users.
//
//   npm run dev                (or next build && next start; or API_BASE_URL=https://…)
//   npm run test:share-api
//
// Needs the migration 20261205000000_report_share_links.sql. Opening the report makes one
// Gemini call for the summary; sharing and reading the link make none. Everything created
// is deleted at the end.
import { createClient } from '@supabase/supabase-js';

const base = (process.env.API_BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const password = process.env.SEED_USER_PASSWORD;
if (!url || !anonKey || !password) {
  console.error('✗ Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SEED_USER_PASSWORD in .env.local.');
  process.exit(1);
}

async function signIn(email) {
  const client = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) { console.error(`✗ Cannot sign in as ${email}. Did you run "npm run seed"?`); process.exit(1); }
  return { client, token: data.session.access_token };
}
async function call(method, path, token, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, headers: res.headers, body: await res.json().catch(() => null) };
}
const results = [];
function expect(name, condition, detail) {
  results.push(Boolean(condition));
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${condition ? '' : `  -> ${JSON.stringify(detail)?.slice(0, 600)}`}`);
}

const A = await signIn('candidate.a@interviewbuddy.test');
const B = await signIn('candidate.b@interviewbuddy.test');
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
const aiCalls = async () => (await A.client.from('ai_usage_daily').select('calls').eq('usage_date', today).maybeSingle()).data?.calls ?? 0;
const created = [];
const ANSWERS = [
  'Em dùng React DevTools để tìm component render lại nhiều rồi dùng React.memo cho danh sách lớn.',
  'Em hiện thông báo lỗi kèm nút thử lại và hủy request cũ bằng AbortController.',
];

async function interview({ end = true } = {}) {
  const r = await call('POST', '/api/interview', A.token, {
    type: 'technical', difficulty: 'medium', language: 'vi', targetPosition: 'Frontend Developer Intern at Secret Corp',
    interviewDate: null, durationMinutes: 15, inputMode: 'text', fitAnalysisId: null,
  });
  const sid = r.body.sessionId;
  created.push(sid);
  for (const [i, answer] of ANSWERS.entries()) {
    const q = (await A.client.from('questions').insert({
      session_id: sid, position: i + 1, kind: 'main', topic: `Topic ${i + 1}`, content: `Câu hỏi ${i + 1}?`,
    }).select('id').single()).data;
    const a = await call('POST', `/api/interview/${sid}/answers`, A.token, { questionId: q.id, content: answer, inputMode: 'text', durationSeconds: null });
    await A.client.from('feedbacks').insert({
      answer_id: a.body.answer.id, content_score: 7, structure_score: 6, clarity_score: 7, confidence_score: 6, overall_score: 6.6,
      explanation: 'Synthetic test feedback.', strengths: ['Có ví dụ'], improvements: ['Thêm số liệu'],
    });
  }
  if (end) await call('POST', `/api/interview/${sid}/end`, A.token);
  return sid;
}

console.log(`Testing ${base}/api/report/{id}/share and /api/share/{token}\n`);
const sid = await interview();
const share = `/api/report/${sid}/share`;

const notOpened = await call('POST', share, A.token);
expect('1. Report never opened -> 409 REPORT_NOT_READY', notOpened.status === 409 && notOpened.body?.error?.code === 'REPORT_NOT_READY', notOpened);

const report = await call('GET', `/api/report/${sid}`, A.token);
const status0 = await call('GET', share, A.token);
expect('2. Opened report, not shared yet -> shared: false',
  report.status === 200 && status0.status === 200 && status0.body?.shared === false && status0.body.token === null, { report: report.status, status0 });

const usageBefore = await aiCalls();
const c1 = await call('POST', share, A.token);
const token1 = c1.body?.token;
expect('3. Create -> 201 with a 43-character token and /share/{token}',
  c1.status === 201 && /^[A-Za-z0-9_-]{43}$/.test(token1 ?? '') && c1.body.url === `/share/${token1}` && !Number.isNaN(Date.parse(c1.body.sharedAt))
  && c1.headers.get('cache-control') === 'no-store', c1);
const c2 = await call('POST', share, A.token);
const s1 = await call('GET', share, A.token);
expect('4. Create again and status -> 200 with the same link (one link per report)',
  c2.status === 200 && c2.body?.token === token1 && s1.body?.token === token1, { c2, s1 });

const pub = await call('GET', `/api/share/${token1}`);
const copy = pub.body?.report;
const text = JSON.stringify(pub.body ?? {});
expect('5. Mentor without an account -> 200 with the scores, summary and questions',
  pub.status === 200 && copy?.overview?.overallScore === report.body.overview.overallScore && copy.summary?.status === report.body.summary.status
  && copy.timeline?.length === 2 && copy.timeline[0].question === 'Câu hỏi 1?' && pub.body.sharedAt === c1.body.sharedAt, pub);
expect('6. The copy has no answer text, ids, target position or trend',
  ANSWERS.every((a) => !text.includes(a.slice(0, 30))) && !text.includes(sid) && !text.includes('Secret Corp')
  && copy?.sessionId === 'shared' && copy.timeline.every((t) => t.answerId === null) && copy.settings.targetPosition === null && copy.overview.trend === null,
  { copy });
expect('7. Mentor response is not cached, indexed or leaking the referrer',
  pub.headers.get('cache-control') === 'no-store' && pub.headers.get('referrer-policy') === 'no-referrer' && /noindex/.test(pub.headers.get('x-robots-tag') ?? ''),
  Object.fromEntries(pub.headers));
expect('8. Sharing and reading the link make no AI call', (await aiCalls()) === usageBefore, { usageBefore });

const direct = await createClient(url, anonKey, { auth: { persistSession: false } }).from('reports').select('share_token, shared_report').eq('share_token', token1);
expect('9. The reports table stays closed to anon (only the function returns the copy)', !direct.error && direct.data?.length === 0, direct);

const bGet = await call('GET', share, B.token);
const bPost = await call('POST', share, B.token);
const bDel = await call('DELETE', share, B.token);
const anon = await call('POST', share);
const badId = await call('GET', '/api/report/not-a-uuid/share', A.token);
const stillShared = await call('GET', `/api/share/${token1}`);
expect('10. Another user -> 404 (and cannot stop the link), signed out -> 401, invalid id -> 404',
  [bGet.status, bPost.status, bDel.status, anon.status, badId.status].join() === '404,404,404,401,404' && stillShared.status === 200,
  { bGet: bGet.status, bPost: bPost.status, bDel: bDel.status, anon: anon.status, badId: badId.status, stillShared: stillShared.status });

const malformed = await call('GET', '/api/share/not-a-token');
const unknown = await call('GET', `/api/share/${'A'.repeat(43)}`);
expect('11. Malformed and unknown tokens -> 404 LINK_NOT_AVAILABLE',
  malformed.status === 404 && malformed.body?.error?.code === 'LINK_NOT_AVAILABLE' && unknown.status === 404 && unknown.body?.error?.code === 'LINK_NOT_AVAILABLE',
  { malformed, unknown });

const del = await call('DELETE', share, A.token);
const revoked = await call('GET', `/api/share/${token1}`);
const saved = (await A.client.from('reports').select('share_token, shared_at, shared_report').eq('session_id', sid).single()).data;
expect('12. Stop sharing -> shared: false, the old link -> 404, nothing left in the row',
  del.status === 200 && del.body?.shared === false && revoked.status === 404 && revoked.body?.error?.code === 'LINK_NOT_AVAILABLE'
  && saved?.share_token === null && saved.shared_at === null && saved.shared_report === null, { del, revoked, saved });

const c3 = await call('POST', share, A.token);
const oldAgain = await call('GET', `/api/share/${token1}`);
const newPub = await call('GET', `/api/share/${c3.body?.token}`);
expect('13. Sharing again -> a new token; the old one still 404',
  c3.status === 201 && c3.body.token !== token1 && oldAgain.status === 404 && newPub.status === 200, { c3, oldAgain: oldAgain.status, newPub: newPub.status });

const open = await interview({ end: false });
const rOpen = await call('POST', `/api/report/${open}/share`, A.token);
expect('14. Interview not ended -> 409 SESSION_NOT_COMPLETED', rOpen.status === 409 && rOpen.body?.error?.code === 'SESSION_NOT_COMPLETED', rOpen);

for (const id of created) await A.client.from('interview_sessions').delete().eq('id', id);
const gone = await call('GET', `/api/share/${c3.body?.token}`);
expect('15. Deleted session -> its link returns 404', gone.status === 404, gone);

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed.`);
process.exit(failed ? 1 : 0);
