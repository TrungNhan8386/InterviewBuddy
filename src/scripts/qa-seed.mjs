// QA test accounts and data for the PA5 system tests (SCRUM-292). Owner: Khang.
//
// Used by:
//   npm run seed           scripts/seed.mjs   (also seeds the two old candidate users)
//   npm run seed:reset     scripts/reset.mjs  (wipes the QA accounts' data, then seeds again)
//   cy.task('seed:reset')  cypress/plugins/seed-tasks.mjs (same as seed:reset, from a Cypress test)
//
// Only the QA accounts below are ever touched; real users and the candidate.a/b users are not.
// Needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SEED_USER_PASSWORD.
// Anonymous sample data only: no real CV, JD or person.
import { createClient } from '@supabase/supabase-js';

// One fixed hex digit per account keeps every id readable and stable between runs.
const id = (account, n) => `00000000-0000-4000-8000-0000000${account}${String(n).padStart(4, '0')}`;

export const QA_ACCOUNTS = {
  // Main account: history, report, feedback, practice, bookmarks, share, chat (UC-04 … UC-16).
  base: { key: 'base', hex: 'c', envVar: 'QA_BASE_EMAIL', defaultEmail: 'qa.base@interviewbuddy.test', fullName: 'QA Base Candidate' },
  // UC-17 only: the delete-my-data tests wipe this account, so no other test may use it.
  uc17: { key: 'uc17', hex: 'd', envVar: 'QA_UC17_EMAIL', defaultEmail: 'qa.uc17@interviewbuddy.test', fullName: 'QA Delete Data' },
  // No sessions at all: empty states (History, Bookmarks).
  empty: { key: 'empty', hex: 'e', envVar: 'QA_EMPTY_EMAIL', defaultEmail: 'qa.empty@interviewbuddy.test', fullName: 'QA Empty' },
};

/** Fixed ids that the Cypress tests open directly. */
export const QA_IDS = {
  base: {
    analysis: id('c', 1),
    // Completed technical interview in Vietnamese: report, 2 scored answers, 3 saved practice questions.
    techSession: id('c', 101), techQ1: id('c', 111), techQ2: id('c', 112), techA1: id('c', 121), techA2: id('c', 122),
    practiceQ1: id('c', 131), practiceQ2: id('c', 132), practiceQ3: id('c', 133),
    // Completed behavioral interview in English: report, 1 scored answer, no practice set yet.
    behavSession: id('c', 201), behavQ1: id('c', 211), behavA1: id('c', 221),
    // In-progress HR interview: one question waiting for an answer (resume, UC-06).
    openSession: id('c', 301), openQ1: id('c', 311),
    // In-progress interview without questions: the chat must ask /api/interview/next first.
    freshSession: id('c', 401),
  },
  uc17: { analysis: id('d', 1), session: id('d', 101), q1: id('d', 111), a1: id('d', 121) },
};

export const QA_TEXT = {
  techQ1: 'Hãy giải thích sự khác nhau giữa props và state trong React.',
  techA1: 'Props được truyền từ component cha xuống và chỉ đọc. State là dữ liệu riêng của component và thay đổi bằng setState. Em dùng state cho form đăng ký trong dự án web bán sách.',
  techQ2: 'Bạn kiểm thử một component React như thế nào?',
  techA2: 'Em viết unit test bằng Vitest và React Testing Library. Em kiểm tra component hiển thị đúng và gọi đúng hàm khi bấm nút.',
  behavQ1: 'Tell me about a time you handled a conflict in a team.',
  behavA1: 'Our club page had two editors with different plans. I set up a short meeting and we agreed on a weekly schedule. Posts went out on time for the rest of the term.',
  openQ1: 'Vì sao bạn muốn ứng tuyển vị trí thực tập sinh Frontend tại công ty chúng tôi?',
  practice: [
    'Hãy kể lại một dự án React theo cấu trúc rõ ràng: bối cảnh, việc bạn làm và kết quả.',
    'Bạn sẽ giải thích cách tổ chức state trong một form nhiều bước như thế nào?',
    'Hãy trình bày tự tin một quyết định kỹ thuật bạn đã đưa ra và lý do chọn nó.',
  ],
};

