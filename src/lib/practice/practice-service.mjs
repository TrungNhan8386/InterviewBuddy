// /api/practice/generate and /api/practice/start (UC-10, SCRUM-178, SCRUM-204).
// Everything runs as the signed-in user (RLS). Scores are taken from the same
// code as the report (buildReport), so the page and the practice set agree.
// One set per session: a saved set is returned again without an AI call
// (UC-10 alternative flow 1). Contract: docs/api/PRACTICE_API_v1.md
import { AiLimitError } from '../ai/daily-limit.mjs';
import { buildReport } from '../report/report-builder.mjs';
import {
  SIMILAR_PROMPT_VERSION, buildPracticeInput, buildSimilarInput, pickWeakCriteria, pickWeakestOfAnswer, toPracticeResponse, toPracticeRows,
} from './practice-builder.mjs';
import { PracticeAiError } from './practice-provider.mjs';

export const PRACTICE_ERROR_STATUS = {
  BAD_INPUT: 400,
  UNAUTHORIZED: 401,
  NOT_FOUND: 404,
  SESSION_NOT_COMPLETED: 409,
  NOT_ENOUGH_SCORES: 409,
  AI_DAILY_LIMIT: 429,
  AI_RATE_LIMITED: 503,
  AI_UNAVAILABLE: 503,
  AI_TIMEOUT: 503,
  AI_CONTENT_BLOCKED: 502,
  INVALID_OUTPUT: 502,
  AI_NOT_CONFIGURED: 500,
  AI_CONFIGURATION_ERROR: 500,
  DATABASE_NOT_READY: 503,
  SERVER_ERROR: 500,
};

export class PracticeError extends Error {
  constructor(code, details = null) {
    super(code);
    this.name = 'PracticeError';
    this.code = code;
    this.status = PRACTICE_ERROR_STATUS[code] ?? 500;
    this.details = details; // { resetAt } for AI_DAILY_LIMIT
  }
}

const SESSION_COLUMNS = 'id, status, round_type, difficulty, language, target_position, started_at, ended_at';
const QUESTION_COLUMNS = 'id, position, kind, topic, content, created_at, '
  + 'answers (id, content, input_mode, duration_seconds, word_count, created_at, '
  + 'feedbacks (content_score, structure_score, clarity_score, confidence_score, overall_score, strengths, improvements))';
const ANSWER_COLUMNS = 'id, question_id, '
  + 'questions (id, session_id, position, kind, topic, content), '
  + 'feedbacks (content_score, structure_score, clarity_score, confidence_score, overall_score, improvements)';
const PRACTICE_COLUMNS = 'id, criterion, criterion_score, position, content, tip, language, practice_session_id, created_at';

// The migration 20261124000000_practice_questions.sql has not been applied yet.
const MISSING = new Set(['42P01', 'PGRST205', '42883', 'PGRST202', '42703']);

/** Supabase access as the signed-in user. Every query is limited by RLS. */
export function createPracticeRepository(supabase) {
  const check = (result) => {
    if (result.error) {
      if (MISSING.has(result.error.code)) throw new PracticeError('DATABASE_NOT_READY');
      throw Object.assign(new PracticeError('SERVER_ERROR'), { dbCode: result.error.code });
    }
    return result.data;
  };
  return {
    async session(id) {
      return check(await supabase.from('interview_sessions').select(SESSION_COLUMNS).eq('id', id).maybeSingle());
    },
    async questions(id) {
      return check(await supabase.from('questions').select(QUESTION_COLUMNS).eq('session_id', id).order('position'));
    },
    // Only the targeted set of the report, never the "Practice Similar Question" items.
    async saved(id) {
      const rows = () => supabase.from('practice_questions').select(PRACTICE_COLUMNS).eq('session_id', id);
      let result = await rows().is('source_answer_id', null).order('position');
      // Before migration 20261202000000 the column does not exist and every row belongs to the set.
      if (result.error?.code === '42703') result = await rows().order('position');
      return check(result);
    },
    /** The answer with its question and feedback scores, or null (RLS: own answers only). */
    async answer(answerId) {
      return check(await supabase.from('answers').select(ANSWER_COLUMNS).eq('id', answerId).maybeSingle());
    },
    /** The similar question already saved for this answer, or null. */
    async similarFor(answerId) {
      return check(await supabase.from('practice_questions').select(PRACTICE_COLUMNS)
        .eq('source_answer_id', answerId).maybeSingle());
    },
    /** Saves one similar question. Returns null if another request saved one first. */
    async insertSimilar(row) {
      const result = await supabase.from('practice_questions').insert(row).select(PRACTICE_COLUMNS).single();
      if (result.error?.code === '23505') return null;
      return check(result);
    },
    /** Inserts the whole set in one statement. Returns null if another request saved a set first. */
    async insert(rows) {
      const result = await supabase.from('practice_questions').insert(rows).select(PRACTICE_COLUMNS);
      if (result.error?.code === '23505') return null;
      return check(result);
    },
    // mode 'single': only this question (UC10-02). mode 'all': every saved question
    // of the report in list order, starting with this one (UC10-03).
    async start(practiceQuestionId, mode = 'single') {
      const args = { p_practice_question_id: practiceQuestionId };
      if (mode !== 'single') args.p_mode = mode;
      const data = check(await supabase.rpc('start_practice_session', args));
      if (!data || typeof data !== 'object') throw new PracticeError('SERVER_ERROR');
      if (data.error) {
        throw new PracticeError(data.error === 'NOT_FOUND' ? 'NOT_FOUND' : data.error === 'BAD_INPUT' ? 'BAD_INPUT' : 'SERVER_ERROR');
      }
      return { sessionId: data.sessionId, resumed: Boolean(data.resumed) };
    },
  };
}

