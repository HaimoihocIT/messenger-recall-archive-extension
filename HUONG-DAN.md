# Messenger Local 0.3.0 · Facebook và Messenger

Lưu bản sao văn bản và ảnh tải được trước khi bị thu hồi. Dữ liệu ở hồ sơ trình duyệt trên máy; không có máy chủ nhận lịch sử chat.

## Để Facebook mở có đủ không?

- **Facebook mở với khung chat nổi như ảnh bạn gửi:** bản mới có bộ nhận diện riêng cho các khung này. Không bắt buộc mở thêm tab Messenger. Giữ khung chat cần lưu đang mở và không thu nhỏ.
- **Chỉ mở bảng tin, không mở chat:** chưa bảo đảm ghi được tin. Có bộ quan sát sự kiện bổ sung theo ý tưởng của ZIP cũ, nhưng nó chỉ hoạt động khi trang còn cung cấp các module tương thích. Đừng dựa vào nó để ghi toàn bộ cuộc trò chuyện chưa mở.
- **Mở cuộc trò chuyện ở Facebook Messages/Messenger:** cũng được hỗ trợ.
- Bạn không phải luôn nhìn vào tab; nhưng tab ngủ, máy ngủ, mất mạng, đóng trình duyệt hoặc nội dung chưa tải có thể làm bỏ lỡ tin.
- Sidebar Messenger tích hợp trong Opera chưa được kiểm chứng. Hãy dùng tab thường.

## Đã cài 0.2.x: cập nhật để giữ lịch sử

1. Xuất JSON để có bản dự phòng nếu cần. **Không gỡ tiện ích và không xóa kho**.
2. Giải nén ZIP 0.3.0. Chép toàn bộ tệp trong thư mục `messenger-local-v2` vào **đúng thư mục extension bạn đang cài**, chọn thay thế tệp; nhớ chép cả `emoji.js`, `sender.js` và `image-capture.js`.
3. Trong `opera://extensions` hoặc `chrome://extensions`, bấm **Reload / Tải lại** trên extension hiện có. Xác nhận phiên bản **0.3.0**. Nếu không nhớ thư mục đang cài, xem đường dẫn trong Details/Developer mode.
4. Tải lại tab Facebook bằng Ctrl+R và tải lại trang Kho tin nhắn. Giữ một ảnh chưa thu hồi đang hiển thị trong chat, bật lưu ảnh và đợi kiểm tra kho.

Chép đè đúng thư mục giữ ID và kho hiện tại; đã thử nâng từ 0.2.1 lên 0.3.0 với 35 tin giả lập và giữ nguyên dữ liệu/cài đặt. Nếu chọn Load unpacked ở một thư mục khác thì có thể thành tiện ích khác với kho mới.

## Cài bản mới trên Opera

1. Nếu có dữ liệu cần giữ trong bản cũ: mở kho cũ và xuất JSON trước. Tắt bản cũ trong trang quản lý extension. Không cần gỡ/xóa dữ liệu của bản cũ.
2. Giải nén `messenger-local-0.3.0.zip` vào thư mục cố định.
3. Mở `opera://extensions`, bật **Developer mode**, chọn **Load unpacked**.
4. Chọn thư mục `messenger-local-v2` chứa trực tiếp `manifest.json`.
5. Mở Facebook trong tab thường, nhấn **Ctrl + R**, rồi mở khung chat cần theo dõi như ảnh bạn gửi.
6. Bấm biểu tượng **Messenger Local 0.3**, bật lưu, kiểm tra dòng **Đã nhận diện ... khung chat** và số dòng đọc được.
7. Gửi tin thử. Mở kho và xác nhận đã có nội dung trước khi thu hồi. Bản sao vẫn ở trong kho sau khi tin gốc bị gỡ.

Chrome dùng `chrome://extensions`, Edge dùng `edge://extensions`, Brave dùng `brave://extensions`, thao tác tương tự. Đã nạp và kiểm tra cơ chế trên cả Chrome và Opera bằng hồ sơ riêng với trang chat mô phỏng; chưa kiểm tra trên tài khoản Messenger đăng nhập thật của bạn.

