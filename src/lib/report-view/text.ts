import type { ReportLoadErrorCode } from "./client";
import type { ReportCriterion, ReportResponse, ReportSummaryErrorCode } from "./types";

// UI text of the Report page, in the language of the interview session (like the chat page).

type ReportText = {
  title: string;
  back: string;
  exportPdf: string;
  exportingPdf: string;
  share: string;
  soon: string;
  types: Record<ReportResponse["settings"]["type"], string>;
  difficulties: Record<ReportResponse["settings"]["difficulty"], string>;
  overall: string;
  outOf: (scale: number) => string;
  trendUp: (change: string) => string;
  trendDown: (change: string) => string;
  trendSame: string;
  trendNone: string;
  interviewType: string;
  duration: string;
  durationOf: (minutes: number) => string;
  answered: string;
  answeredDetail: (main: number, followUps: number) => string;
  criteriaTitle: string;
  criteria: Record<ReportCriterion, string>;
  criteriaHint: Record<ReportCriterion, string>;
  structureHidden: string;
  confidenceNote: string;
  summaryTitle: string;
  strengths: string;
  improvements: string;
  summaryUnavailable: string;
  summaryErrors: Partial<Record<ReportSummaryErrorCode, string>>;
  retry: string;
  speakingTitle: string;
  fillers: string;
  fillersPer100: (value: number) => string;
  fillersNone: string;
  pace: string;
  paceUnit: string;
  paceFrom: (n: number) => string;
  paceNone: string;
  avgLength: string;
  wordsUnit: string;
  timelineTitle: string;
  kind: Record<"main" | "follow_up" | "practice", string>;
  notAnswered: string;
  words: (n: number) => string;
  spoke: (seconds: string) => string;
  noScore: string;
  aiNotice: string;
};

