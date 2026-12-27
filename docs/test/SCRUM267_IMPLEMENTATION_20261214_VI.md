# SCRUM-267 — Framework kiểm thử và AI_MOCK

Người thực hiện LGHung. Nhánh `feat/scrum267-testing-agents-hung`, nền `origin/main a248aadcd54f883bf3a2ffb625b0cdc39e0ba8d4` được fetch ngày 14/12/2026. Thay đổi và bằng chứng hiện ở checkout local.

## Kết quả từng task

| Task | Đã triển khai | Phần nghiệm thu còn lại |
| --- | --- | --- |
| SCRUM-284 | Tận dụng registry tám agent, thêm runner chạy test cũ và test mới, hướng dẫn và prompt cho đủ tám agent. Lượt chạy riêng UA-07 thành công và tạo kết quả tách khỏi báo cáo tổng. | Nhóm sử dụng runner theo hướng dẫn bàn giao. |
| SCRUM-285 | Shared AI transport tại `src/lib/ai/mock.mjs`, fixture tái sử dụng từ SCRUM-291 của Tài, nối sáu provider, hỗ trợ JSON/SSE và sáu kịch bản. Có contract v1. | Tài/Khang chạy Cypress cùng cấu hình và ghi nhận việc chốt contract. |
| SCRUM-286 | Mở rộng test cũ và bổ sung thư mục UA-05–08, kiểm tra trường hợp bình thường, biên và lỗi. Cả bốn agent đạt statement coverage trên 80% theo phạm vi registry/Vitest hiện có. | Nghiệm thu tích hợp cùng system tests của nhóm. |
| SCRUM-287 | Tái hiện và áp dụng bản sửa timeout Feedback từ nhánh SCRUM-254/262. Mỗi attempt có signal riêng, tối đa hai attempt trong ngân sách tổng, tiêu thụ quota từng attempt. Bổ sung hồi quy voice và xử lý lỗi chạy test prompt trên Windows. | Kiểm tra lại luồng Chat trên môi trường QA của nhóm. |

## Bằng chứng local

- Sau sửa review PR #76, `npm run test:unit` đạt 770/770 test, 0 failed, 0 pending trong 74 test files; `npm run test:node` đạt 469/469. Lượt trước review đạt 766/766 unit test.
- UA-05 statement coverage đạt 89,25%, UA-06 đạt 90,29%, UA-07 đạt 81,49%, UA-08 đạt 84,42%. Phần fixture mock đã được đưa vào phạm vi đo hiện hành.
- ESLint, TypeScript và Next.js production build đều đạt. Build cần quyền tạo junction của Turbopack trên Windows. Cấu hình local được giữ trong file ignored.
- Test hồi quy Feedback/voice trước review chạy bằng Node đạt 20/20. Sau review, hai chế độ timeout được kiểm tra riêng: mặc định dùng toàn bộ ngân sách và một lượt AI; khi đặt thời gian từng lần gọi thì có thể thử lại, tối đa hai lượt.
- Bộ prompt từng có 11 test lỗi khi Vitest nạp module từ thư mục temp Windows chứa ký tự `#`. Chuyển sandbox test sang thư mục tạm duy nhất trong checkout, có kiểm tra đường dẫn trước cleanup, đã chạy lại thành công.
- Minh chứng đầy đủ ở `src/reports/unit/`, CSV tổng ở `src/reports/agents.csv`, log và ảnh báo cáo ở `src/reports/scrum267/`. Các output này được Git ignore.

Test PDF kiểm tra route bằng parser được mô phỏng để điều khiển dung lượng và độ dài text. Test mock dùng đầu ra tổng hợp. Chưa chạy Cypress với shared Supabase, chưa áp migration cloud hoặc đo chất lượng Gemini thật trong task này. Chưa có xác nhận của nhóm về việc freeze contract.

## Bàn giao

Từ `src`, chạy `node tests/agents/run-agent.mjs --list` để xem tám agent hoặc `node tests/agents/run-agent.mjs UA-07` để chạy một agent. `npm run test:unit` tạo coverage tổng, `npm run test:report` tổng hợp kết quả. Lệnh `node scripts/build-report.mjs --files UA-05` chỉ ra các statement còn thiếu.