// The reset changes the password of these accounts and deletes all their data, so an address set in
// QA_*_EMAIL must be a QA test address: a typo or a real address must never be wiped.
export const QA_EMAIL_PATTERN = /^qa\.[a-z0-9._-]+@interviewbuddy\.test$/u;

export function qaEmail(account, env = process.env) {
  const email = (env[account.envVar] || account.defaultEmail).trim().toLowerCase();
  if (!QA_EMAIL_PATTERN.test(email)) {
    throw new Error(`${account.envVar}="${email}" is not a QA test address (qa.<name>@interviewbuddy.test). The QA reset wipes this account, so it refuses any other address.`);
  }
  return email;
}

/** Emails of all QA accounts; throws before anything is changed if one is invalid or two are the same. */
export function qaEmails(env = process.env) {
  const emails = Object.fromEntries(Object.values(QA_ACCOUNTS).map((a) => [a.key, qaEmail(a, env)]));
  if (new Set(Object.values(emails)).size !== Object.keys(emails).length) {
    throw new Error('QA_BASE_EMAIL, QA_UC17_EMAIL and QA_EMPTY_EMAIL must be different addresses (the UC-17 tests wipe the uc17 account).');
  }
  return emails;
}

export function createAdminClient(env = process.env) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (.env.local or .env.test).');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function seedPassword(env = process.env) {
  const password = env.SEED_USER_PASSWORD;
  if (!password || password.length < 8) throw new Error('SEED_USER_PASSWORD must be set (at least 8 characters).');
  return password;
}

function check(result, what) {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result;
}

/** Creates the account if needed and keeps its password in sync. Returns the user id. */
export async function upsertAuthUser(supabase, { email, password, fullName }) {
  for (let page = 1; ; page++) {
    const { data } = check(await supabase.auth.admin.listUsers({ page, perPage: 200 }), 'list users');
    const found = data.users.find((u) => u.email?.toLowerCase() === email);
    if (found) {
      check(await supabase.auth.admin.updateUserById(found.id, { password, email_confirm: true }), `update ${email}`);
      return found.id;
    }
    if (data.users.length < 200) break;
  }
  const { data } = check(
    await supabase.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } }),
    `create ${email}`,
  );
  return data.user.id;
}

/** Deletes every row of one QA user's data. The auth account and the profile row stay. */
export async function wipeUserData(supabase, userId) {
  // Order matters only for tables without ON DELETE CASCADE from the session.
  for (const table of ['question_bookmarks', 'practice_plan_leases', 'practice_plan_usage', 'practice_plans']) {
    check(await supabase.from(table).delete().eq('user_id', userId), `wipe ${table}`);
  }
  check(await supabase.from('practice_questions').delete().eq('user_id', userId), 'wipe practice_questions');
  // Cascades to questions, answers, feedbacks, reports and generation leases.
  check(await supabase.from('interview_sessions').delete().eq('user_id', userId), 'wipe interview_sessions');
  check(await supabase.from('fit_analyses').delete().eq('user_id', userId), 'wipe fit_analyses');
  check(await supabase.from('ai_usage_daily').delete().eq('user_id', userId), 'wipe ai_usage_daily');
}

const daysAgo = (now, days, hour = 9) => {
  const d = new Date(now.getTime() - days * 86_400_000);
  d.setUTCHours(hour - 7, 0, 0, 0); // hour in Vietnam time (UTC+7)
  return d.toISOString();
};

const words = (text) => text.trim().split(/\s+/).length;

