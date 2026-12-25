# Kê khai sử dụng AI trong dự án Flip

**Môn học:** Phát triển ứng dụng trên thiết bị di động (CO3043)  
**Nhóm:** L02 – Traidepbk  
**Dự án:** Flip – Ứng dụng kết nối ẩn danh dựa trên vị trí

## 1. Công cụ và phạm vi sử dụng

Trong quá trình thực hiện dự án, nhóm sử dụng ChatGPT, Claude, Cursor, Stitch và Gemini để hỗ trợ phân tích yêu cầu, thiết kế UI/UX, xây dựng kiến trúc, phát triển mã nguồn, kiểm thử, phân tích phản hồi và viết báo cáo. AI đóng vai trò hỗ trợ; các thành viên chịu trách nhiệm lựa chọn giải pháp, hiện thực, tích hợp và kiểm chứng kết quả.

## 2. Mức độ đóng góp của AI

| Mức độ | Mô tả |
| --- | --- |
| L0 | Thành viên tự thực hiện, không có hỗ trợ từ AI. |
| L1 | AI hỗ trợ gợi ý, giải thích, rà soát hoặc sửa lỗi. |
| L2 | AI tạo một phần nội dung hoặc mã nguồn ban đầu; thành viên chỉnh sửa, tích hợp và kiểm chứng đáng kể. |
| L3 | Phần lớn công việc được tạo bởi AI, với sự đóng góp hạn chế của thành viên. |

Ký hiệu L1/L2 thể hiện các công việc trong cùng một hạng mục có mức độ hỗ trợ khác nhau. Bảng kê khai dưới đây không ghi nhận hạng mục ở mức L3.

## 3. Kê khai theo hạng mục

| Hạng mục | Công cụ và mức độ | Hỗ trợ của AI | Đóng góp và kiểm chứng của thành viên | Phụ trách |
| --- | --- | --- | --- | --- |
| Phân tích yêu cầu | ChatGPT, Claude, Cursor — L1 | Gợi ý chức năng, rà soát phạm vi MVP và quy tắc nghiệp vụ. | Phân tích nhu cầu, đánh giá và lựa chọn yêu cầu phù hợp. | Tất cả thành viên |
| Thiết kế UI/UX | ChatGPT, Stitch, Cursor — L1/L2 | Gợi ý bố cục, thành phần giao diện và luồng tương tác. | Xây dựng, chỉnh sửa thiết kế trên Figma và kiểm tra tính nhất quán. | Vân, Trang |
| Kiến trúc hệ thống | ChatGPT, Cursor — L1 | Đề xuất kiến trúc, công nghệ và cách tổ chức mã nguồn. | Đánh giá và lựa chọn kiến trúc phù hợp với dự án. | Vân, Nhi |
| Phát triển Frontend | ChatGPT, Claude — L1/L2 | Gợi ý mã nguồn, xử lý lỗi và tối ưu giao diện. | Hiện thực chức năng, tích hợp API và kiểm thử trên thiết bị di động. | Nhi |
| Phát triển Backend | Claude — L1/L2 | Gợi ý tổ chức API, xử lý nghiệp vụ và sửa lỗi. | Xây dựng, tích hợp và kiểm tra tính đúng đắn của nghiệp vụ. | Trang, Kim |
| Kiểm thử | Cursor — L1/L2 | Gợi ý kịch bản và trường hợp ngoại lệ; viết test tự động, chạy test, rà soát mã nguồn để tìm lỗi và ghi nhật ký vào FLIP_QA. | Xây dựng Test Plan và test case, kiểm tra lại kết quả và lỗi do AI ghi nhận, thực hiện kiểm thử thủ công trên thiết bị. | Vân |
| Phân tích phản hồi | Cursor — L1 | Hỗ trợ tổng hợp, phân loại phản hồi và đề xuất hướng cải tiến sản phẩm. | Trực tiếp thu thập phản hồi, kiểm chứng kết quả phân tích và lựa chọn các cải tiến phù hợp với nhu cầu người dùng. | Vân |
| Viết báo cáo | ChatGPT, Gemini — L1/L2 | Hỗ trợ xây dựng bố cục, soạn thảo và diễn đạt. | Chỉnh sửa nội dung và đối chiếu với kết quả thực tế. | Tất cả thành viên |

### Thành viên chịu trách nhiệm

- **Nguyễn Ngô Uyên Nhi (2312501)**
- **Dương Khả Vân (2313866)** 
- **Lưu Bảo Trang (2413556)**
- **Thân Thiên Kim (2311795)** 

## 4. Rà soát và kiểm chứng kết quả

Nhóm áp dụng các nguyên tắc sau đối với nội dung được AI hỗ trợ:

- **Yêu cầu và thiết kế:** Đối chiếu với phạm vi MVP, quy tắc nghiệp vụ và nhu cầu người dùng trước khi lựa chọn giải pháp.
- **Mã nguồn:** Rà soát logic, điều chỉnh theo kiến trúc dự án, tích hợp và kiểm thử trước khi đưa vào hệ thống.
- **Kiểm thử:** Kiểm tra lại test case, kết quả chạy test tự động và lỗi do AI phát hiện; kết hợp kiểm thử thủ công trên thiết bị.
- **Phản hồi người dùng:** Đối chiếu nội dung tổng hợp với phản hồi thực tế; không sử dụng dữ liệu do AI tạo ra thay cho dữ liệu thu thập từ người dùng.
- **Báo cáo:** Đối chiếu nội dung với mã nguồn, tài liệu dự án và kết quả thực hiện; thành viên phụ trách kiểm tra tính chính xác trước khi nộp.

## 5. Giới hạn và trách nhiệm

AI có thể đưa ra đề xuất không phù hợp với nghiệp vụ, mã nguồn có lỗi hoặc nội dung thiếu chính xác. Vì vậy, kết quả do AI hỗ trợ không được xem là kết quả đã kiểm chứng nếu chưa được thành viên phụ trách rà soát. Nhóm chịu trách nhiệm đối với nội dung báo cáo, mã nguồn, kết quả kiểm thử và sản phẩm được nộp.

Việc kê khai cần được cập nhật nếu phạm vi hoặc mức độ sử dụng AI thay đổi.

## 6. Tài liệu đối chiếu

- [Kho mã nguồn Flip](https://github.com/L02-Traidepbk-MobileDev/flip)
- [GitHub Wiki của dự án](https://github.com/L02-Traidepbk-MobileDev/flip/wiki)
- [GitHub Issues](https://github.com/L02-Traidepbk-MobileDev/flip/issues)
- Báo cáo bài tập lớn, mục Sử dụng AI trong quá trình thực hiện
- Tài liệu kiểm thử và nhật ký FLIP_QA của nhóm