Do thư mục cài khác nhau, trình duyệt có thể cấp ID mới và tạo kho mới. Bản này không tự nhập kho JSON từ bản cũ. Giữ bản cũ ở trạng thái tắt nếu cần xem/xuất lịch sử trước đây; không bật nhiều bản cùng lúc khi thử.

Nếu cập nhật bằng cách chép tệp mới vào đúng thư mục đã cài thì nhấn **Reload** cho extension và tải lại các tab Facebook/Messenger. Không chọn nhầm thư mục con hoặc một tệp riêng lẻ.

## Những gì đã thay đổi

- Nạp bộ đọc cả trên bảng tin Facebook, sửa giới hạn bản cũ chỉ nạp ở `/messages/...`.
- Nhận diện chat nổi theo khung nhập và vùng tin, có thể theo dõi nhiều khung cùng lúc.
- Khi trang không lộ mã cuộc trò chuyện, tạo danh tính riêng cho từng cửa sổ/phiên. Hai người trùng tên không được gộp chỉ vì tên giống nhau. Kho sẽ hiển thị nhãn **Cửa sổ tạm**; tải lại hoặc mở lại khung có thể tạo mục mới.
- Bộ quan sát sự kiện viết lại sạch theo ý tưởng ZIP: chỉ thử dùng module tương thích đã có trên trang, giữ cách hoạt động của hàm gốc. Không thay nội dung render của Messenger, không lấy token, không ghi cứng ID, không mở quảng cáo hoặc tải mã ngoài.
- Nếu bộ sự kiện báo không tương thích, bộ đọc khung chat tiếp tục độc lập. Hai nguồn có thể tạo hai bản quan sát riêng của cùng tin; chưa tự gộp khi không đối chiếu được danh tính chắc chắn.
- Có chẩn đoán tab, tự kiểm tra kho và nút sao chép chẩn đoán đã lọc dữ liệu riêng tư.

## Lưu và xem ảnh

Mặc định bật **Lưu ảnh tải được về máy**. Khi đọc được ảnh đính kèm trong khung chat, tiện ích thử tải ảnh từ máy chủ ảnh Facebook. Chỉ khi byte ảnh đã lưu thành công thì bạn mới có bản xem lại độc lập với đường dẫn gốc.

- Tối đa 4 ảnh mỗi tin; mỗi bản ảnh lưu không quá 1 MiB; định dạng PNG, JPEG, WebP, GIF. Kho tổng cộng giới hạn thử nghiệm 8 MiB.
- Ảnh đang hiện có thể là ảnh thu nhỏ, không bảo đảm ảnh gốc. Không tự mở trình xem ảnh hoặc tải mọi tệp trong lịch sử.
- Bản 0.2.1 đọc thêm ảnh blob cùng origin và raster data đang được trang giải mã. Khi có thể, ảnh được thu nhỏ cạnh dài tối đa 1280px, bản lưu tối đa 1 MiB. Ảnh thu hồi trước khi tải xong, ảnh bị chặn đọc pixel hoặc vượt khả năng xử lý vẫn có thể không lưu được. Kho sẽ ghi thông báo thay vì giả vờ có bản ảnh.
- Bỏ avatar, sticker, emoji và hình xem trước liên kết theo các dấu hiệu nhận diện được. Giao diện thay đổi có thể làm nhận diện sai hoặc bỏ sót.
- Đối với ảnh cần tải qua mạng: chỉ tải từ HTTPS `*.fbcdn.net` và `*.fbsbx.com` (ảnh gốc tối đa 8 MiB, có thể thu nhỏ trong worker), không đính kèm cookie, không theo chuyển hướng. Không lưu URL ảnh có chữ ký hoặc blob URL vào kho; chỉ lưu dữ liệu raster. Ảnh blob cùng origin được đọc từ pixel đã giải mã trong tab, không chụp màn hình. GIF có thể chỉ giữ một khung hình khi được chuyển sang bản raster tĩnh.
- Không gửi lịch sử lên các máy chủ này. Các kết nối đó là yêu cầu tải ảnh đang được tham chiếu trong chat. Bản văn bản thuần không cần các yêu cầu tải ảnh này.
- Không lưu video, ghi âm hoặc tệp. Nếu tắt lưu ảnh, văn bản vẫn được lưu; tin chỉ có ảnh có thể hiện thông báo chưa lưu ảnh.

