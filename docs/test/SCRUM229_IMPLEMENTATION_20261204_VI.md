# SCRUM-229 và backend hỗ trợ SCRUM-248

Người thực hiện: LGHung. Nền: origin/main 638185317a78de24f754a7115786c429475c0fb0, fetch 04/12/2026. Nhánh local: feat/scrum229-history-planning-hung. Không merge các nhánh UI hoặc nhánh chưa hợp nhất khác.

## Trạng thái từng phần

| Phần | Kết quả local | Nghiệm thu còn lại |
| --- | --- | --- |
| SCRUM-241 | History lọc loại/ngày, điểm; Bookmarks GET/PUT/DELETE, ownership, idempotence và cascade | Khang nối client trên schema test đã migrate |
| SCRUM-242 | Bản draft Word mới thay đúng 4 đoạn UC-13; cấu trúc và các package part khác được giữ nguyên | Nhóm rà soát và chốt draft |
| Backend hỗ trợ SCRUM-248 | PATCH completion, giữ trạng thái khi đọc, adapter done; kiểm tra lease và phiên bản | Tài nối checkbox, rollback và refresh trên UI |
| SCRUM-243 | Status read-only, POST replan, fingerprint gồm điểm, giữ nguyên completed/past tasks; metadata tránh lặp | Tài nối page-entry status/replan; kiểm thử concurrent clients thật |
| SCRUM-244 | Dùng chung quota 3 starts/ngày; tính AI quota từng attempt; giữ plan khi lỗi, phân biệt hủy yêu cầu | Kiểm chứng trên project test |
| SCRUM-245 | Contract, hướng dẫn migration và checklist tích hợp đã chuẩn bị | Chưa hoàn tất nghiệm thu UI + Supabase thật |

## Kiểm thử

- npm test: 400/400 đạt, không skip; gồm PostgreSQL local PGlite, HTTP localhost và các test hồi quy của dự án.
- Bộ planning/history liên quan: 33/33 đạt.
- npm run lint, npm run typecheck và npm run build: đạt. Build sử dụng cấu hình ignored hiện có; lần chưa có cấu hình Supabase dừng tại prerender Dashboard, lần cấu hình đầy đủ đã đạt.
- Gemini thật: scripts/verify-planning.mjs --live trả valid:true, một task, 5.868 ms; đây là provider-only smoke, không chứng minh lưu Supabase hay chất lượng nhiều ngày/replan.
- DOCX: xuất PDF bằng Microsoft Word ẩn, render và kiểm tra contact sheet toàn bộ 35 trang; kiểm tra riêng trang UC-13 30–31. Không thấy tràn nội dung/cắt chữ ở các đoạn sửa.
- Kiểm tra cấu trúc DOCX: chỉ 4 paragraph contents thay đổi; không thêm/xóa paragraph; mọi package part ngoài document.xml giữ nguyên.

Test mới được chạy trước implementation: completion/adapter không chấp nhận true, thiếu migration/RPC và thiếu replan module. Sau triển khai, các test tương ứng đạt. Bổ sung kiểm tra lỗi quota/invalid output, stale progress version, lease đang hoạt động, bảo vệ completed tasks khi đổi weak criteria, RPC internal không được authenticated gọi trực tiếp và hủy trong quota check không gọi provider.

## Giới hạn xác nhận

Chưa xác nhận Supabase cloud đã có đủ ba migration và chưa nghiệm thu UI của Tài/Khang. Đã kiểm tra bản Next.js production local: 9 request không đăng nhập trả 401 UNAUTHORIZED/no-store; đăng nhập tài khoản test thật thành công, GET plan/status trả 200, GET History/Bookmarks trả 503 DATABASE_NOT_READY. Các lượt cloud chỉ đọc, không chạy PATCH/replan hoặc áp schema. Môi trường có URL/anon key/tài khoản test nhưng không có database connection hoặc management token. Người dùng xác nhận Nhân sẽ áp migration và báo lại. Không đánh dấu các case tích hợp thật đã pass.

PGlite chứng minh các transition SQL/ownership trong test local, không thay thế kiểm tra giao dịch đồng thời bằng các client độc lập trên Postgres thật. Chưa đo SLA/p95. Chưa thực hiện test ngôn ngữ/chất lượng AI nhiều ngày độc lập.

## Bàn giao

Xem docs/api/PRACTICE_PLAN_INTEGRATION_SCRUM229.md cho endpoints, response, migration, lỗi và hướng dẫn UI. Ba migration theo thứ tự: 20261204000000_planning_progress.sql, 20261204010000_history_bookmarks.sql, 20261204020000_planning_review_fixes.sql, sau mọi migration trước đó.

Bản Word mới: docs/requirements/drafts/InterviewBuddy_Use_Case_Specification_v1.4_UC13_DRAFT.docx. PDF và ảnh QA ở output/scrum229-uc13-draft.pdf và output/scrum229-doc-review/ dưới workspace. Log test/build/lint/typecheck và Gemini smoke ở output/scrum229-*.log. Ảnh báo cáo kiểm thử là ảnh report, không phải ảnh UI tích hợp đã nghiệm thu.

Giữ nguyên các yêu cầu UC-13 về .ics, nhắc việc Dashboard và điền sẵn ngày phỏng vấn để nhóm phân công; các phần UI đó chưa được triển khai trong nhánh backend này. Kết quả được ghi nhận trước bước commit/push; chưa triển khai hoặc cập nhật trạng thái Jira trong lượt kiểm thử.

## Rà soát lại toàn bộ

Đã bổ sung test tái hiện rồi sửa các thiếu sót mới:

1. RPC PATCH nhận planId=null có thể bỏ qua so khớp ID: đã chặn BAD_INPUT trước khi ghi.
2. Validator SQL normalize criterion có thể chấp nhận task thiếu/null criterion: đã bắt buộc criterion thật là chuỗi enum hợp lệ.
3. Đọc plan đã lưu trim chuỗi task/rationale, có thể làm replan không giữ nguyên completed task: đã tách kiểm tra khỏi việc thay đổi nội dung.
4. Bookmark hasReport chỉ dựa status completed: đã kiểm tra có feedback đã chấm để tránh điều hướng tới báo cáo không dùng được.
5. HTTP wrapper trả 500 cho lỗi database của quota hoặc lỗi khi nhận thrown value null: dùng chung bảng mã/status/message an toàn.

Không sửa hai migration đã bàn giao; thêm migration 20261204020000_planning_review_fixes.sql. Test tích hợp local áp toàn bộ migration theo thứ tự rồi đi qua service/repository và Request/Response helpers: tạo plan, PATCH completion, replan, replay, stale ID, lỗi provider và hết quota. Xác nhận số plan starts và AI allowance trong database khớp, plan cũ giữ nguyên khi thất bại.

Các log rà soát mới: output/scrum229-review-all-tests.log, scrum229-review-targeted.log, scrum229-review-build.log, scrum229-review-lint.log, scrum229-review-types.log, scrum229-flow-review.log và scrum229-review-http-results.json dưới workspace. Ảnh mới: output/scrum229-review-evidence.png. Bằng chứng Word của lượt triển khai trước vẫn áp dụng vì file DOCX không bị thay đổi trong lượt rà soát.

## Minh chứng trong repository

[Ảnh báo cáo kiểm thử 400/400 và kết quả HTTP](evidence/SCRUM229_20261204_review.png). Đây là ảnh báo cáo kiểm thử, không phải ảnh UI tích hợp đã nghiệm thu. Hướng dẫn áp đủ ba migration nằm trong tài liệu bàn giao API.
