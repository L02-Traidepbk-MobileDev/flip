# Lưu ý cho Dev để hỗ trợ kiểm thử FLIP

## Stack đã chốt

- Mobile automation: **Appium + WebdriverIO**.
- **UiAutomator2** là driver Appium dùng để điều khiển Android, không phải framework automation riêng.
- Nền tảng chạy chính: **Android 13 emulator**. Dùng Android thật để xác nhận camera/GPS thực khi cần.
- API test là suite riêng; không dùng API call thay thao tác UI trong testcase E2E. Chỉ bổ sung API automation khi có OpenAPI contract và backend test environment ổn định.

## Dev cần lưu ý

- Gắn `testID` ổn định, duy nhất cho màn hình và control quan trọng (nút, input, card, loading/error/empty state). Ví dụ: `login.submitButton`, `discovery.photoCard`.
- Xác nhận `testID` được expose trong Android UI/accessibility hierarchy và Appium tìm được bằng accessibility ID, ví dụ selector `~login.submitButton`.
- Tránh locator theo tọa độ, thứ tự phần tử hoặc text có thể đổi; tránh trùng `testID`. Với danh sách, dùng định danh ổn định của item thay vì index.
- Cung cấp build QA và backend staging tách production; tài khoản test, fixture và cách seed/reset dữ liệu để testcase chạy độc lập, lặp lại được.
- Dữ liệu kiểm thử phải giả lập, không dùng thông tin cá nhân hay credential production.
- Các trạng thái loading, success, empty và error cần rõ ràng để kiểm thử; lỗi không được báo thành công giả hoặc để lại dữ liệu nửa chừng.
- Hỗ trợ tái hiện lỗi API/mạng ở staging khi cần kiểm tra timeout, upload lỗi và retry; không bật test hook ở production.

## Phạm vi automation ưu tiên

- Bắt đầu với luồng xác thực → Welcome → bắt đầu Check-in.
- Ưu tiên các luồng MVP FLIP: quyền Camera/Vị trí, geofence, đăng Moment, Discovery và Like/Match.
- E2E cần đi qua app thực tế và backend test environment. Unit/API test và xác minh dữ liệu backend là các lớp bổ sung, không được xem là thay thế cho UI E2E.
- Emulator Android 13 dùng cho UI, quyền và GPS giả lập; nếu cần xác nhận phần cứng camera/GPS thì chạy thêm trên Android thật và ghi nhận riêng.

## Quy tắc đặt tên trong code

- Dùng tên tiếng Anh rõ nghĩa, nhất quán trong cùng module; tránh tên mơ hồ như `data`, `item`, `temp` và viết tắt khó hiểu.
- Biến, hàm, thuộc tính và key dữ liệu dùng `camelCase`: `userId`, `attemptId`, `capturedAt`, `isLoading`, `fetchUserProfile()`.
- Tên boolean bắt đầu bằng `is`, `has`, `can` hoặc `should`: `isLoggedIn`, `hasLocationPermission`.
- Component React dùng `PascalCase`: `MomentCard`, `DiscoveryScreen`.
- Hằng số dùng chung dùng `UPPER_SNAKE_CASE`: `MAX_PHOTO_SIZE_MB`, `MOMENT_EXPIRY_HOURS`.
- Tên hàm thể hiện hành động/mục đích, ví dụ `createMoment()` hoặc `validateLocation()`.
- Fixture và test data dùng key `camelCase` nhất quán với dữ liệu app khi phù hợp. ID workbook như `TC-001`, `DT-001` chỉ để tham chiếu, không dùng thay tên biến trong code.