## Thu hồi và các giới hạn

- Chỉ lấy lại bản đã lưu, không khôi phục tin bị gỡ từ trước khi cài hoặc trước khi kịp ghi.
- Lưu cả văn bản gửi và nhận khi đọc được. Giữ phiên bản văn bản đầu tiên với cùng mã tin, không lưu đầy đủ lịch sử chỉnh sửa.
- Nhãn thu hồi chỉ khi có dấu cấu trúc rõ ràng và mã tin ổn định, hoặc sự kiện thu hồi tương thích. Dòng chữ đơn thuần hoặc tin biến mất khi cuộn không đủ kết luận. Bản sao có thể vẫn xem được dù không có nhãn thu hồi.
- Tin có thể trùng sau khi tải lại nếu trang không cung cấp mã ổn định. Hai nguồn quan sát hoặc hai cửa sổ không đối chiếu được cũng được giữ riêng.
- Thời gian ghi là lúc tiện ích lưu bản quan sát, không phải chứng cứ về giờ gửi. Tên và giờ gửi có thể không xác định được.
- Văn bản tối đa 20.000 ký tự. Không đọc tin nhắn trong ứng dụng điện thoại.
- Không tự xác định việc đổi tài khoản trong cùng hồ sơ trình duyệt. Nên dùng hồ sơ riêng cho từng tài khoản.

## Khi không ghi được

1. Dùng tab thường, không phải sidebar Opera. Tải lại tab sau khi cài hoặc cập nhật.
2. Mở khung chat, bật ghi. Bấm **Chạy kiểm tra** trong popup.
3. Kiểm tra kho cục bộ thành công chỉ xác nhận khả năng lưu, không chứng minh Messenger gửi đủ tin.
4. Nếu có khung nhưng 0 dòng đọc được, giao diện có thể khác bộ nhận diện. Thử cuộc trò chuyện ở trang đầy đủ hoặc gửi tin mới.
5. Bấm **Sao chép chẩn đoán** và gửi nội dung đó khi báo lỗi. Nội dung chỉ gồm phiên bản, loại trang, số khung/dòng/bản ghi, kết quả kho và trạng thái bộ quan sát. Không gồm nội dung/tên/mã cuộc trò chuyện, URL chi tiết, ảnh hoặc token. Nếu không cho sao chép tự động, chọn chữ trong ô dự phòng và nhấn Ctrl+C.

## Quản lý dữ liệu

Chỉ dùng `chrome.storage.local`, không dùng đồng bộ đám mây, analytics, CDN mã nguồn hoặc máy chủ riêng. Quyền đọc trang Facebook/Messenger là cần thiết để nhận diện chat nổi; quyền máy chủ ảnh dùng tải bản ảnh. Dữ liệu chưa được mã hóa bằng mật khẩu riêng; người truy cập hồ sơ trình duyệt có thể đọc nó.

Đóng trình duyệt không xóa kho. Gỡ tiện ích sẽ xóa kho của nó. Tệp JSON xuất ra là bản riêng do bạn quản lý và có cả ảnh dạng base64 nếu có. Xóa bản lưu không xóa tin trên Facebook.

Xóa một cuộc trò chuyện hoặc xóa tất cả sẽ đồng thời tạm dừng ghi để tránh tự ghi lại ngay. Khi bật lại hoặc tải lại Facebook, nội dung còn hiện có thể được lưu lại. Khi đầy, tiện ích giữ bản cũ, giữ văn bản/ảnh mới còn vừa dung lượng khi có thể, báo thiếu chỗ và dừng ghi; hãy xuất/xóa bớt rồi bật lại.

## Mã nguồn và kiểm tra

`emoji.js` và `sender.js`: đọc emoji và bằng chứng người gửi; `core.js`, `image-capture.js` và `content.js`: đọc khung chat, pixel ảnh cục bộ và cầu nối; `legacy-observer.js`: bộ quan sát sự kiện tùy khả năng trang; `store.js` và `background.js`: phân quyền, tải ảnh và lưu cục bộ; `popup.*` và `history.*`: giao diện. Xem `KIEM-THU.md` để biết phần đã kiểm tra và phần chưa xác nhận.