export const REPORT_TEXT: Record<"vi" | "en", ReportText> = {
  vi: {
    title: "Báo cáo kết quả phỏng vấn",
    back: "Về Dashboard",
    exportPdf: "Xuất PDF",
    exportingPdf: "Đang tạo PDF…",
    share: "Chia sẻ báo cáo",
    soon: "Sắp có",
    types: { hr: "Phỏng vấn HR", technical: "Phỏng vấn kỹ thuật", behavioral: "Phỏng vấn hành vi" },
    difficulties: { easy: "Dễ", medium: "Trung bình", hard: "Khó" },
    overall: "Điểm tổng",
    outOf: (scale) => `/ ${scale}`,
    trendUp: (c) => `Tăng ${c} điểm so với buổi trước`,
    trendDown: (c) => `Giảm ${c} điểm so với buổi trước`,
    trendSame: "Bằng buổi trước",
    trendNone: "Buổi đầu tiên, chưa có buổi để so sánh",
    interviewType: "Loại phỏng vấn",
    duration: "Thời lượng",
    durationOf: (m) => `trên ${m} phút`,
    answered: "Câu đã trả lời",
    answeredDetail: (main, f) => `trên ${main + f} câu đã hỏi (${main} câu chính, ${f} câu đào sâu)`,
    criteriaTitle: "Điểm theo tiêu chí",
    criteria: { content: "Nội dung", structure: "Cấu trúc STAR", clarity: "Rõ ràng", confidence: "Tự tin" },
    criteriaHint: {
      content: "Đúng và đủ ý",
      structure: "Tình huống, nhiệm vụ, hành động, kết quả",
      clarity: "Dễ hiểu, mạch lạc",
      confidence: "Ước lượng từ câu chữ",
    },
    structureHidden: "Cấu trúc STAR chỉ chấm cho phỏng vấn hành vi, nên không có ở buổi này.",
    confidenceNote: "Điểm Tự tin được ước lượng từ câu chữ của bạn, không đo từ giọng nói.",
    summaryTitle: "Nhận xét chung",
    strengths: "Điểm mạnh",
    improvements: "Cần cải thiện",
    summaryUnavailable: "Chưa tạo được nhận xét chung. Điểm số bên dưới vẫn chính xác.",
    summaryErrors: {
      AI_DAILY_LIMIT: "Bạn đã dùng hết lượt AI hôm nay. Hãy thử lại sau 0:00 giờ Việt Nam.",
      AI_RATE_LIMITED: "AI đang bận. Hãy chờ một lát rồi thử lại.",
      AI_TIMEOUT: "AI phản hồi quá lâu. Hãy thử lại.",
      AI_UNAVAILABLE: "Không kết nối được AI. Hãy thử lại.",
    },
    retry: "Thử lại",
    speakingTitle: "Chỉ số khi nói",
    fillers: "Từ ngập ngừng",
    fillersPer100: (v) => `${v} từ trên 100 từ`,
    fillersNone: "Không có từ ngập ngừng",
    pace: "Tốc độ nói",
    paceUnit: "từ/phút",
    paceFrom: (n) => `Tính từ ${n} câu trả lời bằng giọng nói`,
    paceNone: "Không có: các câu đều được gõ. Trả lời bằng giọng nói để đo tốc độ nói.",
    avgLength: "Độ dài trung bình",
    wordsUnit: "từ/câu",
    timelineTitle: "Diễn biến buổi phỏng vấn",
    kind: { main: "Câu chính", follow_up: "Câu đào sâu", practice: "Luyện tập" },
    notAnswered: "Chưa trả lời",
    words: (n) => `${n} từ`,
    spoke: (s) => `nói ${s}`,
    noScore: "Chưa chấm",
    aiNotice: "Điểm và nhận xét do AI tạo, chỉ để luyện tập và có thể sai.",
  },
  en: {
    title: "Interview results report",
    back: "Back to Dashboard",
    exportPdf: "Export PDF",
    exportingPdf: "Creating PDF…",
    share: "Share report",
    soon: "Coming soon",
    types: { hr: "HR interview", technical: "Technical interview", behavioral: "Behavioral interview" },
    difficulties: { easy: "Easy", medium: "Medium", hard: "Hard" },
    overall: "Overall score",
    outOf: (scale) => `/ ${scale}`,
    trendUp: (c) => `Up ${c} from the previous session`,
    trendDown: (c) => `Down ${c} from the previous session`,
    trendSame: "Same as the previous session",
    trendNone: "First session, nothing to compare yet",
    interviewType: "Interview type",
    duration: "Duration",
    durationOf: (m) => `of ${m} min`,
    answered: "Questions answered",
    answeredDetail: (main, f) => `of ${main + f} questions asked (${main} main, ${f} follow-up)`,
    criteriaTitle: "Score by criterion",
    criteria: { content: "Content", structure: "STAR structure", clarity: "Clarity", confidence: "Confidence" },
    criteriaHint: {
      content: "Correct and complete",
      structure: "Situation, task, action, result",
      clarity: "Easy to follow",
      confidence: "Estimated from your words",
    },
    structureHidden: "STAR structure is scored only in behavioral interviews, so it is not shown for this session.",
    confidenceNote: "Confidence is estimated from your words, not measured from your voice.",
    summaryTitle: "Summary",
    strengths: "Strengths",
    improvements: "Areas to improve",
    summaryUnavailable: "The summary could not be created yet. The scores below are still correct.",
    summaryErrors: {
      AI_DAILY_LIMIT: "You have used today's AI allowance. Try again after 00:00 Vietnam time.",
      AI_RATE_LIMITED: "The AI is busy. Wait a moment and try again.",
      AI_TIMEOUT: "The AI took too long. Please try again.",
      AI_UNAVAILABLE: "Could not reach the AI. Please try again.",
    },
    retry: "Try again",
    speakingTitle: "Speaking indicators",
    fillers: "Filler words",
    fillersPer100: (v) => `${v} per 100 words`,
    fillersNone: "No filler words",
    pace: "Speaking pace",
    paceUnit: "words/min",
    paceFrom: (n) => `From ${n} voice answer(s)`,
    paceNone: "Not available: every answer was typed. Answer by voice to measure your pace.",
    avgLength: "Average length",
    wordsUnit: "words/answer",
    timelineTitle: "Session timeline",
    kind: { main: "Main question", follow_up: "Follow-up", practice: "Practice" },
    notAnswered: "Not answered",
    words: (n) => `${n} words`,
    spoke: (s) => `spoke ${s}`,
    noScore: "Not scored",
    aiNotice: "Scores and feedback are generated by AI for practice only and may be wrong.",
  },
};

