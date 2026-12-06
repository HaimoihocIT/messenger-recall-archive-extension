# Kết quả kiểm tra Messenger Local 0.3.0

Ngày kiểm tra: 02/12/2026. Windows; Chrome 158.0.8127.89 và Opera cài trên máy với Chromium 157.0.8103.79. Các trình duyệt được chạy bằng hồ sơ thử riêng, không đọc hồ sơ/tài khoản đang sử dụng.

## Lưu trữ, phân quyền và bộ quan sát sự kiện

37 kiểm thử tự động đạt:

- Trang web chỉ được gửi bản quan sát và đọc trạng thái ghi; không được đọc/xuất/xóa kho hoặc tự kiểm tra kho.
- Chặn origin/iframe ngoài phạm vi; cho phép Facebook feed để đọc chat nổi.
- Kho chỉ cho ngữ cảnh extension tin cậy truy cập; phép thử ghi/đọc/xóa khóa thử hoạt động.
- Ghi đồng thời, lỗi lưu, xóa/tạm dừng, thay phiên ghi và chặn gói tin cũ.
- Giữ bản văn bản đầu tiên; không coi cuộn khỏi màn hình là thu hồi.
- Tải raster từ URL CDN cho phép; không đính kèm cookie, không theo redirect, không giữ signed URL trong kho; byte ảnh còn sau thu hồi.
- Chặn tên miền giả, URL có tài khoản/port khác; không tải khi dừng, sai epoch hoặc tắt ảnh.
- Chặn định dạng SVG/không phải raster và ảnh CDN gốc quá 8 MiB; ghi lỗi nhìn thấy được.
- Dung lượng: giữ ảnh cũ, giữ văn bản và ảnh mới còn vừa khi có thể; báo thiếu chỗ và tạm dừng.
- Bộ sự kiện giữ nguyên this/arguments/return/Promise/exception của hàm gốc, không đệm tin khi dừng, chỉ gửi sự kiện đúng epoch.
- Không có module tương thích: dừng thăm dò sau 10 lần, DOM capture tiếp tục độc lập.

## Bộ nhận diện trang mô phỏng

Đạt: chat nổi trên Facebook không có đường dẫn thread, hai người trùng tên tách riêng, tái sử dụng pane khi đổi tên, bộ nhập bài viết/bình luận/bản nháp/menu không bị lưu, ảnh trong tin được nhận diện và avatar bị bỏ, dấu thu hồi có cấu trúc, chuyển cuộc trò chuyện không trộn tin, cầu nối sự kiện có kiểm tra origin/epoch.

## Giao diện

Đạt: 203 tin phân trang, tìm tiếng Việt không dấu, lọc, hiển thị HTML như chữ thuần, chỉ hiện raster data URL trong kho (không tải ảnh từ URL ngoài), xóa kèm tạm dừng, bật/tắt ảnh, chẩn đoán không có tên/mã/nội dung/ảnh/token, clipboard dự phòng, trường hợp không có tab URL, trạng thái lỗi/trống và bố cục hẹp 640px. Không có lỗi JavaScript trong các trang thử.

## Tích hợp trên Chrome và Opera thật

Nạp extension Manifest V3 thật vào mỗi trình duyệt, với trang Facebook và module Messenger **mô phỏng**, không đăng nhập. Cả hai đều đạt:

1. Tự nạp content script trên bảng tin Facebook.
2. Không lưu nội dung bảng tin/bản nháp.
3. Tách hai chat nổi cùng tên và lưu tin đúng khung.
4. Lưu byte ảnh và văn bản, giữ nguyên sau khi thay bằng dấu thu hồi.
5. MAIN-world observer bắt được sự kiện từ module thử và dấu thu hồi; hàm gốc vẫn trả kết quả cũ.
6. Tạm dừng ngăn bản ghi mới từ cả DOM và sự kiện.
7. Trang kho hiển thị ảnh cục bộ.
8. Đóng và mở lại toàn bộ trình duyệt với cùng hồ sơ thử: văn bản, byte ảnh và cài đặt dừng vẫn còn.

Đường tải ảnh được thử với byte raster giả lập tại ranh giới fetch; chưa xác nhận các URL ảnh thật trên Facebook đều tải được. Bộ quan sát nội bộ được thử với module giả, chưa chứng minh module cũ còn tồn tại trên tài khoản thật.

## Giới hạn của kết quả

Không dùng tài khoản Facebook/Messenger thật trong các phép thử. Ảnh chụp màn hình của người dùng chỉ cho biết hình dạng giao diện, không cung cấp cấu trúc DOM. Giao diện hiện tại của Meta có thể khác bộ thử, nhất là phiên bản theo từng tài khoản/ngôn ngữ. Không bảo đảm ghi được mọi tin khi tab ngủ, chat chưa mở, tin thu hồi quá nhanh hoặc máy offline.