const one = (value) => (Array.isArray(value) ? value[0] ?? null : value ?? null);

export function createPracticeService({ repository, provider, consume }) {
  async function completedSession(sessionId) {
    const session = await repository.session(sessionId);
    if (!session) throw new PracticeError('NOT_FOUND');
    if (session.status !== 'completed') throw new PracticeError('SESSION_NOT_COMPLETED');
    return session;
  }

  /** GET: the saved set, or state "not_generated". Never calls the AI. */
  async function read(sessionId) {
    await completedSession(sessionId);
    const rows = await repository.saved(sessionId);
    if (!rows?.length) return { sessionId, state: 'not_generated', groups: [] };
    return toPracticeResponse(sessionId, rows, { state: 'ready', alreadySaved: true });
  }

  /** POST: return the saved set, or generate, save and return a new one. */
  async function generate(sessionId, { signal } = {}) {
    const session = await completedSession(sessionId);
    const saved = await repository.saved(sessionId);
    if (saved?.length) return toPracticeResponse(sessionId, saved, { state: 'ready', alreadySaved: true });

    const questions = (await repository.questions(sessionId)) ?? [];
    let report;
    try {
      report = buildReport(session, questions, null);
    } catch (error) {
      if (error.code === 'NO_SCORED_ANSWERS') throw new PracticeError('NOT_ENOUGH_SCORES');
      throw error;
    }
    const focus = pickWeakCriteria(report.criteria);
    if (!focus.length) throw new PracticeError('NOT_ENOUGH_SCORES');

    const input = buildPracticeInput(session, focus, questions);
    await consumeAiCall();
    let groups;
    try {
      groups = await provider.generate(input, { signal });
    } catch (error) {
      if (error instanceof PracticeAiError) throw new PracticeError(error.code);
      throw new PracticeError('AI_UNAVAILABLE');
    }

    const rows = toPracticeRows(sessionId, input.language, focus, groups, { model: provider.model });
    const inserted = await repository.insert(rows);
    // Another tab saved a set at the same time: show that one (UC-10 AF1).
    const final = inserted ?? (await repository.saved(sessionId));
    return toPracticeResponse(sessionId, final ?? [], { state: 'ready', alreadySaved: !inserted });
  }

  async function start(practiceQuestionId, mode = 'single') {
    return repository.start(practiceQuestionId, mode);
  }

  async function consumeAiCall() {
    try {
      await consume();
    } catch (error) {
      if (error instanceof AiLimitError && error.code === 'AI_DAILY_LIMIT') {
        throw new PracticeError('AI_DAILY_LIMIT', { resetAt: error.usage?.resetAt ?? null });
      }
      if (error instanceof AiLimitError && error.code === 'DATABASE_NOT_READY') throw new PracticeError('DATABASE_NOT_READY');
      throw new PracticeError('AI_UNAVAILABLE');
    }
  }

  /**
   * "Practice Similar Question" (UC-08 AF3 / UC-10 AF7, SCRUM-261): one similar
   * question for the weakest criterion of this answer, opened as a "single"
   * practice session. The same answer reuses its saved question (no AI call).
   * The original interview, answer and feedback are never changed.
   */
  async function similar(answerId, { signal } = {}) {
    const row = await repository.answer(answerId);
    const question = one(row?.questions);
    if (!row || !question) throw new PracticeError('NOT_FOUND');

    const existing = await repository.similarFor(answerId);
    if (existing) return { ...(await repository.start(existing.id, 'single')), practiceQuestionId: existing.id };

    const feedback = one(row.feedbacks);
    const focus = pickWeakestOfAnswer(feedback);
    if (!focus) throw new PracticeError('NOT_ENOUGH_SCORES');
    const session = await repository.session(question.session_id);
    if (!session) throw new PracticeError('NOT_FOUND');
    const asked = ((await repository.questions(question.session_id)) ?? [])
      .sort((a, b) => a.position - b.position).map((q) => q.content);
    const input = buildSimilarInput(session, question, focus, feedback, asked);

    await consumeAiCall();
    let item;
    try {
      item = await provider.similar(input, { signal });
    } catch (error) {
      if (error instanceof PracticeAiError) throw new PracticeError(error.code);
      throw new PracticeError('AI_UNAVAILABLE');
    }

    const saved = await repository.insertSimilar({
      session_id: question.session_id,
      source_answer_id: answerId,
      criterion: focus.criterion,
      criterion_score: focus.score,
      position: 1,
      content: item.question,
      tip: item.tip,
      language: input.language,
      model: provider.model ?? null,
      prompt_version: SIMILAR_PROMPT_VERSION,
    }) ?? (await repository.similarFor(answerId)); // another tab saved one at the same time
    if (!saved) throw new PracticeError('SERVER_ERROR');
    return { ...(await repository.start(saved.id, 'single')), practiceQuestionId: saved.id };
  }

  return { read, generate, start, similar };
}