// Loading and error states of the Report page, and the saved-feedback view opened from the timeline
// (SCRUM-226). The interview language is only known once the session has loaded, so the page starts in
// Vietnamese (like the rest of the workspace) and switches to the session language when it can read it.
type StateText = {
  loading: string;
  retrying: string;
  retryFailed: string;
  retry: string;
  // Export PDF failed (UC-14, SCRUM-249): the report stays on the screen.
  pdfFailed: Record<ReportLoadErrorCode, string>;
  toDashboard: string;
  toLogin: string;
  toInterview: string;
  errors: Record<
    "UNAUTHORIZED" | "NOT_FOUND" | "SESSION_NOT_COMPLETED" | "NO_SCORED_ANSWERS" | "SERVER_ERROR" | "NETWORK" | "INVALID_RESPONSE",
    { title: string; body: string }
  >;
  // Saved feedback of one answer (UC-09 step 7, UC-08).
  openFeedback: (position: number) => string;
  viewFeedback: string;
  backToReport: string;
  loadingFeedback: string;
  noFeedbackTitle: string;
  noFeedbackBody: string;
  generatingTitle: string;
  generatingBody: string;
  feedbackErrorTitle: string;
  feedbackErrorBody: string;
  answerNotFound: string;
};

export const REPORT_STATE_TEXT: Record<"vi" | "en", StateText> = {
  vi: {
    loading: "Đang tải báo cáo…",
    retrying: "Đang thử lại phần tóm tắt…",
    retryFailed: "Chưa thử lại được phần tóm tắt. Các điểm số bên dưới vẫn đúng. Hãy thử lại sau.",
    retry: "Thử lại",
    pdfFailed: {
      UNAUTHORIZED: "Bạn chưa đăng nhập, nên chưa xuất được PDF. Hãy đăng nhập lại.",
      NOT_FOUND: "Không tìm thấy báo cáo để xuất PDF.",
      SESSION_NOT_COMPLETED: "Buổi phỏng vấn chưa kết thúc, nên chưa xuất được PDF.",
      NO_SCORED_ANSWERS: "Chưa có câu trả lời nào được chấm điểm, nên chưa xuất được PDF. Hãy thử lại sau.",
      SERVER_ERROR: "Chưa tạo được PDF. Báo cáo trên màn hình không bị ảnh hưởng, hãy thử lại.",
      NETWORK: "Không kết nối được máy chủ để tạo PDF. Kiểm tra mạng rồi thử lại.",
      INVALID_RESPONSE: "Tệp PDF nhận về không hợp lệ. Hãy thử lại.",
    },
    toDashboard: "Về Dashboard",
    toLogin: "Đăng nhập",
    toInterview: "Quay lại buổi phỏng vấn",
    errors: {
      UNAUTHORIZED: { title: "Bạn chưa đăng nhập", body: "Hãy đăng nhập để xem báo cáo của mình." },
      NOT_FOUND: { title: "Không tìm thấy báo cáo", body: "Báo cáo này không tồn tại hoặc không thuộc tài khoản của bạn." },
      SESSION_NOT_COMPLETED: { title: "Buổi phỏng vấn chưa kết thúc", body: "Hãy kết thúc buổi phỏng vấn để xem báo cáo." },
      NO_SCORED_ANSWERS: { title: "Báo cáo chưa sẵn sàng", body: "Chưa có câu trả lời nào được chấm điểm. Hãy đợi một lát rồi thử lại." },
      SERVER_ERROR: { title: "Không tải được báo cáo", body: "Máy chủ gặp lỗi. Hãy thử lại." },
      NETWORK: { title: "Không tải được báo cáo", body: "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại." },
      INVALID_RESPONSE: { title: "Không tải được báo cáo", body: "Dữ liệu báo cáo không đúng định dạng. Hãy thử lại." },
    },
    openFeedback: (n) => `Xem nhận xét câu ${n}`,
    viewFeedback: "Xem nhận xét",
    backToReport: "Quay lại báo cáo",
    loadingFeedback: "Đang tải nhận xét đã lưu…",
    noFeedbackTitle: "Câu này chưa có nhận xét",
    noFeedbackBody: "Câu trả lời đã được lưu nhưng chưa được chấm điểm, nên không có nhận xét để xem.",
    generatingTitle: "Nhận xét đang được tạo",
    generatingBody: "Hãy đợi một lát rồi thử lại.",
    feedbackErrorTitle: "Không tải được nhận xét",
    feedbackErrorBody: "Đã có lỗi khi tải nhận xét đã lưu. Hãy thử lại.",
    answerNotFound: "Không tìm thấy câu trả lời này trong buổi phỏng vấn.",
  },
  en: {
    loading: "Loading the report…",
    retrying: "Trying the summary again…",
    retryFailed: "The summary could not be created again. The scores below are still correct. Please try later.",
    retry: "Try again",
    pdfFailed: {
      UNAUTHORIZED: "You are not logged in, so the PDF could not be exported. Please log in again.",
      NOT_FOUND: "The report to export was not found.",
      SESSION_NOT_COMPLETED: "The interview has not ended, so the PDF could not be exported.",
      NO_SCORED_ANSWERS: "No answer has been scored yet, so the PDF could not be exported. Please try later.",
      SERVER_ERROR: "The PDF could not be created. The report on the screen is not affected; please try again.",
      NETWORK: "Could not reach the server to create the PDF. Check your connection and try again.",
      INVALID_RESPONSE: "The PDF file received is not valid. Please try again.",
    },
    toDashboard: "Back to Dashboard",
    toLogin: "Log in",
    toInterview: "Back to the interview",
    errors: {
      UNAUTHORIZED: { title: "You are not logged in", body: "Log in to see your report." },
      NOT_FOUND: { title: "Report not found", body: "This report does not exist or does not belong to your account." },
      SESSION_NOT_COMPLETED: { title: "The interview has not ended", body: "End the interview to see its report." },
      NO_SCORED_ANSWERS: { title: "The report is not ready", body: "No answer has been scored yet. Wait a moment and try again." },
      SERVER_ERROR: { title: "Could not load the report", body: "The server had an error. Please try again." },
      NETWORK: { title: "Could not load the report", body: "Could not reach the server. Check your connection and try again." },
      INVALID_RESPONSE: { title: "Could not load the report", body: "The report data is not in the expected format. Please try again." },
    },
    openFeedback: (n) => `View the feedback of question ${n}`,
    viewFeedback: "View feedback",
    backToReport: "Back to Report",
    loadingFeedback: "Loading the saved feedback…",
    noFeedbackTitle: "No feedback for this answer",
    noFeedbackBody: "The answer was saved but has not been scored, so there is no feedback to show.",
    generatingTitle: "The feedback is being created",
    generatingBody: "Wait a moment and try again.",
    feedbackErrorTitle: "Could not load the feedback",
    feedbackErrorBody: "Something went wrong while loading the saved feedback. Please try again.",
    answerNotFound: "This answer was not found in the interview.",
  },
};

// Shown above a sample report (?demo=…); design review only, so Vietnamese like the workspace.
export const REPORT_SAMPLE_NOTE =
  "Dữ liệu mẫu (?demo=…): các con số dưới đây không phải kết quả thật của bạn. Bỏ ?demo=… để xem báo cáo thật.";