Hãy làm phép thử gửi tin → xác nhận có trong kho → thu hồi. Nếu không ghi được, dùng **Chạy kiểm tra** và **Sao chép chẩn đoán** trong popup để phân biệt lỗi kết nối, lưu trữ và nhận diện khung chat.

## Kiểm tra riêng bản vá ảnh 0.2.1

9 kiểm thử mới đạt về cập nhật lỗi vào bản văn bản đã lưu, điền ảnh sau khi thử lại, giữ byte ảnh/nội dung/trạng thái thu hồi, gộp ảnh thành công từng phần, bảo toàn byte cũ khi gần đầy, kiểm tra chữ ký raster/MIME và giới hạn byte ảnh do DOM cung cấp. SVG giả PNG và dữ liệu local từ nguồn legacy bị từ chối.

Fixture trong Chrome đọc được blob cùng origin thật từ pixel HTMLImageElement, thu nhỏ ảnh 1600x1000, không đưa raw blob URL qua IPC; kiểm tra tải muộn, src/load, tắt/bật cùng row ID, giới hạn ba lần thử lỗi worker, bỏ avatar/blob ngoài origin, và các thống kê ảnh không có dữ liệu riêng tư. UI test ảnh/chẩn đoán mới và hồi quy giao diện đều đạt.

Tích hợp lại trên cả Chrome và Opera thật với trang thử: đọc blob bằng renderer -> gửi raster vào worker -> lưu -> hiện ở gallery; bật lưu sau khi đã nhìn thấy ảnh vẫn cập nhật đúng một bản tin; dữ liệu còn sau khi khởi động lại trình duyệt. Worker thu nhỏ được một PNG nhiễu lớn hơn 1 MiB thành JPEG dưới 1 MiB. Vẫn chưa kiểm tra cấu trúc ảnh trên Facebook đăng nhập thật của người dùng.

Nâng cấp thực tế trong một hồ sơ Chrome thử từ mã ZIP 0.2.0 sang 0.2.1 tại cùng thư mục: ID extension không đổi; 35 tin giả lập và cài đặt giữ nguyên. Không thử trên kho thật của người dùng.

## Kiểm tra riêng emoji 0.3.0

Fixture Chrome đạt: Unicode ZWJ/màu da/cờ/keycap, thứ tự chữ + img alt/role img, emoji-only, alias rõ ràng và nhãn chưa biết; bỏ draft/reaction/button/avatar/sticker/ẩn. Không lưu URL emoji. Sau tích hợp, ảnh emoji không bị gửi vào pipeline tải ảnh thông thường.

## Kiểm tra riêng người gửi 0.3.0

Fixture Chrome đạt: tên dòng, mã tin lồng trong row, nhãn gửi/nhận, avatar tiếng Việt/Anh, tác giả nhóm rõ ràng, loại trừ tác giả reply/receipt/tiêu đề website; suy đoán hình học có nhãn; không dùng tên hội thoại đơn thuần để kết luận người gửi.

4 unit test mới đạt về nâng thông tin unknown→inferred→explicit, chống ghi đè tên chắc chắn bằng bằng chứng yếu/xung đột, bổ sung metadata sau thu hồi và làm sạch trường không hợp lệ. Văn bản/thời gian/byte ảnh cũ không bị thay đổi. Hồi quy kho, ảnh và legacy vẫn đạt (37 unit test tổng cộng).

UI mới đạt: Bạn gửi/Tin nhận, tên trực tiếp, nhãn Suy đoán, unknown/legacy, bdi và RTL, emoji gia đình trong nội dung, cập nhật metadata qua storage.onChanged, chẩn đoán v3 chỉ gồm số lượng và toàn bộ hồi quy ảnh/tìm kiếm/xuất/xóa.

Chrome và Opera thật với trang chat thử đều đạt: `Hello <img alt=😂>!` lưu/hiện thành `Hello 😂!`; emoji-only `👍` của tài khoản nhận nhãn Bạn; incoming aria label lấy tên Linh; dòng tin không có stable ID được bổ sung tên Ngọc mà vẫn giữ cùng key/firstSeen và không trùng. Text/ảnh/blob/pause và dữ liệu sau khởi động lại đều đạt.

Nâng tại cùng thư mục/hồ sơ từ ZIP 0.2.1 lên 0.3.0 giữ cùng extension ID, nguyên 35 tin giả lập và cài đặt. Các thử nghiệm vẫn chưa kiểm tra Facebook đăng nhập thật; khả năng nhận diện tên/emoji phụ thuộc DOM mà tài khoản được cung cấp.
