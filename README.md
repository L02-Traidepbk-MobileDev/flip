# Flip

Flip là dự án ứng dụng di động hướng tới việc giúp người dùng chia sẻ khoảnh khắc có xác minh vị trí, khám phá, ghép đôi và trò chuyện. Dự án đang ở giai đoạn khởi tạo. 

## Công nghệ sử dụng

| Phần | Công nghệ |
| --- | --- | 
| Frontend | Expo SDK 58, React Native 0.88, React 19 | 
| Backend | Node.js, Next.js 16 | 
| Cơ sở dữ liệu | PostgreSQL 17 |
| Ngôn ngữ | TypeScript 6 (frontend), TypeScript 5 (backend) |

## Cấu trúc dự án

```text
flip/
├── compose.yaml             # PostgreSQL cho môi trường phát triển
├── backend/                 
│   └── src/
│       ├── app/api/health/  # Endpoint kiểm tra trạng thái
│       ├── features/        # Khung xử lý theo tính năng
│       └── lib/             # Khung cấu hình, cơ sở dữ liệu và lưu trữ
├── mobile/                  # Ứng dụng Expo / React Native
│   ├── App.tsx              # Màn hình khởi động hiện tại
│   ├── assets/              # Biểu tượng và tài nguyên hình ảnh
│   └── src/
│       ├── components/      # Thành phần giao diện dùng chung
│       ├── features/        # Màn hình theo tính năng
│       ├── navigation/      # Điều hướng
│       └── services/        # Lớp giao tiếp với API
└── docs/                    # Thư mục dành cho tài liệu dự án
```

## Tải mã nguồn

Cài Git, Node.js và npm. Để dùng cùng phiên bản với môi trường đã kiểm tra, chọn Node.js 24.

Khi repository được đưa lên máy chủ Git, sao chép URL clone trên trang repository và thay `URL_REPOSITORY` trong lệnh sau.

```bash
git clone URL_REPOSITORY flip
cd flip
```

Repository trong workspace hiện chưa có remote. Nếu bạn đã có bản sao mã nguồn, hãy mở terminal tại thư mục `flip` và tiếp tục với các bước bên dưới.

## Hướng dẫn chạy trên local

### Khởi tạo PostgreSQL

#### 1. Tạo cơ sở dữ liệu bằng Docker Compose

Mở Docker Desktop. Nếu chưa có file `.env` ở thư mục gốc `flip`, tạo file này với một dòng `POSTGRES_PASSWORD=mật_khẩu_của_bạn` để đặt mật khẩu cho PostgreSQL local. Với database đã chạy trước đó, dùng mật khẩu hiện tại của tài khoản `flip`, vì PostgreSQL chỉ dùng biến này để khởi tạo tài khoản khi volume còn trống.

Từ thư mục gốc, chạy:

```bash
docker compose up -d --wait postgres
docker compose ps postgres
```

Ở lần khởi động đầu tiên, PostgreSQL tạo database `flip` và tài khoản `flip`. Khi container hiển thị trạng thái `healthy`, PostgreSQL sẵn sàng nhận kết nối tại `127.0.0.1:15432`. Docker lưu dữ liệu trong volume `postgres-data`.

#### 2. Cấu hình kết nối cho backend

Nếu chưa có `backend/.env.local`, chạy lệnh sau từ thư mục gốc trong PowerShell:

```powershell
Copy-Item backend/.env.example backend/.env.local
```

Mở `backend/.env.local` và thay `YOUR_PASSWORD` trong `DATABASE_URL` bằng mật khẩu đã đặt trong file `.env` ở thư mục gốc. Nếu mật khẩu chứa ký tự đặc biệt, hãy mã hóa URL cho phần mật khẩu trong `DATABASE_URL`. Git bỏ qua cả `.env` ở thư mục gốc và `backend/.env.local`.

Nếu dùng PostgreSQL cài sẵn, hãy tạo database `flip` và đặt `DATABASE_URL` theo máy chủ, cổng và tài khoản của bạn.

