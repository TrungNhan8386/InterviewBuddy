import { AiLimitError } from '../ai/daily-limit.mjs';
import { FeedbackError, validateFeedback, validateFeedbackContext, validateFeedbackRequest } from './contract.mjs';
import { FEEDBACK_PROMPT_VERSION } from './provider.mjs';

export function createFeedbackService({
  repository, provider, consume, timeoutMs = 10000,
  attemptTimeoutMs,
}) {
  return {
    async read(body) { return repository.read(validateFeedbackRequest(body).answerId); },
    async evaluate(body, { signal, trace = () => {} } = {}) {
      const { answerId } = validateFeedbackRequest(body);
      if (signal?.aborted) throw new FeedbackError('REQUEST_CANCELLED', 408);
      const claim = await repository.claim(answerId);
      if (claim.kind === 'ready') return claim.response;
      if (claim.kind === 'busy') throw new FeedbackError('GENERATION_IN_PROGRESS', 409);
      if (claim.kind !== 'claimed' || !claim.token) throw new FeedbackError('SERVER_ERROR', 500);
      let release = true;
      try {
        if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 45000) throw new FeedbackError('AI_CONFIGURATION_ERROR', 503);
        if (attemptTimeoutMs !== undefined && (!Number.isInteger(attemptTimeoutMs) || attemptTimeoutMs < 100 || attemptTimeoutMs >= timeoutMs)) throw new FeedbackError('AI_CONFIGURATION_ERROR', 503);
        const timeout = AbortSignal.timeout(timeoutMs);
        const lifetime = signal ? AbortSignal.any([signal, timeout]) : timeout;
        const interruption = attemptTimeout => signal?.aborted
          ? new FeedbackError('REQUEST_CANCELLED', 408)
          : timeout.aborted || attemptTimeout?.aborted ? new FeedbackError('AI_TIMEOUT', 504) : null;
        const context = validateFeedbackContext(claim.context);
        let feedback; let repairReason;
        for (let attempt = 0; attempt < 2; attempt++) {
          if (lifetime.aborted) throw interruption();
          try {
            await consume();
          } catch (error) {
            if (error instanceof AiLimitError) throw new FeedbackError(error.code, error.code === 'AI_DAILY_LIMIT' ? 429 : error.code === 'DATABASE_NOT_READY' ? 503 : 500);
            throw error;
          }
          if (lifetime.aborted) throw interruption();
          // A timed-out attempt must not poison the retry's signal. The total
          // budget and caller cancellation still apply to both attempts.
          // Preserve the full shared deadline unless a shorter attempt budget
          // was explicitly configured. Do not cancel a valid late response.
          const attemptTimeout = attemptTimeoutMs === undefined ? undefined : AbortSignal.timeout(attemptTimeoutMs);
          const attemptSignal = AbortSignal.any(attemptTimeout ? [lifetime, attemptTimeout] : [lifetime]);
          try {
            const output = await provider.generate(context, { signal: attemptSignal, repairReason });
            if (attemptSignal.aborted) throw interruption(attemptTimeout);
            feedback = validateFeedback(output, context);
            trace('validated', attempt + 1); break;
          } catch (error) {
            const failure = interruption(attemptTimeout) ?? error;
            const code = failure instanceof FeedbackError ? failure.code : 'SERVER_ERROR';
            trace('attempt_failed', attempt + 1, code);
            if (attempt !== 0 || lifetime.aborted || !['INVALID_OUTPUT', 'AI_UNAVAILABLE', 'AI_TIMEOUT'].includes(code)) throw failure;
            repairReason = code === 'AI_TIMEOUT' ? undefined : code;
          }
        }
        if (lifetime.aborted) throw interruption();
        // A lost DB acknowledgement may hide a successful commit. Replay first;
        // never release the reservation and immediately bill a second generation.
        release = false;
        return await repository.finish(answerId, claim.token, feedback, {
          model: provider.model, promptVersion: FEEDBACK_PROMPT_VERSION,
        });
      } finally {
        if (release) await repository.release(answerId, claim.token).catch(() => {});
      }
    },
  };
}
