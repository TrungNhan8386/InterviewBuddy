// SCRUM-251/252: share a report by link (UC-15) and read it without an account (UC-16),
// with fake data (no Supabase, no Gemini).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SHARE_TOKEN_PATTERN, ShareError, createShareService, createSharedReportReader, isShareToken, newShareToken, sharePath,
  toSharedReport,
} from '../lib/report/report-share.mjs';
import { createReportService } from '../lib/report/report-service.mjs';

const TOKEN = 'A'.repeat(43);
const NOW = new Date('2026-12-04T09:00:00.000Z');

const ownerReport = () => ({
  sessionId: '11111111-1111-4111-8111-111111111111',
  generatedAt: '2026-11-19T10:13:00.000Z',
  settings: { type: 'technical', difficulty: 'medium', language: 'en', targetPosition: 'Frontend Intern at ACME', durationMinutes: 15 },
  overview: {
    overallScore: 6.7, scale: 10, mainQuestions: 3, followUps: 1, answeredQuestions: 3, scoredAnswers: 2,
    startedAt: '2026-11-19T10:00:00.000Z', endedAt: '2026-11-19T10:12:30.000Z', durationSeconds: 750,
    trend: { previousSessionId: 'old', previousOverallScore: 6, change: 0.7 },
  },
  criteria: { content: 7, structure: null, clarity: 7, confidence: 6 },
  structureApplies: false,
  speaking: {
    answeredQuestions: 3, totalWords: 15, avgAnswerWords: 5, paceAvailable: true, timedAnswers: 1, wordsPerMinute: 12,
    fillerWords: { total: 2, per100Words: 13.3, top: [{ word: 'um', count: 1, examples: ['Um, I would'] }] },
  },
  summary: { status: 'ready', text: 'Good session.', strengths: ['Examples'], improvements: ['Confidence'] },
  timeline: [{
    position: 1, kind: 'main', topic: 'Topic 1', question: 'Question 1?', askedAt: '2026-11-19T10:01:00.000Z', offsetSeconds: 60,
    answered: true, answerId: 'a1', answerWords: 7, durationSeconds: null, score: 7.6,
    scores: { content: 8, structure: null, clarity: 8, confidence: 7 }, answer: 'I built a React app with tests.',
  }],
  email: 'candidate@example.com',
});

test('tokens are 43 base64url characters and never repeat', () => {
  const tokens = new Set(Array.from({ length: 200 }, newShareToken));
  assert.equal(tokens.size, 200);
  for (const token of tokens) assert.match(token, SHARE_TOKEN_PATTERN);
  assert.equal(isShareToken(TOKEN), true);
  for (const bad of ['', 'A'.repeat(42), 'A'.repeat(44), `${'A'.repeat(42)}=`, `${'A'.repeat(42)}/`, null, 42]) {
    assert.equal(isShareToken(bad), false);
  }
  assert.equal(sharePath(TOKEN), `/share/${TOKEN}`);
});

test('the shared copy keeps scores and questions, and drops ids, answers, position and trend', () => {
  const shared = toSharedReport(ownerReport());
  assert.equal(shared.sessionId, 'shared');
  assert.equal(shared.settings.targetPosition, null);
  assert.equal(shared.overview.trend, null);
  assert.equal(shared.overview.overallScore, 6.7);
  assert.deepEqual(shared.criteria, { content: 7, structure: null, clarity: 7, confidence: 6 });
  assert.deepEqual(shared.summary, { status: 'ready', text: 'Good session.', strengths: ['Examples'], improvements: ['Confidence'] });
  assert.deepEqual(shared.speaking.fillerWords.top, [{ word: 'um', count: 1 }]);
  assert.equal(shared.timeline[0].question, 'Question 1?');
  assert.equal(shared.timeline[0].answerId, null);
  assert.equal('answer' in shared.timeline[0], false);
  assert.equal('email' in shared, false);
  const text = JSON.stringify(shared);
  for (const secret of ['I built a React', 'candidate@example.com', 'ACME', 'a1', 'old', '11111111-']) {
    assert.equal(text.includes(secret), false, secret);
  }
});

test('an unavailable summary stays unavailable in the copy', () => {
  const report = ownerReport();
  report.summary = { status: 'unavailable', errorCode: 'AI_UNAVAILABLE', text: null, strengths: [], improvements: [] };
  assert.deepEqual(toSharedReport(report).summary, report.summary);
});

function fakeShareRepository({ found = { status: 'completed', report: { share_token: null, shared_at: null } }, race = false } = {}) {
  const repo = {
    found,
    links: [],
    cleared: 0,
    async find() { return repo.found; },
    async setLink(_id, link) {
      repo.links.push(link);
      if (race) {
        repo.found = { status: 'completed', report: { share_token: 'B'.repeat(43), shared_at: '2026-12-04T08:59:59.000Z' } };
        return null;
      }
      repo.found = { status: 'completed', report: { share_token: link.token, shared_at: link.sharedAt } };
      return { share_token: link.token, shared_at: link.sharedAt };
    },
    async clearLink() { repo.cleared += 1; repo.found = { status: 'completed', report: { share_token: null, shared_at: null } }; },
  };
  return repo;
}

const service = (repository, getReport = async () => ownerReport()) =>
  createShareService({ repository, getReport, newToken: () => TOKEN, now: () => NOW });