#### 3. Kiểm tra kết nối

Chạy backend theo hướng dẫn bên dưới, rồi mở [endpoint kiểm tra PostgreSQL](http://localhost:3000/api/health/database). HTTP 200 với `{"status":"ok"}` xác nhận backend đã truy vấn được cơ sở dữ liệu. Nếu nhận HTTP 503, kiểm tra trạng thái container và giá trị `DATABASE_URL`, sau đó khởi động lại backend nếu vừa sửa file cấu hình.

Để tạm dừng PostgreSQL, chạy `docker compose stop postgres`. Dữ liệu vẫn nằm trong volume và được dùng lại khi khởi động lần sau.


### Backend

Từ thư mục gốc, mở một terminal và chạy:

```bash
cd backend
npm ci
npm run dev
```

Mở [endpoint kiểm tra trạng thái](http://localhost:3000/api/health) để kiểm tra máy chủ. Phản hồi dự kiến chứa `"status": "ok"`.

### Mobile

Tạo file `mobile/.env.local` với nội dung sau rồi điền giá trị. Các biến đều không bắt buộc khi chỉ chạy bằng Expo Go:

```bash
# Địa chỉ backend. Bỏ trống để dùng địa chỉ LAN của máy chạy Metro, cổng 3000.
# EXPO_PUBLIC_API_URL=http://192.168.1.10:3000

# Google Sign-In: OAuth client loại "Web application", trùng với GOOGLE_CLIENT_IDS của backend.
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=

# Facebook Login: App ID (Settings > Basic) và Client token (Settings > Advanced).
FACEBOOK_APP_ID=
FACEBOOK_CLIENT_TOKEN=

# Chỉ cho iOS: "iOS URL scheme" của OAuth client iOS.
# GOOGLE_IOS_URL_SCHEME=com.googleusercontent.apps.1234567890-xyz
```

Sau khi sửa file này, khởi động lại `npx expo start`. Git bỏ qua `mobile/.env.local`.

Từ thư mục gốc, mở một terminal khác và chạy:

```bash
cd mobile
npm ci
npm start
```

Quét mã QR hiện trong terminal bằng Expo Go trên điện thoại, hoặc nhấn `a` để mở trình giả lập Android đã cài đặt. Trên macOS có Xcode, nhấn `i` để mở trình mô phỏng iOS.

App tự dùng địa chỉ LAN của máy đang chạy Metro với cổng 3000 để gọi backend, nên điện thoại và máy tính cần cùng một mạng Wi-Fi. Đặt `EXPO_PUBLIC_API_URL` chỉ khi backend chạy ở nơi khác.

Đăng nhập Google và Facebook dùng module native nên không chạy trong Expo Go. Để thử hai tính năng này, cài bản development build (xem mục bên dưới).

## Build bằng EAS

Cấu hình build nằm trong `mobile/eas.json`, gồm 3 profile, đều ra file APK cho Android:

| Profile | Dùng để | Cách chạy |
| --- | --- | --- |
| `development` | Lập trình viên thử Google/Facebook | Cài APK, rồi chạy `npx expo start` trên máy tính; app tải code từ Metro |
| `preview` | Gửi cho người dùng thử | Cài APK là chạy, không cần Metro |
| `production` | Bản phát hành | Cài APK là chạy |

Người dùng thử không cần tài khoản Expo: sau khi build xong, gửi họ link tải APK mà EAS trả về.

### 1. Chuẩn bị

Người chạy build cần tài khoản Expo có quyền với project EAS. Trên máy, chạy:

```bash
npm install -g eas-cli
eas login
```

Project EAS không ghi cứng trong `app.json` mà đọc từ `mobile/.env.local`, nên mỗi người có thể build bằng tài khoản của mình:

```bash
# Tài khoản hoặc organization Expo sở hữu project, và ID project (trang project trên expo.dev).
EXPO_OWNER=ten-tai-khoan-hoac-org
EAS_PROJECT_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
```

Chưa có project thì để trống hai biến, chạy `eas init` trong `mobile` để tạo, rồi chép `owner` và `projectId` mà lệnh in ra vào `.env.local`. Nếu cả nhóm build chung một project, nên tạo Expo organization, mời các thành viên vào, và dùng tên organization làm `EXPO_OWNER`.

### 2. Khai báo biến môi trường trên EAS

**EAS không đọc `mobile/.env.local`.** Git bỏ qua file này nên nó không được tải lên máy build. Thiếu biến thì bản build sẽ thiếu cấu hình Facebook, còn bản `preview`/`production` sẽ thiếu luôn client ID của Google.

Khai báo từng biến cho mỗi profile bạn dùng (`development`, `preview`, `production`). Mỗi môi trường chỉ cần khai báo một lần:

```bash
cd mobile
eas env:create --environment preview --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value "..." --visibility plaintext
eas env:create --environment preview --name FACEBOOK_APP_ID --value "..." --visibility plaintext
eas env:create --environment preview --name FACEBOOK_CLIENT_TOKEN --value "..." --visibility sensitive
eas env:create --environment preview --name EXPO_PUBLIC_API_URL --value "https://..." --visibility plaintext
eas env:create --environment preview --name EXPO_OWNER --value "..." --visibility plaintext
eas env:create --environment preview --name EAS_PROJECT_ID --value "..." --visibility plaintext
```

Lặp lại với `--environment development`. Kiểm tra lại bằng `eas env:list --environment preview`.

- Biến `EXPO_PUBLIC_*` được nhúng vào app, ai có APK cũng đọc được, nên không đặt bí mật vào đây.
- `GOOGLE_IOS_URL_SCHEME` chỉ cần khi build iOS.
- **`EXPO_PUBLIC_API_URL` là bắt buộc cho `preview` và `production`.** Hai bản này không có Metro nên app không tự tìm được backend. Địa chỉ phải là backend mà điện thoại người dùng thử truy cập được qua Internet và dùng `https://`, vì bản release Android chặn `http://`. Có thể dùng backend đã deploy, hoặc tạm thời dùng tunnel như Cloudflare Tunnel hoặc ngrok trỏ về máy chạy backend. Bản `development` có thể bỏ biến này để dùng địa chỉ LAN như khi chạy local.

### 3. Đăng ký chữ ký app với Google và Facebook

APK do EAS ký bằng keystore của EAS, khác keystore debug trên máy. Lấy SHA-1 của keystore đó bằng:

```bash
eas credentials -p android
```

- **Google Cloud Console**: tạo, hoặc sửa, một OAuth client loại Android với package `com.traidepbk.flip` và SHA-1 ở trên. Nếu thiếu bước này, đăng nhập Google báo `DEVELOPER_ERROR`.
- **Facebook Developers** (Settings > Basic > Android): đặt package `com.traidepbk.flip`, class `com.traidepbk.flip.MainActivity`, và key hash tương ứng với SHA-1 trên. Để có key hash, chuyển SHA-1 từ hex sang base64. Nếu thiếu, Facebook báo `Invalid key hash`. Khi app Facebook còn ở chế độ Development, chỉ những người được thêm vào mục Roles mới đăng nhập được.

Backend cũng phải có `GOOGLE_CLIENT_IDS`, `FACEBOOK_APP_ID` và `FACEBOOK_APP_SECRET` khớp với app (xem `backend/.env.example`).

### 4. Build

```bash
cd mobile
eas build -p android --profile preview
```

Thay `preview` bằng `development` để build bản cho lập trình viên. Khi build xong, EAS in ra link và mã QR để tải APK. Mỗi lần thêm hoặc đổi package native hay đổi biến môi trường, cần build lại. Nếu chỉ sửa code JS, bản `development` chỉ cần chạy lại `npx expo start`.
