# Báo cáo kiểm thử — RemNote DeepSeek Tutor 1.0.0

## Sửa luồng mở Tutor 1.0.2

Thêm nút sidebar DeepSeek Tutor, tự mở right sidebar một lần trong mỗi phiên,
bắt lỗi lệnh mở và thêm lệnh mở trong pane để chẩn đoán khi sidebar không có.
SDK sandbox thật được khởi tạo trong browser thử nghiệm, chỉ giả lập host RPC:
đã xác minh widget render không dùng preview, đăng ký nút/lệnh, tự mở sidebar,
callback mở sidebar và callback fallback pane. Thêm fallback document cho URL
paired mở cùng một tài liệu nhưng chưa pane nào có focus; không đoán context
khi có nhiều tài liệu khác nhau. Tổng kiểm thử: 22 logic/proxy/release, 6 UI.

Đây là xác minh trong môi trường thử nghiệm, chưa phải điều khiển tab RemNote
của người dùng. CUA vẫn báo browser access host unavailable; Browser connector
vẫn báo USER_NOT_LOGGED_IN trong lần kiểm tra này.

## Bản sửa đóng gói 1.0.1

RemNote từ chối repoUrl của template dù SDK validator báo OK. Bản 1.0.1 đổi sang
repo public riêng `https://github.com/tminhvan2/remnote-deepseek-tutor`, metadata
tác giả `tminhvan2`, patch version 1.0.1. Build bổ sung kiểm tra repo GitHub tồn
tại, public và không phải template; thêm hai kiểm thử regression. Việc upload
ZIP vào RemNote vẫn cần được xác nhận trên giao diện thật.

Ngày: **15/12/2026**, Windows, Node.js 24.13.0, npm 11.6.2.
React 17, TypeScript, Webpack 5.113.0, webpack-dev-server 6.3.0, SDK **0.0.46**.

## Đã xác minh

| Kiểm tra | Kết quả |
| --- | --- |
| TypeScript `npm run check-types` | Đạt |
| Logic + proxy `npm test` | 18/18 đạt |
| Giao diện `npm run test:ui` | 4/4 đạt, trình duyệt Chrome thật, provider mô phỏng |
| SDK manifest validator | Đạt; sửa repoUrl rỗng, tên/version/quyền mới |
| `npm run build` | Tạo dist và PluginZip.zip |
| `npm run verify:build` | Bản production render được, CSS tải đúng, không có API key trong dist |
| Manifest qua CORS origin RemNote | HTTP 200, Access-Control-Allow-Origin đúng https://www.remnote.com |
| Dev server | Biên dịch thành công; URL/cổng hiện ở terminal |
| Kiểm tra giao diện tự động | 1440, 768, 390px; 0 FAIL, 0 WARN |
| Kiểm tra API thật `npm run test:api` | 3/3 luồng đạt qua proxy với key cấu hình cục bộ |

### Logic và proxy

- Chỉ đọc cây document đang mở, không đọc Rem ngoài cây; tránh chu trình.
- Đọc front/back, giới hạn số ký tự, báo cắt context.
- Chỉ gửi Rem/text được chọn khi chọn chế độ vùng chọn.
- Kiểm tra schema điểm và flashcards trước khi dùng.
- Điều chỉnh độ khó và tính chi phí theo usage/rate.
- SSE chịu chia nhỏ UTF-8 và CRLF ở ranh giới byte; từ chối stream thiếu DONE.
- Từ chối proxy HTTP từ xa trước khi gửi token.
- Proxy xác thực Bearer, lọc origin, hỗ trợ preflight Local network access.
- Upstream cố định, không chuyển tools/URL tùy ý, giới hạn payload/output.
- Che nội dung lỗi raw từ provider.
- Tạo thẻ được chọn và lưu ID trước thao tác tiếp theo; mô phỏng lỗi SDK giữa
  chừng và thử lại không tạo trùng Rem.

### Giao diện tự động

Các test Playwright tạo browser profile riêng, không truy cập tài khoản cá nhân.
Xác minh không tràn ngang ở 390/768/1440px; không có runtime page error.
Xác minh chat streaming → nhập đáp án → chấm → tiến độ → thẻ nháp → reload giữ
lịch sử. Lượt đã chấm không được chấm lặp. Thiếu token mở cài đặt và không gửi
request. HTTP 402 hiện lỗi, không tạo câu trả lời hoặc tiến độ giả. Preview không
cho tạo thẻ vào RemNote thật.

### DeepSeek thật

Key do người dùng nhập vào `.env` trên máy. Script chỉ gửi ghi chú từ vựng tự
soạn về từ **abandon**, không gửi tài liệu hoặc KB của người dùng.

