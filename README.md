# Messenger Local Archive

Tiện ích cho Chrome và Opera giúp lưu bản sao tin nhắn khi chúng xuất hiện trong Facebook hoặc Messenger trên máy tính. Nếu một tin bị thu hồi sau khi tiện ích đã lưu, bạn vẫn có thể xem bản sao trong **Kho tin nhắn**.

## Tính năng

- Lưu văn bản, emoji và ảnh đính kèm mà tiện ích đọc được từ cuộc trò chuyện. Emoji có thể được lưu dưới dạng ký tự hoặc nhãn.
- Hiển thị **Bạn gửi** hoặc **Tin nhận** khi xác định được chiều của tin, và tên người gửi khi có dữ liệu. Thông tin suy ra từ bố cục có nhãn **Suy đoán**.
- Tìm theo nội dung hoặc người gửi, lọc theo cuộc trò chuyện, xuất JSON và xóa bản lưu.
- Lưu dữ liệu trong hồ sơ trình duyệt bằng `chrome.storage.local`. Tiện ích không gửi lịch sử lên máy chủ và không đồng bộ giữa các thiết bị.

## Cài đặt

1. Trên trang repo GitHub, chọn **Code → Download ZIP**, rồi giải nén vào thư mục bạn muốn giữ lâu dài. 
2. Mở `chrome://extensions` trên Chrome hoặc `opera://extensions` trên Opera.
3. Bật **Developer mode**, chọn **Load unpacked** và trỏ đến thư mục chứa trực tiếp `manifest.json`. Nếu tệp này nằm trong `messenger-local-v2`, hãy chọn thư mục con đó. 
4. Tải lại tab Facebook hoặc Messenger bằng **Ctrl + R**. Mở một cuộc trò chuyện rồi bấm biểu tượng **Messenger Local → Mở kho tin nhắn**.

Bản 0.3.0 đã được kiểm thử trên Chrome và Opera bằng trang chat mô phỏng. Bạn có thể cài trực tiếp từ mã nguồn mà không cần chạy lệnh build.

## Sử dụng

Giữ cuộc trò chuyện mở trong một tab thường. Bạn có thể dùng cửa sổ chat nổi trên Facebook hoặc mở cuộc trò chuyện ở trang Messenger. Để lưu ảnh, bật **Lưu ảnh tải được về máy**. Khi thử thu hồi, hãy gửi một tin mẫu và kiểm tra bản sao đã xuất hiện trong kho trước.

Nếu kho chưa có tin mới, mở popup trên tab đang có cuộc trò chuyện và bấm **Chạy kiểm tra**. Khi báo lỗi, dùng **Sao chép chẩn đoán** để gửi phiên bản và số liệu nhận diện. Chẩn đoán không kèm nội dung tin, ảnh hay tên cuộc trò chuyện.

## Cập nhật và giữ lịch sử

Giải nén bản mới và chép đè các tệp vào đúng thư mục đang cài. Giữ nguyên tên và đường dẫn của thư mục đó. Bấm **Reload** ở trang quản lý tiện ích, rồi tải lại tab Facebook/Messenger và trang kho.

Gỡ tiện ích sẽ xóa kho cục bộ của bản cài đó. **Xuất JSON** tạo một tệp riêng có thể chứa nội dung tin và ảnh đã lưu. Hãy giữ tệp này riêng tư khi chia sẻ repo.

## Giới hạn

- Chỉ xem lại được nội dung đã lưu trước khi thu hồi. Nếu tab ngủ, chat chưa mở hoặc ảnh chưa tải xong, tiện ích có thể bỏ lỡ tin.
- Ảnh được lưu tối đa 1 MiB mỗi bản ảnh và 4 ảnh mỗi tin. Kho có giới hạn 8 MiB. Ảnh lớn có thể được thu nhỏ nếu đọc được.
- Bản này chưa hỗ trợ sticker, biểu cảm thả vào tin, video hoặc ghi âm.
- Giao diện Facebook/Messenger có thể thay đổi. Một số tin vẫn có thể hiện **Chưa xác định người gửi**.