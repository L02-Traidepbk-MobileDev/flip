# Backend 2 Implementation Report — Flip

## 1. Phạm vi

Đặc tả tham chiếu:
- docs/Use_Case_Scenarios.md
- docs/OpenAPI_specification.yaml
- Sheet phân công công việc BE2.

## 2. Các chức năng đã triển khai

| Module | Nội dung | Đặc tả |
|---|---|---|
| Reactions | Like, Pass, chống xử lý trùng | UC-09, UC-21, B3-B6 |
| Matches | Tạo Match, danh sách và chi tiết | B6, C6 |
| Chat | Gửi và đọc tin nhắn, phân trang, phân quyền | UC-11 |
| Moment Reports | Báo cáo Moment, chống Report trùng | UC-08, B8, C1 |
| Moderation | Hai Report hợp lệ làm ẩn Moment; ba Moment vi phạm dẫn đến hạn chế tài khoản | C1, C2 |
| Chat Reports | Report đối phương trong Chat | UC-12 |
| Unmatch | Kết thúc kết nối và thu hồi quyền truy cập | UC-18, C4 |
| Block | Chặn hai chiều và vô hiệu Like đang chờ | UC-13, C3 |
| Metrics | Truy vấn xuất số liệu hành vi tổng hợp | Sheet BE2 |

## 3. API

- POST /api/v1/moments/{momentId}/reactions
- GET /api/v1/matches
- GET /api/v1/matches/{matchId}
- DELETE /api/v1/matches/{matchId}
- GET /api/v1/matches/{matchId}/messages
- POST /api/v1/matches/{matchId}/messages
- POST /api/v1/moments/{momentId}/reports
- POST /api/v1/matches/{matchId}/reports
- POST /api/v1/blocks

## 4. Bảo mật và tính nhất quán dữ liệu

- Kiểm tra tài khoản xác thực và quyền tham gia Match.
- Không truy cập hồ sơ đối phương qua Match đã kết thúc.
- Kiểm tra Block theo hai chiều.
- Sử dụng transaction PostgreSQL khi ghi nhận nghiệp vụ.
- Khóa tài khoản theo thứ tự nhất quán.
- Sử dụng UNIQUE constraint và Idempotency-Key.
- Không tự khóa Match và Chat khi tài khoản bị hạn chế bởi
  ngưỡng vi phạm Moment.
- Tái sử dụng service kết thúc Check-in của BE1.
- Không thêm migration ngoài schema hiện có.

## 5. Kết quả kiểm thử local

| Nhóm kiểm thử | Kết quả |
|---|---|
| Concurrent Like, Idempotency và invalid request | 21/21 PASS |
| Expired Moment và replay sau Unmatch | 4/4 PASS sau khi sửa lỗi |
| Danh sách và chi tiết Match | 17/17 PASS |
| Chat | 23/23 PASS |
| Report Moment và ngưỡng hai Report | 33/33 PASS |
| Hạn chế tài khoản sau ba vi phạm | 34/34 PASS |
| Report Chat, Unmatch, Block và tích hợp Discovery | 57/57 PASS |
| Unit Test cho các service BE2 | 11/11 PASS |
| ESLint | PASS |
| TypeScript | PASS |
| OpenAPI lint | 0 errors, 13 warnings |

Các số trên là kết quả của từng bộ kiểm thử local,
bao gồm cả preflight checks. Không phải số lượng unit test
độc lập và không đại diện cho kiểm thử trên production.

Unit Test chạy bằng:
    cd backend
    node --test tests/be2/services.test.mjs

Kiểm tra chất lượng code:
    npm run lint
    npx tsc --noEmit

## 6. Metrics

Truy vấn xuất dữ liệu:
- backend/db/queries/be2_metrics.sql

Kết quả mẫu từ database kiểm thử local:

| Metric | Total |
|---|---:|
| blocks_created | 2 |
| chat_reports | 3 |
| checkin_pair_likes | 14 |
| hidden_moments | 3 |
| matches_closed_by_block | 1 |
| messages_sent | 7 |
| moment_likes | 15 |
| moment_passes | 1 |
| moment_reports | 6 |
| mutual_matches | 5 |
| restricted_accounts | 1 |
| unmatches | 1 |

Khoảng thời gian tổng hợp:
2026-12-16 00:00 đến trước 2026-12-19 00:00 (UTC+7).

Đây là dữ liệu kiểm thử, không phải số liệu pilot thực tế.
Truy vấn chỉ đọc dữ liệu và không xuất hồ sơ cá nhân,
nội dung tin nhắn hoặc token.