| Luồng | Model | Input tokens | Output tokens | Kết quả |
| --- | --- | ---: | ---: | --- |
| Tutor question / SSE | deepseek-flash | 326 | 65 | 65 lần cập nhật nội dung, hoàn tất stream |
| Answer grading / JSON | deepseek-flash | 396 | 76 | JSON hợp lệ, đáp án đúng được đánh giá ≥80% |
| Flashcard suggestions / JSON | deepseek-flash | 396 | 105 | Schema flashcards hợp lệ |
| Tổng | | 1.118 | 246 | Usage API thật, không ước lượng |

Chi phí theo rate mặc định peak/cache miss xấp xỉ **$0.00063**, không phải hóa
đơn thực tế; giá cache/off-peak có thể thấp hơn. Kết quả machine-readable cục
bộ trong `.test-output/live-api.json` (gitignored). Script không log key/prompt.

## Chưa thể xác minh trực tiếp

Browser connector trả `USER_NOT_LOGGED_IN`; CUA trả `browser access host is
unavailable` cả khi kiểm tra lại. Vì vậy chưa thể cài và thao tác plugin trong
tài khoản RemNote, đọc document 504 của người dùng, quan sát Remy trực tiếp,
hoặc tạo flashcards thật trong tài khoản. Không tuyên bố các phần này đã đạt.

Các API đã được đối chiếu type declarations SDK và mô phỏng có kiểm thử, nhưng
vẫn cần xác nhận permission, iframe origin/CSP, Local network access, vị trí
sidebar và việc RemNote tạo card SRS từ descriptor ở môi trường thật.

## Cảnh báo còn lại

- `npm audit`: 11 cảnh báo tổng (9 moderate, 2 high), không còn critical sau
  cập nhật build dependencies. Hai high trong dependency tree runtime liên quan
  `zod` của SDK. Không ép nâng Zod major gây vỡ SDK. Các moderate còn lại ở
  chuỗi dependency của công cụ đóng gói/HTML. Proxy chỉ dùng Node built-ins.
- Webpack có cảnh báo kích thước bundle SDK/React vượt budget mặc định. Build
  vẫn thành công; chưa tối ưu vendor chunks vì cần kiểm tra loader RemNote thật.
- Không có OCR PDF, voice, diagram/whiteboard, image occlusion, đọc Remy API,
  đồng bộ lịch sử đa thiết bị hoặc lịch ôn tập SRS riêng.
- Đánh giá/IPA/ví dụ do AI có thể sai. Cần thử với bài 504 thực tế để hiệu chỉnh
  prompt, khả năng nhận diện từ và mức khó theo trình độ người học.

## Cách kiểm thử tiếp trong RemNote

1. Giữ proxy và dev server chạy, dùng URL gốc hiện ở terminal.
2. Cài/reload plugin và duyệt quyền ReadCreateModify.
3. Mở một Lesson của 504; kiểm tra Ngữ cảnh đúng bài, giới hạn/cắt context.
4. Cấu hình proxy token, hỏi → gợi ý → trả lời → chấm → thử lại → từ kế tiếp.
5. Chuyển document và quay lại để kiểm tra lịch sử độc lập.
6. Tạo thẻ nháp, sửa, bỏ chọn một thẻ; xác nhận rồi kiểm tra nhóm và queue.
7. Xác minh nút đề xuất chưa ghi Rem trước khi xác nhận.

## Nhận xét giao diện

ROUND 2
Seen in one second: Tutor gắn với bài học và từ trọng tâm; có nút bắt đầu rõ.
Idea: Học một từ bằng một câu hỏi, phản hồi và lượt ôn có bằng chứng.
Live thing: hội thoại SSE, chấm câu trả lời và tiến độ từ dữ liệu phiên.
Layout words: header=tên / context=tài liệu / focus=mode+từ / conversation=câu
hỏi / composer=câu trả lời / cards=preview+xác nhận.
Scores (tự đánh giá): design 7 · usability 7.5 · creativity 6 · content 8 → 7.1.
Caps applied: giao diện component sidebar, không áp tiêu chí ảnh landing page.
Remaining: chưa có ảnh đối chiếu Remy thật; cửa sổ sidebar thấp cần cuộn tới
composer, chưa xác minh nhịp học với một Lesson 12 từ thực tế.
Không dùng ảnh ngoài, không có tài sản hình ảnh cần ghi nguồn; preview có nhãn
dữ liệu tự soạn. Các ảnh kiểm tra nằm cục bộ trong `.taste-skill` (gitignored).
