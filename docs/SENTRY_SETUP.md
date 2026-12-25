# Thiết lập Sentry cho Flip

Sentry ghi lỗi, crash và số liệu sử dụng của app và backend, phục vụ yêu cầu monitoring của BTL3 (D04, D05).

**Sentry tắt khi chưa có DSN.** Merge code này mà chưa thêm biến môi trường thì app và API chạy như cũ, không gửi gì lên Sentry.

## Ai cần làm gì

| Người | Việc |
| --- | --- |
| Mọi người chạy local | Pull code, chạy lại `npm install` trong `backend` và `mobile`. DSN không bắt buộc. |
| Người deploy backend | Thêm biến Sentry trên Vercel rồi redeploy |
| Người build app | Thêm biến Sentry trên EAS rồi build APK mới |
| Người test | Chạy phần "Kiểm tra" ở cuối |

## 1. Lấy DSN và token

Organization trên Sentry là `flip-bb`, có hai project, mỗi project một DSN:

| Project | Dùng cho | Biến |
| --- | --- | --- |
| `flip-backend` | Backend Next.js | `SENTRY_DSN` |
| `flip-mobile` | App React Native | `EXPO_PUBLIC_SENTRY_DSN` |

- **DSN:** mở project > Settings > Client Keys (DSN). DSN chỉ cho phép gửi sự kiện, không đọc được dữ liệu.
- **`SENTRY_AUTH_TOKEN`:** tạo ở Settings > Auth Tokens. Token chỉ dùng để tải source map khi build, để stack trace hiện đúng file và dòng. Đây là **bí mật**: không commit, không gửi vào nhóm chat.

## 2. Chạy local

Chép nội dung file mẫu vào file env của mình rồi điền DSN:

- `backend.env.sentry.example` (phần Sentry trong `backend/.env.example`) vào `backend/.env.local`
- `mobile.env.sentry.example` (phần Sentry trong `mobile/.env.example`) vào `mobile/.env.local`

Khởi động lại backend và Expo sau khi sửa env. Không cần `SENTRY_AUTH_TOKEN` trên máy local.

Expo Go chỉ ghi được lỗi JavaScript và số liệu. Crash native cần development build hoặc APK.

## 3. Backend trên Vercel

Vào Project > Settings > Environment Variables, thêm:

| Biến | Giá trị |
| --- | --- |
| `SENTRY_DSN` | DSN của `flip-backend` |
| `SENTRY_ENVIRONMENT` | `pilot` khi user testing, `production` khi phát hành |
| `SENTRY_TRACES_SAMPLE_RATE` | `0.2` |
| `SENTRY_ORG` | `flip-bb` |
| `SENTRY_PROJECT` | `flip-backend` |
| `SENTRY_AUTH_TOKEN` | Token, chọn loại Sensitive |

Sau đó **redeploy**, vì biến mới chỉ có hiệu lực ở lần deploy sau.

## 4. App trên EAS

EAS không đọc `mobile/.env.local`. Chạy trong thư mục `mobile`:

```bash
eas env:create --environment preview --name EXPO_PUBLIC_SENTRY_DSN --value "<DSN của flip-mobile>" --visibility plaintext
eas env:create --environment preview --name EXPO_PUBLIC_SENTRY_ENVIRONMENT --value "pilot" --visibility plaintext
eas env:create --environment preview --name SENTRY_ORG --value "flip-bb" --visibility plaintext
eas env:create --environment preview --name SENTRY_PROJECT --value "flip-mobile" --visibility plaintext
eas env:create --environment preview --name SENTRY_AUTH_TOKEN --value "<token>" --visibility secret
eas build -p android --profile preview
```

Phải **build APK mới** vì Sentry có phần native; APK cũ không ghi được gì. Nếu dùng profile `development` thì khai báo lại các biến với `--environment development`.

Ai build Android ngay trên máy và đang có thư mục `mobile/android` thì chạy `npx expo prebuild -p android --clean` trước. Lệnh này tạo lại toàn bộ thư mục đó.

## 5. Dữ liệu ghi được