test('create makes one link with the shared copy, and returns it again on the next click', async () => {
  const repository = fakeShareRepository();
  let reports = 0;
  const share = service(repository, async () => { reports += 1; return ownerReport(); });
  assert.deepEqual(await share.status('s1'), { shared: false, token: null, url: null, sharedAt: null });

  const first = await share.create('s1');
  assert.deepEqual(first, { created: true, link: { shared: true, token: TOKEN, url: `/share/${TOKEN}`, sharedAt: NOW.toISOString() } });
  assert.equal(repository.links[0].report.sessionId, 'shared');
  assert.equal(repository.links[0].report.timeline[0].answerId, null);

  const second = await share.create('s1');
  assert.deepEqual(second, { created: false, link: first.link });
  assert.deepEqual([repository.links.length, reports], [1, 1]);
  assert.deepEqual(await share.status('s1'), first.link);
});

test('when another request made the link first, create returns that link', async () => {
  const repository = fakeShareRepository({ race: true });
  const { created, link } = await service(repository).create('s1');
  assert.equal(created, false);
  assert.equal(link.token, 'B'.repeat(43));
});

test('revoke clears the link; sharing again makes a new token', async () => {
  const repository = fakeShareRepository();
  let n = 0;
  const share = createShareService({
    repository, getReport: async () => ownerReport(), now: () => NOW, newToken: () => String(n += 1).padStart(43, 'x'),
  });
  const first = (await share.create('s1')).link;
  assert.deepEqual(await share.revoke('s1'), { shared: false, token: null, url: null, sharedAt: null });
  assert.equal(repository.cleared, 1);
  const again = (await share.create('s1')).link;
  assert.notEqual(again.token, first.token);
  // Revoking a report that is not shared changes nothing.
  await share.revoke('s1');
  await share.revoke('s1');
  assert.equal(repository.cleared, 2);
});

test('create refuses missing sessions, unfinished interviews and reports never opened', async () => {
  const code = async (repository) => {
    try {
      await service(repository).create('s1');
      return 'no error';
    } catch (e) {
      assert.ok(e instanceof ShareError);
      return `${e.code} ${e.status}`;
    }
  };
  assert.equal(await code(fakeShareRepository({ found: null })), 'NOT_FOUND 404');
  assert.equal(await code(fakeShareRepository({ found: { status: 'in_progress', report: null } })), 'SESSION_NOT_COMPLETED 409');
  assert.equal(await code(fakeShareRepository({ found: { status: 'completed', report: null } })), 'REPORT_NOT_READY 409');
  await assert.rejects(service(fakeShareRepository({ found: null })).status('s1'), { code: 'NOT_FOUND' });
  await assert.rejects(service(fakeShareRepository({ found: null })).revoke('s1'), { code: 'NOT_FOUND' });
});

function fakeRpc(result) {
  const calls = [];
  return { calls, rpc: async (name, args) => { calls.push([name, args]); return result; } };
}

test('the reader returns the copy by token, and the same 404 for bad, unknown and revoked tokens', async () => {
  const copy = toSharedReport(ownerReport());
  const ok = fakeRpc({ data: [{ shared_at: NOW.toISOString(), report: copy }], error: null });
  assert.deepEqual(await createSharedReportReader(ok)(TOKEN), { sharedAt: NOW.toISOString(), report: copy });
  assert.deepEqual(ok.calls, [['get_shared_report', { p_token: TOKEN }]]);

  const none = fakeRpc({ data: [], error: null });
  await assert.rejects(createSharedReportReader(none)(TOKEN), { code: 'LINK_NOT_AVAILABLE', status: 404 });
  // A malformed token is refused without a query.
  await assert.rejects(createSharedReportReader(none)('../etc'), { code: 'LINK_NOT_AVAILABLE', status: 404 });
  assert.equal(none.calls.length, 1);

  const broken = fakeRpc({ data: null, error: { message: 'boom' } });
  await assert.rejects(createSharedReportReader(broken)(TOKEN), { code: 'SERVER_ERROR', status: 500 });
});

const START = '2026-11-19T10:00:00.000Z';
function reportRepository({ shared }) {
  const repo = {
    refreshed: [],
    session: async () => ({
      id: 's1', status: 'completed', round_type: 'technical', difficulty: 'medium', language: 'en',
      target_position: 'Frontend Intern', duration_minutes: 15, started_at: START, ended_at: '2026-11-19T10:12:30.000Z',
    }),
    questions: async () => [{
      id: 'q1', position: 1, kind: 'main', topic: 'Topic 1', content: 'Question 1?', created_at: '2026-11-19T10:01:00.000Z',
      answers: { id: 'a1', content: 'My answer.', input_mode: 'text', duration_seconds: null, word_count: 2,
        feedbacks: { content_score: 8, structure_score: 7, clarity_score: 8, confidence_score: 7, overall_score: '7.6', strengths: [], improvements: [] } },
    }],
    savedReport: async () => ({ summary: 'Good.', strengths: ['A'], improvements: ['B'], created_at: START, share_token: shared ? TOKEN : null }),
    previous: async () => null,
    save: async () => ({ created_at: START }),
    refreshShared: async (id, copy) => { repo.refreshed.push([id, copy]); },
  };
  return repo;
}

test('opening a shared report refreshes the shared copy; an unshared one is not touched', async () => {
  const provider = { summarize: async () => assert.fail('no AI call') };
  const shared = reportRepository({ shared: true });
  const report = await createReportService({ repository: shared, provider, consume: async () => {} })('s1');
  assert.equal(shared.refreshed.length, 1);
  assert.deepEqual(shared.refreshed[0], ['s1', toSharedReport(report)]);

  const unshared = reportRepository({ shared: false });
  await createReportService({ repository: unshared, provider, consume: async () => {} })('s1');
  assert.equal(unshared.refreshed.length, 0);

  // A failed refresh does not break the owner's report.
  const failing = reportRepository({ shared: true });
  failing.refreshShared = async () => { throw new Error('db down'); };
  const still = await createReportService({ repository: failing, provider, consume: async () => {} })('s1');
  assert.equal(still.summary.status, 'ready');
});
