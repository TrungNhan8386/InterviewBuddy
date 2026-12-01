import type { PlanErrorCode } from "./client";
import type { PlanCriterion } from "./types";

// UI text of the Practice Plan page (Vietnamese, like the other workspace pages).

export const PLAN_TEXT = {
  title: "Kế hoạch luyện tập",
  subtitle: (role: string, interviewDate: string, daysLeft: number) =>
    `${role} · phỏng vấn ngày ${interviewDate} (${daysLeft <= 0 ? "hôm nay" : `còn ${daysLeft} ngày`})`,
  sampleNote:
    "Dữ liệu mẫu: trang này chưa nối với dịch vụ tạo kế hoạch. Các nhiệm vụ dưới đây chỉ để xem bố cục.",
  interviewDateLabel: "Ngày phỏng vấn thật",
  generate: "Tạo kế hoạch",
  generating: "Đang tạo kế hoạch… việc này có thể mất vài chục giây.",
  loading: "Đang tải kế hoạch…",
  retry: "Thử lại",
  toLogin: "Đăng nhập",
  generateSoon: "Việc tạo kế hoạch bằng AI sẽ có ở bước sau. Hiện bạn chỉ xem bố cục với dữ liệu mẫu.",
  dateRequired: "Hãy chọn ngày phỏng vấn.",
  datePast: "Ngày phỏng vấn phải là hôm nay hoặc sau đó.",
  emptyTitle: "Bạn chưa có kế hoạch luyện tập",
  emptyBody: "Chọn ngày phỏng vấn thật để tạo kế hoạch theo từng ngày.",
  generalNote:
    "Bạn chưa có báo cáo nào, nên đây là kế hoạch chung theo vị trí mục tiêu. Hãy làm một buổi phỏng vấn thử để kế hoạch bám sát điểm yếu của bạn.",
  startInterview: "Làm phỏng vấn thử",
  progress: (done: number, total: number) => `Đã xong ${done}/${total} nhiệm vụ`,
  weakTitle: "Tập trung vào",
  today: "Hôm nay",
  missed: "Chưa làm",
  done: "Đã xong",
  markDone: (task: string) => `Đánh dấu đã xong: ${task}`,
  addToCalendar: "Thêm vào lịch",
  soon: "Sắp có",
  general: {
    title: "Bạn chưa có báo cáo nào được chấm điểm",
    body: "Bạn có thể tạo kế hoạch chung theo vị trí mục tiêu, hoặc làm một buổi phỏng vấn thử trước để kế hoạch bám sát điểm yếu của bạn.",
    positionLabel: "Vị trí mục tiêu",
    positionRequired: "Hãy nhập vị trí mục tiêu.",
    confirm: "Tạo kế hoạch chung",
    cancel: "Để sau",
  },
  errors: {
    UNAUTHORIZED: { title: "Bạn chưa đăng nhập", body: "Hãy đăng nhập để xem và tạo kế hoạch luyện tập." },
    BAD_INPUT: { title: "Thông tin chưa hợp lệ", body: "Kiểm tra ngày phỏng vấn rồi thử lại. Kế hoạch hiện tại vẫn được giữ." },
    PLAN_HORIZON_EXCEEDED: { title: "Ngày phỏng vấn quá xa", body: "Kế hoạch hỗ trợ tối đa 30 ngày, tính cả hôm nay. Hãy chọn ngày gần hơn." },
    GENERAL_PLAN_CONFIRMATION: { title: "Chưa có báo cáo nào được chấm điểm", body: "Hãy xác nhận kế hoạch chung hoặc làm một buổi phỏng vấn thử." },
    NOT_FOUND: { title: "Không tìm thấy buổi phỏng vấn", body: "Hãy làm một buổi phỏng vấn thử rồi tạo lại kế hoạch." },
    GENERATION_IN_PROGRESS: { title: "Kế hoạch đang được tạo", body: "Hãy đợi một lát, kế hoạch sẽ hiện khi xong." },
    PLAN_DAILY_LIMIT: { title: "Đã hết lượt tạo kế hoạch hôm nay", body: "Bạn có thể tạo lại sau 00:00 giờ Việt Nam." },
    AI_DAILY_LIMIT: { title: "Đã hết lượt dùng AI hôm nay", body: "Giới hạn được đặt lại lúc 00:00 giờ Việt Nam." },
    AI_RATE_LIMITED: { title: "AI đang bận", body: "Hãy đợi một lát rồi thử lại." },
    INVALID_OUTPUT: { title: "Chưa tạo được kế hoạch", body: "AI trả về kết quả không hợp lệ. Kế hoạch cũ vẫn được giữ, hãy thử lại." },
    AI_UNAVAILABLE: { title: "Chưa tạo được kế hoạch", body: "Dịch vụ AI chưa sẵn sàng. Kế hoạch cũ vẫn được giữ, hãy thử lại sau." },
    AI_TIMEOUT: { title: "Chưa tạo được kế hoạch", body: "AI phản hồi quá lâu. Kế hoạch cũ vẫn được giữ, hãy thử lại." },
    DATABASE_NOT_READY: { title: "Chưa dùng được kế hoạch luyện tập", body: "Cơ sở dữ liệu chưa sẵn sàng. Hãy báo cho nhóm phát triển." },
    SERVER_ERROR: { title: "Máy chủ gặp lỗi", body: "Hãy thử lại. Kế hoạch cũ vẫn được giữ." },
    LEASE_LOST: { title: "Máy chủ gặp lỗi", body: "Hãy thử lại. Kế hoạch cũ vẫn được giữ." },
    NETWORK: { title: "Không kết nối được máy chủ", body: "Kiểm tra mạng rồi thử lại." },
    INVALID_RESPONSE: { title: "Dữ liệu kế hoạch không đúng định dạng", body: "Hãy thử lại." },
  } satisfies Record<PlanErrorCode, { title: string; body: string }>,
  criteria: {
    content: "Nội dung",
    structure: "Cấu trúc STAR",
    clarity: "Độ rõ ràng",
    confidence: "Tự tin",
  } satisfies Record<PlanCriterion, string>,
};
