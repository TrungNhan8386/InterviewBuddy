// A real report (GET /api/report/{id} response) built by the real report service from fixed rows,
// so route, PDF and share tests use a response that passes the same validation as production.
import { createReportService } from '../../../lib/report/report-service.mjs';

export const SESSION_ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
export const session = (over = {}) => ({
  id: SESSION_ID, status: 'completed', round_type: 'behavioral', difficulty: 'medium', language: 'vi',
  target_position: 'Thực tập sinh Frontend', duration_minutes: 15,
  started_at: '2026-12-01T03:00:00.000Z', ended_at: '2026-12-01T03:12:30.000Z', ...over,
});
const fb = (score) => ({
  content_score: score, structure_score: score - 1, clarity_score: score, confidence_score: score - 1,
  overall_score: String(score - 0.5), strengths: ['Ví dụ rõ ràng'], improvements: ['Thêm số liệu'],
});
export const questions = () => [
  { id: 'q1', position: 1, kind: 'main', topic: 'Xung đột', content: 'Kể về một lần bất đồng trong nhóm?', created_at: '2026-12-01T03:01:00.000Z',
    answers: { id: 'a1', content: 'Ừm, em lắng nghe rồi cả nhóm thống nhất kế hoạch.', input_mode: 'voice', duration_seconds: '40', word_count: 11, feedbacks: [fb(8)] } },
  { id: 'q2', position: 2, kind: 'follow_up', topic: 'Xung đột', content: 'Kết quả ra sao?', created_at: '2026-12-01T03:03:00.000Z',
    answers: { id: 'a2', content: 'Nhóm nộp đúng hạn.', input_mode: 'text', duration_seconds: null, word_count: 4, feedbacks: [fb(6)] } },
];

/** `createService` lets a test that mocks report-service.mjs pass the real one (vi.importActual). */
export async function buildSampleReport({ summary = true, createService = createReportService } = {}) {
  const getReport = createService({
    repository: {
      session: async () => session(),
      questions: async () => questions(),
      savedReport: async () => (summary
        ? { summary: 'Buổi phỏng vấn tốt.', strengths: ['Có ví dụ'], improvements: ['Tự tin hơn'], share_token: null }
        : { summary: null, strengths: [], improvements: [], share_token: null }),
      previous: async () => null,
      save: async () => ({ created_at: '2026-12-01T03:13:00.000Z' }),
    },
    provider: { summarize: async () => { throw new Error('AI must not be called'); } },
    consume: async () => { throw new Error('AI must not be called'); },
  });
  return getReport(SESSION_ID);
}