Đây là bản thử nghiệm độc lập, không phải sản phẩm Meta, không bảo đảm ghi mọi tin hoặc phục hồi tin cũ. Các cơ chế đã được kiểm tra bằng trang và module mô phỏng; chưa thay thế phép thử trên tài khoản thật.

## Bản vá ảnh 0.2.1

- Đọc blob/data raster ảnh trong tab, giữ CDN fallback; theo dõi ảnh tải xong và nguồn ảnh thay đổi.
- Bật lưu ảnh sẽ thử lại các ảnh vẫn còn trong khung, không tạo tin trùng chỉ vì đổi cài đặt trong cùng phiên.
- Thử lại lỗi có giới hạn 3 lần; tắt/bật lưu ảnh để thử lại nếu ảnh vẫn còn.
- Điền ảnh vào bản tin đã lưu, giữ nguyên văn bản đầu tiên; hiện lỗi ảnh đến sau bản văn bản; có thể thêm ảnh còn thiếu của tin nhiều ảnh.
- Chẩn đoán v2 có số img nhìn thấy, ứng viên, loại blob/CDN/data, số lần đọc thành công/lỗi. Các số ready/failed là chẩn đoán đường đọc; chỉ số ảnh trong kho mới xác nhận ảnh đã lưu.
- Không phục hồi được ảnh đã thu hồi trước khi lưu. Bật checkbox là cho phép lấy ảnh, không tự tạo bản sao của ảnh đã mất.

## Emoji trong bản 0.3.0

- Giữ emoji Unicode trong văn bản, gồm chuỗi gia đình ZWJ, màu da, cờ và phím số.
- Emoji được trang dựng thành ảnh nhỏ/role img có alt hoặc nhãn phù hợp được đổi thành ký tự tại đúng vị trí trong câu, không lưu URL tài nguyên emoji.
- Một số nhãn thông dụng được ánh xạ sang ký tự; nhãn emoji rõ ràng nhưng chưa có ánh xạ được giữ dạng `[Emoji: nhãn]`, không tự đoán hình.
- Tin chỉ chứa emoji cũng được lưu khi nhận diện được. Emoji không bị tính nhầm thành ảnh chụp trong số ảnh đã lưu.
- Bỏ avatar, nút thanh công cụ, reaction thả vào tin, sticker và bản nháp. Bản này chưa lưu sticker/reaction; emoji không có nhãn và không trích xuất được vẫn có thể bỏ sót.

## Người gửi trong bản 0.3.0

- Ưu tiên tên ở chính dòng tin, nhãn trợ năng của người gửi, avatar gửi tin và dấu chiều tin gửi/nhận. Không lấy người được trích dẫn trong trả lời hoặc avatar đã xem làm người gửi.
- Có bằng chứng tin của tài khoản đang đăng nhập: hiện **Bạn** và **Bạn gửi**.
- Tin đến: hiện tên khi có dữ liệu; nếu chỉ suy ra từ bố cục thì hiện **Người bên kia** hoặc **Người gửi trong nhóm**, kèm **Suy đoán** và nhãn **Tin nhận**.
- Chỉ dùng tên người ở đầu cuộc trò chuyện cho suy đoán khi có dữ liệu xác nhận đó là chat 1:1. Không dùng tên nhóm làm tên người gửi.
- Không đủ bằng chứng: giữ **Chưa xác định người gửi**. Tên đã lưu từ bản cũ chưa có metadata được giải thích là tên cũ, không tự coi đã xác minh.
- Khi cùng mã tin/cửa sổ còn đối chiếu được, tên người gửi có bằng chứng tốt hơn được điền vào bản đã lưu mà không đổi văn bản đầu tiên/thời gian lưu hoặc tạo thêm tin. Không ghi đè tên chắc chắn bằng một suy đoán yếu hơn.
- Các bản cũ thiếu emoji/tên mà không còn nguồn đối chiếu không thể tự phục hồi. Sau Reload và Ctrl+R, hãy gửi tin mới để kiểm tra hai tính năng.
- Đây là nhận diện từ giao diện/sự kiện của trang, không phải xác minh danh tính độc lập. Bản suy đoán được đánh dấu rõ để bạn tự đánh giá.