/** Stored feedback in the uc08-feedback-v1 format that GET /api/evaluate-answer returns. */
export function feedbackPayload({ type, language, answer, scores }) {
  const quote = answer.split('. ')[0].replace(/\.$/, '');
  const vi = language === 'vi';
  const criterion = (score) => ({ score, reason: vi ? 'Câu trả lời có nội dung liên quan đến câu hỏi.' : 'The answer is relevant to the question.', quotes: [quote], applicable: true });
  const applicable = Object.values(scores).filter((s) => s !== null);
  return {
    schemaVersion: 'uc08-feedback-v1',
    rubricVersion: 'uc08-rubric-v1',
    language,
    questionType: type,
    confidenceBasis: 'text_estimated',
    scores: {
      content: criterion(scores.content),
      star: type === 'behavioral' ? criterion(scores.star) : { score: null, reason: null, quotes: [], applicable: false },
      clarity: criterion(scores.clarity),
      confidence: criterion(scores.confidence),
    },
    overallScore: Math.round((applicable.reduce((a, b) => a + b, 0) / applicable.length) * 10) / 10,
    strengths: [vi ? 'Bạn trả lời đúng trọng tâm câu hỏi.' : 'You answer the question directly.'],
    improvements: [vi ? 'Hãy thêm một kết quả cụ thể, có số liệu.' : 'Add a concrete, measurable result.'],
    outline: type === 'behavioral'
      ? { kind: 'star', sections: ['Situation', 'Task', 'Action', 'Result'].map((label) => ({ label, guidance: `Describe the ${label.toLowerCase()}.` })) }
      : { kind: 'key_points', sections: [{ label: vi ? 'Ý chính' : 'Key point', guidance: vi ? 'Nêu khái niệm và một ví dụ từ dự án.' : 'State the idea and one example.' }] },
  };
}

async function insertAnswered(supabase, { sessionId, questionId, answerId, position, question, answer, type, language, scores, createdAt }) {
  check(await supabase.from('questions').insert({ id: questionId, session_id: sessionId, position, kind: 'main', topic: null, content: question, created_at: createdAt }), 'question');
  check(await supabase.from('answers').insert({ id: answerId, question_id: questionId, content: answer, input_mode: 'text', duration_seconds: null, word_count: words(answer), created_at: createdAt }), 'answer');
  const payload = feedbackPayload({ type, language, answer, scores });
  check(await supabase.from('feedbacks').insert({
    answer_id: answerId, content_score: scores.content, structure_score: scores.star ?? null, clarity_score: scores.clarity,
    confidence_score: scores.confidence, overall_score: payload.overallScore, explanation: JSON.stringify(payload.scores),
    strengths: payload.strengths, improvements: payload.improvements, sample_answer: JSON.stringify(payload.outline),
    model: 'qa-seed', raw_output: payload, rubric_version: payload.rubricVersion, prompt_version: 'qa-seed', created_at: createdAt,
  }), 'feedback');
  return payload.overallScore;
}

const JD = 'Frontend Intern. Required: JavaScript, React, Git, HTML/CSS. Preferred: unit testing, TypeScript. Work with designers to build responsive pages.';
const CV = 'Third-year IT student. Built a book store website with React and Node.js. Uses Git in team projects. Wrote unit tests with Vitest for a class project.';

// Old result format on purpose (no `coaching`, like analyses saved before 27/10): UC-04-S9 checks
// that "View again" still works with it (SCRUM-295).
const FIT_RESULT = {
  fitScore: 74,
  matched: [{ skill: 'React', evidence: 'Built a book store website with React' }, { skill: 'Git', evidence: 'Uses Git in team projects' }],
  missing: [{ skill: 'TypeScript', note: 'Preferred in the JD, not mentioned in the CV' }],
  requirements: [
    { requirement: 'React', status: 'matched', evidence: 'Built a book store website with React' },
    { requirement: 'TypeScript', status: 'missing', evidence: '' },
  ],
  recommendation: 'Practise TypeScript basics and prepare one React project story.',
};

