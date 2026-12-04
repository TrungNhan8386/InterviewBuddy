# Kiểm tra và khắc phục feedback — SCRUM-254, SCRUM-262

Người thực hiện: LGHung. Ngày kiểm tra: 04/12/2026.

Đã fetch `origin --prune`; nền kiểm tra là `origin/main` tại `638185317a78de24f754a7115786c429475c0fb0`. Thay đổi nằm trên nhánh local `fix/scrum254-262-feedback-hung`, checkout `review-feedback-20261203`. Không gộp các nhánh chưa merge và không sửa công việc ở checkout khác.

## SCRUM-254 — sửa transcript voice rồi gửi bị Invalid request

Payload UI cũ chứa cả `{sessionId, answerId}`, trong khi API feedback chỉ chấp nhận `{answerId}`. Khi gửi payload cũ, API trả HTTP 400 `BAD_INPUT` trước khi gọi AI. Main đã có bản sửa transport từ commit `068fc3ebe7411496b45e6315f1e467505c21e007`; lần này không thêm một bản sửa frontend trùng lặp.

Đã bổ sung `src/tests/feedback-voice-integration.test.mjs`, kết nối transport Chat → lưu answer bằng SQL thật → transport feedback → handler/service/repository → lưu feedback. Hai trường hợp UC07-01 và UC07-05 xác nhận:

- Nội dung đã sửa, `inputMode=voice` và thời lượng thập phân được lưu đúng.
- Chỉ dùng UUID `answer.id` do bước lưu xác nhận; POST feedback không chứa `sessionId`, transcript hoặc metadata voice.
- Feedback được lưu và đọc lại; lần đọc sau không gọi AI hoặc trừ thêm quota.
- Payload cũ vẫn bị từ chối, không nới lỏng contract để che lỗi phía client.

Đã chạy thêm giao diện Next.js thật trên localhost, đăng nhập tài khoản test, sử dụng Supabase của nhóm và Gemini thật. Cả hai luồng lưu/chấm feedback thành công (HTTP 201), không hiện `Invalid request`. Refresh chỉ GET feedback, không chấm lại; chỉ bấm Continue mới gọi `/api/interview/next`.

Giới hạn: sự kiện Web Speech API được mô phỏng có kiểm soát; không thử micro vật lý, quyền micro hoặc chất lượng nhận dạng tiếng nói. Hai lượt UI dùng ngân sách feedback tạm thời 30.000 ms để tách lỗi payload khỏi độ trễ AI. Thời gian POST feedback quan sát được khoảng 4,4 s và 8,2 s. Cấu hình tạm không thay đổi mặc định 10.000 ms của mã nguồn.

## SCRUM-262 — timeout không thử lại lần thứ hai

Nguyên nhân: hai lần gọi dùng cùng một tín hiệu hủy theo deadline tổng. Lần đầu timeout làm tín hiệu đó hết hiệu lực; đồng thời danh sách lỗi được retry chưa có `AI_TIMEOUT`. Vì vậy với deadline tổng 1 giây, service dừng sau một lần gọi và một lượt quota.

Đã sửa `src/lib/feedback/service.mjs`:

- Giữ ngân sách tổng và tạo thời hạn/tín hiệu hủy mới cho từng lần gọi.
- Mặc định mỗi lần được tối đa 80% ngân sách tổng; lần hai còn bị giới hạn bởi thời gian tổng còn lại. Tổng 10 giây tương ứng lần đầu tối đa 8 giây, phần còn lại cho retry; tổng 1 giây vẫn có thể thực hiện hai lần khi provider treo và quota/database phản hồi kịp.
- Cho phép một retry khi timeout từng lần, output không hợp lệ hoặc provider tạm thời không hoạt động, nếu ngân sách tổng chưa hết.
- Kiểm tra quota riêng trước mỗi lần gọi. Hết quota, rate limit, safety block, lỗi cấu hình, hủy từ client hoặc hết deadline tổng không được tự động retry.
- Không lưu kết quả đến sau deadline, không tạo điểm 0 thay cho feedback thất bại. Sau thất bại giải phóng reservation; giữ cơ chế đọc lại khi chưa chắc DB đã lưu thành công.
- Trace ghi số lần và mã lỗi an toàn, không ghi khóa, nội dung provider hoặc token.

Route và script kiểm tra nhận thêm `GEMINI_FEEDBACK_ATTEMPT_TIMEOUT_MS` tùy chọn. Giá trị phải là số nguyên ≥100 ms và nhỏ hơn ngân sách tổng; mặc định lấy 80%. Đã cập nhật `.env.example` và API contract.

Test hồi quy đã thất bại trên service cũ, sau đó đạt với bản sửa. Test tích hợp sử dụng provider/fetch bị treo thật tới khi AbortSignal hủy, handler/service production và PostgreSQL local (PGlite) áp dụng migration hiện có. Với tổng 1 giây, đã xác nhận hai lần gọi, hai lượt quota được lưu trong `ai_usage_daily`, hai trace `AI_TIMEOUT`, feedback vẫn null và reservation có thể claim lại. Không cần migration mới.

## Kết quả kiểm chứng và minh chứng

| Kiểm tra | Kết quả | Phạm vi |
| --- | --- | --- |
| `npm test` | 394/394 đạt, không skip | Bao gồm HTTP localhost và SQL/RLS local; không phải toàn bộ kiểm thử nghiệm thu thủ công |
| `npm run lint` | Đạt | ESLint |
| `npx next typegen` rồi `npm run typecheck` | Đạt | Tạo type của Next.js cho checkout mới trước khi kiểm tra |
| `npm run build` | Đạt | Next.js 16.4.6 / Turbopack |
| UI UC07-01 và UC07-05 | 2/2 đạt | Next.js local + Supabase nhóm + Gemini thật, speech mô phỏng, ngân sách tạm 30 s |
| Smoke Gemini mặc định 10 s | 3/6 đạt; 3/6 `AI_TIMEOUT` | Sáu đầu vào tổng hợp, PostgreSQL local; không xác nhận SLA/p95 |

Smoke mặc định: `VI-vague`, `EN-vague-technical`, `VI-HR` thành công; `EN-behavioral`, `EN-long-answer`, `EN-injection` timeout sau hai lần thử. Đây là giới hạn độ trễ còn tồn tại, không được ghi nhận sáu mẫu đều đạt. Thử nghiệm ban đầu đặt mỗi lần 4 giây chỉ đạt 2/6, nên không dùng cấu hình đó trong bản sửa cuối. Không đánh giá chất lượng nội dung AI hoặc tính ổn định thống kê từ số mẫu này.

Minh chứng local tại `output/feedback-fix-20261204/` dưới workspace:

- `UC07-01-edited-voice.png`, `UC07-01-feedback.png`.
- `UC07-05-edited-voice.png`, `UC07-05-feedback.png`.
- `ui-results.json`: payload, HTTP status và kiểm tra refresh/Continue; không chứa thông tin đăng nhập.
- `gemini-live.json`: kết quả smoke mặc định cuối; `gemini-live-4s-experiment.json`: thử nghiệm trước khi điều chỉnh.

Log lệnh kiểm tra nằm tại `output/feedback-fix-20261204-*.log`. Script UI local là `output/feedback-ui-20261204.py`; script đọc cấu hình riêng từ tệp ignored, không ghi mật khẩu/token vào kết quả. Không commit `.env.local`, trạng thái đăng nhập hoặc khóa API. Các kết quả trên được ghi nhận trước bước commit/push; không xác nhận đã triển khai hoặc chuyển trạng thái Jira.
