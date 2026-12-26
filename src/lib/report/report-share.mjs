// Share a report by a read-only link (UC-15, SCRUM-251/252) and read it without an
// account (UC-16). Owner: Nhân. Contract: docs/api/SHARE_API_v1.md
//
// Owner side (signed in, RLS): one active link per report, made of 32 random bytes in
// base64url. Creating a link twice returns the same link; stopping sharing clears the token,
// so sharing again makes a new one and the old link never works again.
// Mentor side: the shared copy saved with the link, read by token through the
// get_shared_report() database function. It never calls the AI.
import { randomBytes } from 'node:crypto';

export const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/u;

export class ShareError extends Error {
  constructor(code, status) {
    super(code);
    this.name = 'ShareError';
    // NOT_FOUND | SESSION_NOT_COMPLETED | REPORT_NOT_READY | LINK_NOT_AVAILABLE | SERVER_ERROR
    this.code = code;
    this.status = status;
  }
}

/** 32 random bytes from the OS generator, base64url: 43 characters, 256 bits. */
export function newShareToken() {
  return randomBytes(32).toString('base64url');
}

export function isShareToken(token) {
  return typeof token === 'string' && SHARE_TOKEN_PATTERN.test(token);
}

export function sharePath(token) {
  return `/share/${token}`;
}

const pick = (source, keys) => Object.fromEntries(keys.map((key) => [key, source?.[key] ?? null]));

/**
 * The copy of a report that a mentor may see (UC-16 step 3). Only listed fields are kept, so
 * a field added to the owner's report later is not shared by accident. Left out: the session
 * and answer ids, the target position (taken from the job description), and the trend, which
 * compares with the Candidate's other sessions.
 */
export function toSharedReport(report) {
  return {
    sessionId: 'shared',
    generatedAt: report.generatedAt,
    settings: { ...pick(report.settings, ['type', 'difficulty', 'language', 'durationMinutes']), targetPosition: null },
    overview: {
      ...pick(report.overview, ['overallScore', 'scale', 'mainQuestions', 'followUps', 'answeredQuestions',
        'scoredAnswers', 'startedAt', 'endedAt', 'durationSeconds']),
      trend: null,
    },
    criteria: pick(report.criteria, ['content', 'structure', 'clarity', 'confidence']),
    structureApplies: report.structureApplies === true,
    speaking: {
      ...pick(report.speaking, ['answeredQuestions', 'totalWords', 'avgAnswerWords', 'paceAvailable', 'timedAnswers', 'wordsPerMinute']),
      fillerWords: {
        total: report.speaking?.fillerWords?.total ?? 0,
        per100Words: report.speaking?.fillerWords?.per100Words ?? 0,
        top: (report.speaking?.fillerWords?.top ?? []).map((item) => pick(item, ['word', 'count'])),
      },
    },
    summary: report.summary?.status === 'ready'
      ? { status: 'ready', text: report.summary.text, strengths: [...report.summary.strengths], improvements: [...report.summary.improvements] }
      : { status: 'unavailable', errorCode: report.summary?.errorCode ?? null, text: null, strengths: [], improvements: [] },
    timeline: (report.timeline ?? []).map((item) => ({
      ...pick(item, ['position', 'kind', 'topic', 'question', 'askedAt', 'offsetSeconds', 'answered', 'answerWords',
        'durationSeconds', 'score']),
      answerId: null,
      scores: item.scores ? pick(item.scores, ['content', 'structure', 'clarity', 'confidence']) : null,
    })),
  };
}

const one = (value) => (Array.isArray(value) ? value[0] ?? null : value ?? null);

/** Owner-side database access as the signed-in user (RLS). */
export function createShareRepository(supabase) {
  const check = (result) => {
    if (result.error) throw new ShareError('SERVER_ERROR', 500);
    return result.data;
  };
  return {
    // The session and its report row, or null when the session is not the user's.
    async find(sessionId) {
      const row = check(await supabase.from('interview_sessions')
        .select('id, status, reports (share_token, shared_at)').eq('id', sessionId).maybeSingle());
      return row ? { status: row.status, report: one(row.reports) } : null;
    },
    // Sets the link only when there is none yet, so two quick clicks cannot make two tokens.
    async setLink(sessionId, link) {
      const rows = check(await supabase.from('reports')
        .update({ share_token: link.token, shared_at: link.sharedAt, shared_report: link.report })
        .eq('session_id', sessionId).is('share_token', null).select('share_token, shared_at'));
      return rows?.[0] ?? null;
    },
    async clearLink(sessionId) {
      check(await supabase.from('reports')
        .update({ share_token: null, shared_at: null, shared_report: null }).eq('session_id', sessionId));
    },
  };
}

const linkView = (row) => (row?.share_token
  ? { shared: true, token: row.share_token, url: sharePath(row.share_token), sharedAt: row.shared_at }
  : { shared: false, token: null, url: null, sharedAt: null });

/**
 * Owner actions. getReport is the UC-09 report service as the same user: the report row
 * already exists (the report was opened), so it reuses the saved AI summary and makes no AI call.
 */
export function createShareService({ repository, getReport, newToken = newShareToken, now = () => new Date() }) {
  async function owned(sessionId) {
    const found = await repository.find(sessionId);
    if (!found) throw new ShareError('NOT_FOUND', 404);
    return found;
  }
  return {
    async status(sessionId) {
      return linkView((await owned(sessionId)).report);
    },
    async create(sessionId, { signal } = {}) {
      const found = await owned(sessionId);
      if (found.status !== 'completed') throw new ShareError('SESSION_NOT_COMPLETED', 409);
      if (!found.report) throw new ShareError('REPORT_NOT_READY', 409);
      if (found.report.share_token) return { created: false, link: linkView(found.report) };

      const report = toSharedReport(await getReport(sessionId, { signal }));
      const row = await repository.setLink(sessionId, { token: newToken(), sharedAt: now().toISOString(), report });
      if (row) return { created: true, link: linkView(row) };
      // Another request created the link first: return that one.
      const again = await owned(sessionId);
      if (again.report?.share_token) return { created: false, link: linkView(again.report) };
      throw new ShareError('SERVER_ERROR', 500);
    },
    async revoke(sessionId) {
      const found = await owned(sessionId);
      if (found.report?.share_token) await repository.clearLink(sessionId);
      return linkView(null);
    },
  };
}

/** Mentor side: the shared copy by token, with the anon key (no account). */
export function createSharedReportReader(supabase) {
  return async function readSharedReport(token) {
    // A malformed token can never match: same answer as a revoked link, without a query.
    if (!isShareToken(token)) throw new ShareError('LINK_NOT_AVAILABLE', 404);
    const { data, error } = await supabase.rpc('get_shared_report', { p_token: token });
    if (error) throw new ShareError('SERVER_ERROR', 500);
    const row = one(data);
    if (!row?.report) throw new ShareError('LINK_NOT_AVAILABLE', 404);
    return { sharedAt: row.shared_at, report: row.report };
  };
}