async function seedBase(supabase, userId, now) {
  const ids = QA_IDS.base;
  check(await supabase.from('fit_analyses').insert({
    id: ids.analysis, user_id: userId, jd_text: JD, cv_text: CV, cv_file_name: null, language: 'vi', fit_score: 74, result: FIT_RESULT,
    created_at: daysAgo(now, 6),
  }), 'fit analysis');

  const common = { user_id: userId, fit_analysis_id: ids.analysis, difficulty: 'medium', jd_text: JD, cv_text: CV, input_mode: 'text' };
  check(await supabase.from('interview_sessions').insert([
    { id: ids.techSession, ...common, title: 'Frontend Intern – technical', round_type: 'technical', language: 'vi',
      target_position: 'Frontend Intern', status: 'completed', duration_minutes: 15, planned_questions: 2,
      started_at: daysAgo(now, 3, 9), ended_at: new Date(Date.parse(daysAgo(now, 3, 9)) + 14 * 60_000).toISOString(), created_at: daysAgo(now, 3, 9) },
    { id: ids.behavSession, ...common, title: 'Marketing Intern – behavioral', round_type: 'behavioral', language: 'en',
      target_position: 'Marketing Intern', status: 'completed', duration_minutes: 15, planned_questions: 1,
      started_at: daysAgo(now, 10, 14), ended_at: new Date(Date.parse(daysAgo(now, 10, 14)) + 9 * 60_000).toISOString(), created_at: daysAgo(now, 10, 14) },
    { id: ids.openSession, ...common, title: 'Frontend Intern – HR', round_type: 'hr', language: 'vi',
      target_position: 'Frontend Intern', status: 'in_progress', duration_minutes: 45, planned_questions: 3,
      started_at: new Date(now.getTime() - 60_000).toISOString(), ended_at: null, created_at: new Date(now.getTime() - 60_000).toISOString() },
    { id: ids.freshSession, ...common, title: 'Frontend Intern – technical (new)', round_type: 'technical', language: 'vi',
      target_position: 'Frontend Intern', status: 'in_progress', duration_minutes: 30, planned_questions: 5,
      started_at: now.toISOString(), ended_at: null, created_at: now.toISOString() },
  ]), 'sessions');

  const t1 = await insertAnswered(supabase, { sessionId: ids.techSession, questionId: ids.techQ1, answerId: ids.techA1, position: 1,
    question: QA_TEXT.techQ1, answer: QA_TEXT.techA1, type: 'technical', language: 'vi', createdAt: daysAgo(now, 3, 9),
    scores: { content: 8, star: null, clarity: 7, confidence: 6 } });
  const t2 = await insertAnswered(supabase, { sessionId: ids.techSession, questionId: ids.techQ2, answerId: ids.techA2, position: 2,
    question: QA_TEXT.techQ2, answer: QA_TEXT.techA2, type: 'technical', language: 'vi', createdAt: daysAgo(now, 3, 9),
    scores: { content: 6, star: null, clarity: 6, confidence: 4 } });
  const b1 = await insertAnswered(supabase, { sessionId: ids.behavSession, questionId: ids.behavQ1, answerId: ids.behavA1, position: 1,
    question: QA_TEXT.behavQ1, answer: QA_TEXT.behavA1, type: 'behavioral', language: 'en', createdAt: daysAgo(now, 10, 14),
    scores: { content: 7, star: 6, clarity: 8, confidence: 7 } });

  check(await supabase.from('questions').insert({ id: ids.openQ1, session_id: ids.openSession, position: 1, kind: 'main', content: QA_TEXT.openQ1 }), 'open question');

  const round = (n) => Math.round(n * 10) / 10;
  check(await supabase.from('reports').insert([
    { session_id: ids.techSession, overall_score: round((t1 + t2) / 2), criteria_scores: { content: 7, clarity: 6.5, confidence: 5 },
      strengths: ['Giải thích khái niệm React rõ ràng'], improvements: ['Thêm ví dụ kiểm thử cụ thể', 'Trả lời tự tin hơn'],
      speaking_metrics: {}, summary: 'Bạn nắm vững kiến thức React cơ bản. Hãy luyện cách trình bày tự tin và có ví dụ cụ thể.' },
    { session_id: ids.behavSession, overall_score: b1, criteria_scores: { content: 7, structure: 6, clarity: 8, confidence: 7 },
      strengths: ['Clear story about a team conflict'], improvements: ['Add a measurable result'],
      speaking_metrics: {}, summary: 'A clear behavioral answer. Add numbers to show the result.' },
  ]), 'reports');

  check(await supabase.from('practice_questions').insert([
    { id: ids.practiceQ1, session_id: ids.techSession, user_id: userId, criterion: 'confidence', criterion_score: 5, position: 1,
      content: QA_TEXT.practice[0], tip: 'Nói rõ vai trò của bạn và kết quả đạt được.', language: 'vi', model: 'qa-seed' },
    { id: ids.practiceQ2, session_id: ids.techSession, user_id: userId, criterion: 'clarity', criterion_score: 6.5, position: 2,
      content: QA_TEXT.practice[1], tip: 'Chia câu trả lời thành từng bước.', language: 'vi', model: 'qa-seed' },
    { id: ids.practiceQ3, session_id: ids.techSession, user_id: userId, criterion: 'confidence', criterion_score: 5, position: 3,
      content: QA_TEXT.practice[2], tip: 'Bắt đầu bằng quyết định, sau đó nêu lý do.', language: 'vi', model: 'qa-seed' },
  ]), 'practice questions');

  check(await supabase.from('question_bookmarks').insert({ user_id: userId, question_id: ids.techQ1 }), 'bookmark');
}