| Số liệu | Cách tính |
| --- | --- |
| Tỷ lệ đăng Moment thành công | `moment_create_success` / `moment_create_started` |
| Tỷ lệ ảnh Discovery đã xem | Số `discovery_photo_view` có `fromNotification=false` / `deckSize` |
| Like, Pass, Match | `discovery_like`, `discovery_pass`, `match_created` |
| Lỗi mạng ở app | `api_network_error` |
| Độ ổn định | Crash Free Sessions, lỗi API 5xx, lỗi 500 ở backend |

Bộ đếm xem ở Explore > Metrics. Mỗi lần bấm gửi tính một `moment_create_started`; gửi lại sau khi lỗi giữ nguyên `attemptId`.

Khi phân tích user testing, lọc `environment = pilot` để không lẫn dữ liệu test của nhóm.

**Không gửi:** số điện thoại, tên, ảnh, nội dung chat, tọa độ GPS, cookie, token, body của request. Lỗi 4xx ở backend cũng không gửi. Sentry vẫn có thể suy ra thành phố từ địa chỉ IP; muốn tắt thì bật "Prevent Storing of IP Addresses" trong Settings > Security & Privacy.

## 6. File thay đổi

**Backend**

| File | Thay đổi |
| --- | --- |
| `src/instrumentation.ts` (mới) | Khởi tạo Sentry khi có `SENTRY_DSN` |
| `src/lib/http.ts` | Gửi lỗi 500 kèm `requestId`; trên Vercel chờ gửi xong |
| `next.config.ts` | Bọc bằng `withSentryConfig`, giữ nguyên phần CORS |
| `scripts/sentry-mobile-check.mjs` (mới) | Gửi một phiên mẫu để kiểm tra project mobile |
| `package.json`, `package-lock.json`, `.env.example` | Thêm `@sentry/nextjs`, lệnh kiểm tra và biến mẫu |

**Mobile**

| File | Thay đổi |
| --- | --- |
| `src/services/monitoring.ts` (mới) | Khởi tạo Sentry, hàm `track` và `reportError` |
| `index.ts`, `App.tsx`, `src/navigation/AppNavigator.tsx` | Khởi động Sentry sớm, theo dõi màn hình |
| `src/services/api.ts` | Đếm đăng Moment, Like, Pass, Match, lỗi mạng; gửi lỗi 5xx |
| `src/screens/discovery/DiscoveryScreen.tsx` | Đếm ảnh đã xem, mỗi ảnh một lần |
| `src/components/ProtectedImage.tsx` | Ảnh thay thế khi tải lỗi không tính là đã xem |
| `app.config.ts`, `metro.config.js` (mới) | Plugin native và source map |
| `jest.setup.js`, `__tests__/monitoring.test.ts`, `__tests__/tracking.test.tsx` (mới) | Giả lập Sentry khi chạy test; test cấu hình và sự kiện |
| `package.json`, `package-lock.json`, `.env.example` (mới) | Thêm `@sentry/react-native` và biến mẫu |

## 7. Kiểm tra

1. **Đường dữ liệu mobile, không cần điện thoại:** điền DSN vào `mobile/.env.local`, chạy `npm run sentry:mobile-check` trong `backend`. Trên Sentry lọc `environment = qa-test`: đăng thành công 1/2, ảnh đã xem 2/5.
2. **App thật:** cài APK mới, đăng một Moment, Like và Pass vài thẻ, rồi xem Explore > Metrics của `flip-mobile`.
3. **Backend:** khi API trả 500, project `flip-backend` có issue với tag `requestId` trùng header `X-Request-Id`.

## Lỗi thường gặp

| Hiện tượng | Cách xử lý |
| --- | --- |
| `Cannot find module '@sentry/...'` | Chạy lại `npm install` trong thư mục tương ứng |
| Sentry không có dữ liệu | Kiểm tra DSN đúng project; restart, redeploy hoặc build lại sau khi thêm biến |
| Stack trace là code đã nén | Thiếu `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` hoặc `SENTRY_PROJECT` lúc build |

**Tắt Sentry:** xóa DSN rồi redeploy backend hoặc build lại app. Không cần sửa code.