Đặt `AI_MOCK=1` trong môi trường server trước khi khởi động lại app. Các scenario và cách phối hợp Cypress được mô tả tại `docs/api/AI_MOCK_CONTRACT.md`. Biến server mới `GEMINI_FEEDBACK_ATTEMPT_TIMEOUT_MS` là tùy chọn và phải nhỏ hơn tổng ngân sách. Khi không đặt biến này, lần gọi AI dùng toàn bộ thời gian còn lại của `GEMINI_FEEDBACK_TIMEOUT_MS`, giữ hành vi mặc định của main. Mock bị từ chối khi `VERCEL_ENV=production`.

Contract được cung cấp để nhóm rà soát và chốt, sau đó giữ ổn định tên scenario và định dạng response khi sửa bug. Phạm vi coverage hiện hành và quyền sở hữu các agent được giữ theo registry đã merge.

## Rà soát sau triển khai

Đã thêm test tái hiện và sửa các thiếu sót của lượt đầu:

1. Mock Analysis, Feedback, Similar Practice, Report và Planning trả nhận xét tiếng Anh khi chọn tiếng Việt. Đã đồng bộ ngôn ngữ các phần này, giữ nguyên trích dẫn gốc. Test đi qua đủ sáu provider thật và bộ validator, với cả hai ngôn ngữ.
2. Pool tám câu hỏi gây `NEAR_DUPLICATE` khi chạy phiên 45 phút cần 12 câu chính. Đã bổ sung đủ 12 câu khác nhau cho mỗi ngôn ngữ và kiểm tra tới quyết định kết thúc phiên.
3. Mock safety refusal dạng stream trả sai content type, khiến provider báo `INVALID_OUTPUT`. Đã dùng envelope SSE phù hợp và kiểm tra `AI_CONTENT_BLOCKED` qua parser thật.
4. Runner chưa xuất metadata mà report builder đọc. Đã ghi thời gian bắt đầu/kết thúc và exit code, xóa JSON/JUnit cũ trước khi chạy. CLI được kiểm tra với danh sách tám agent và ID không tồn tại.

Fixture được chuyển từ CJS sang ESM để tính vào coverage của `lib/ai/` theo cấu hình hiện có. Các test framework/mock mới được gán UA-06 và hồi quy voice được gán UA-07 trong registry. Log rà soát ở `src/reports/scrum267-review/`.

![Ảnh báo cáo kết quả kiểm thử local, không phải ảnh nghiệm thu UI](evidence/SCRUM267_20261214.jpg)

Đã kiểm tra điều kiện chạy system tests bằng trạng thái có/không của biến môi trường. Checkout thiếu `SUPABASE_SERVICE_ROLE_KEY` và các cấu hình email QA. Cypress với shared Supabase chưa được chạy trong lượt rà soát này.

## Sửa theo review PR #76

Đã cập nhật nhánh từ `origin/main@3a8bcd0`. Review của Nhân phát hiện phản hồi hợp lệ ở 850/1000 ms bị hủy tại mốc 80%, sau đó lần gọi lại hết ngân sách và tốn thêm quota. Test mới tái hiện lỗi trước khi sửa. Mặc định hiện dùng toàn bộ ngân sách còn lại; chỉ cấu hình `GEMINI_FEEDBACK_ATTEMPT_TIMEOUT_MS` mới tạo thời hạn ngắn hơn cho từng lần gọi. Tổng deadline và hủy từ người dùng tiếp tục có hiệu lực trên mọi lần gọi.

Đã khôi phục `repairReason: 'AI_UNAVAILABLE'` cho retry như hành vi main; timeout không gửi repair reason. Mock bị chặn khi `VERCEL_ENV=production` tại cả transport lẫn API key selector, nhưng vẫn hoạt động trên preview và build local phục vụ kiểm thử.

Test tập trung trước sửa có bốn lỗi, sau sửa đạt 33/33. Bộ unit đầy đủ đạt 770/770 và Node đạt 469/469. Lint, typecheck của app và Cypress, production build, kiểm tra secret đều đạt. Test database dùng PGlite local và AI được mô phỏng; chưa chạy Gemini hay Supabase cloud thật. Log tại `src/reports/scrum267-review/review-*.log`.

![Minh chứng báo cáo kiểm thử sau sửa review, không phải nghiệm thu UI](evidence/SCRUM267_REVIEW_FIX.jpg)
