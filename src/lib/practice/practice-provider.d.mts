export class PracticeAiError extends Error {
  code: string;
}
export function buildPracticeRequest(input: unknown): Record<string, unknown>;
export function buildSimilarRequest(input: unknown): Record<string, unknown>;
export function createPracticeProvider(options?: {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): {
  model: string;
  generate(input: unknown, options?: { signal?: AbortSignal }): Promise<unknown>;
  similar(input: unknown, options?: { signal?: AbortSignal }): Promise<{ question: string; tip: string | null }>;
};
