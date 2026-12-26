// Text of the shared report page (UC-16). Owner: Khang. SCRUM-240.
// The report itself follows the interview language; the frame text follows it too.
export const SHARED_TEXT = {
  vi: {
    badge: "Báo cáo được chia sẻ · Chỉ xem",
    notice:
      "Đây là báo cáo một ứng viên chia sẻ với bạn qua đường link. Bạn chỉ xem được, không sửa được. Nhận xét và điểm do AI tạo ra để luyện tập và có thể chưa chính xác.",
    sharedAt: (date: string) => `Chia sẻ lúc ${date}`,
    sample: "Dữ liệu mẫu để xem giao diện (chưa nối API chia sẻ).",
    loading: "Đang mở báo cáo được chia sẻ…",
    unavailableTitle: "Đường link này không còn dùng được",
    unavailableHint: "Link đã bị ứng viên thu hồi hoặc không đúng. Hãy nhờ ứng viên gửi link mới.",
    errorTitle: "Chưa mở được báo cáo",
    errorHint: "Dịch vụ đang tạm thời không phản hồi. Hãy thử lại sau ít phút.",
    retry: "Thử lại",
    footer: "InterviewBuddy – luyện phỏng vấn với AI",
  },
  en: {
    badge: "Shared report · Read only",
    notice:
      "A candidate shared this report with you by link. You can read it but not change it. The feedback and scores were written by an AI for practice and may be wrong.",
    sharedAt: (date: string) => `Shared on ${date}`,
    sample: "Sample data to preview the page (share API not connected yet).",
    loading: "Opening the shared report…",
    unavailableTitle: "This link is no longer available",
    unavailableHint: "The candidate revoked the link or it is not correct. Please ask the candidate for a new link.",
    errorTitle: "The report could not be opened",
    errorHint: "The service is not responding right now. Please try again in a few minutes.",
    retry: "Try again",
    footer: "InterviewBuddy – AI mock interview practice",
  },
} as const;