async function seedUc17(supabase, userId, now) {
  const ids = QA_IDS.uc17;
  check(await supabase.from('fit_analyses').insert({ id: ids.analysis, user_id: userId, jd_text: JD, cv_text: CV, language: 'vi', fit_score: 74, result: FIT_RESULT }), 'uc17 analysis');
  check(await supabase.from('interview_sessions').insert({
    id: ids.session, user_id: userId, fit_analysis_id: ids.analysis, title: 'UC-17 sample', round_type: 'technical', difficulty: 'medium',
    language: 'vi', target_position: 'Frontend Intern', status: 'completed', duration_minutes: 15, planned_questions: 1,
    jd_text: JD, cv_text: CV, started_at: daysAgo(now, 2, 9), ended_at: new Date(Date.parse(daysAgo(now, 2, 9)) + 8 * 60_000).toISOString(),
  }), 'uc17 session');
  const score = await insertAnswered(supabase, { sessionId: ids.session, questionId: ids.q1, answerId: ids.a1, position: 1,
    question: QA_TEXT.techQ1, answer: QA_TEXT.techA1, type: 'technical', language: 'vi', createdAt: daysAgo(now, 2, 9),
    scores: { content: 7, star: null, clarity: 7, confidence: 7 } });
  check(await supabase.from('reports').insert({ session_id: ids.session, overall_score: score, criteria_scores: { content: 7, clarity: 7, confidence: 7 },
    strengths: ['Rõ ràng'], improvements: ['Thêm ví dụ'], speaking_metrics: {}, summary: 'Báo cáo mẫu cho UC-17.' }), 'uc17 report');
  check(await supabase.from('question_bookmarks').insert({ user_id: userId, question_id: ids.q1 }), 'uc17 bookmark');
}

const SEEDERS = { base: seedBase, uc17: seedUc17, empty: async () => {} };

/**
 * Wipes and seeds the QA accounts. `only` limits it to some accounts (e.g. ['uc17']).
 * Returns { base: { email, userId }, uc17: ..., empty: ... } for the accounts it touched.
 */
export async function resetQaAccounts({ env = process.env, only, now = new Date(), log = () => {} } = {}) {
  const emails = qaEmails(env); // checked before any account is touched
  const supabase = createAdminClient(env);
  const password = seedPassword(env);
  const result = {};
  for (const account of Object.values(QA_ACCOUNTS)) {
    if (only && !only.includes(account.key)) continue;
    const email = emails[account.key];
    const userId = await upsertAuthUser(supabase, { email, password, fullName: account.fullName });
    check(await supabase.from('profiles').upsert({
      id: userId, full_name: account.fullName, field_of_study: 'Information Technology', target_position: 'Frontend Intern',
      experience_level: 'student', preferred_language: 'vi',
    }), 'profile');
    await wipeUserData(supabase, userId);
    await SEEDERS[account.key](supabase, userId, now);
    result[account.key] = { email, userId };
    log(`  ✓ ${email}  (${userId})`);
  }
  return result;
}
