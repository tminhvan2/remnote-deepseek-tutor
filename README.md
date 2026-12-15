# RemNote DeepSeek Tutor v1.0.2

Tutor độc lập sử dụng DeepSeek API, dành cho học từng phần tài liệu và luyện từ
vựng **504 Absolutely Essential Words**. Không sử dụng RemNote AI credits, không
gọi API nội bộ Remy. Bạn trả phí trực tiếp cho DeepSeek theo tài khoản API.

## Cài trên Windows bằng VS Code

Yêu cầu Node.js **24 trở lên**, npm, VS Code và RemNote. `.nvmrc` dùng Node 24.
Giữ nguyên hệ build Webpack tương thích template SDK; không cần Vite.

1. Mở thư mục `E:\test\remnote-plugin` trong VS Code.
2. Mở Terminal → New Terminal (PowerShell), chạy:

```powershell
npm ci
npm run proxy:setup
code .env
```

3. Trong `.env`, điền `DEEPSEEK_API_KEY` lấy từ
   [DeepSeek Platform](https://platform.deepseek.com/api_keys). Không gửi key vào
   chat, không nhập key vào RemNote. Script đã sinh `TUTOR_PROXY_TOKEN` ngẫu nhiên.
   Giữ nguyên token đó. `.env` đã nằm trong `.gitignore`.
4. Chạy proxy ở terminal thứ nhất:

```powershell
npm run proxy
```

5. Mở terminal thứ hai, chạy:

```powershell
npm run dev
```

Server bắt đầu từ `8080`, tự chọn cổng tiếp theo nếu cổng đang bận. Đọc đúng URL
in ở terminal; ví dụ `http://localhost:8081`. Muốn chỉ định cổng:

```powershell
npm run dev -- --port 8081
```

6. Trong RemNote: **Settings → Plugins → Build → Develop from localhost**. Nhập
   URL gốc vừa in, ví dụ `http://localhost:8081`, không thêm `/manifest.json`.
7. Từ bản 1.0.2, Tutor tự mở lần đầu kích hoạt trong mỗi phiên. Có thể bấm nút
   **DeepSeek Tutor** ở sidebar hoặc gọi **Open DeepSeek Tutor** trong Omnibar.
   Nếu right sidebar không mở, dùng **Open DeepSeek Tutor in pane** để mở trong
   một pane. Nút sidebar có thể không được hỗ trợ ở mọi bản RemNote; lệnh Omnibar
   vẫn được giữ. Đây là phiên bản plugin hiện tại, không phải tab AI Tutor của Remy.
   Bấm nút **Cài đặt**, nhập **Proxy URL** `http://127.0.0.1:8787` và sao chép
   `TUTOR_PROXY_TOKEN` từ `.env` vào **Proxy token**. Bấm **Lưu cài đặt**.
   Token proxy giữ trong session SDK; có thể phải nhập lại khi khởi động RemNote.
8. Bấm **Kiểm tra proxy**, mở bài học, bấm **Cập nhật**, rồi **Bắt đầu học**.

Sau khi cấu hình, có thể chạy cả hai server bằng `npm run dev:all`. Dừng bằng
Ctrl+C. Nếu Windows để lại process con giữ cổng, đóng terminal dev cũ trước khi
khởi động lại. Proxy không tự đổi cổng: thay `TUTOR_PROXY_PORT` trong `.env` và
Proxy URL trong sidebar nếu cổng 8787 đang bận.

## Khắc phục lỗi manifest

Lỗi `repoUrl: Invalid url` xuất phát từ template để `repoUrl` trống. Chỉ điền URL
template vẫn chưa đủ: RemNote từ chối upload với lỗi `Repo URL must be your own
public GitHub repo, not the template repo.` Bản 1.0.1 dùng repository public riêng
[tminhvan2/remnote-deepseek-tutor](https://github.com/tminhvan2/remnote-deepseek-tutor).
Lệnh build kiểm tra repo tồn tại, public và không phải template trước khi đóng gói.

Nếu RemNote vẫn hiện tên “Plugin Template”, dừng dev server cũ bằng Ctrl+C,
chạy lại `npm run dev`, kiểm tra đúng URL/cổng. Mở `/manifest.json` phải thấy
`RemNote DeepSeek Tutor`, version `1.0.2`. Sau thay manifest, reload/cài lại
development plugin để RemNote nhận ID và quyền mới.

Nếu terminal báo `EADDRINUSE` khi dùng `--port`, cổng chỉ định đang bị chiếm;
bỏ `--port` để tự chọn cổng. Nếu `npm ci` báo `EPERM ... esbuild.exe`, dừng các
dev server của workspace này và thử lại.

## Học 504 theo từng Lesson

Không đóng gói bản sao toàn bộ sách. Dùng tài liệu bạn có quyền sử dụng.

1. Mở document của **một Lesson**, thay vì cả quyển sách. Nên ghi mỗi từ thành
   một Rem; nghĩa/ví dụ ở mặt sau hoặc Rem con. Plugin đọc cả front và back.
2. Với document nhiều bài, chọn Rem của bài cần học và gọi **Tutor selected
   Rems**. Lệnh chụp vùng chọn trước khi mở sidebar; nếu sidebar đã mở, bấm
   **Cập nhật** để nhận vùng chọn. Vùng chọn text cũng được hỗ trợ.
3. Xem **Ngữ cảnh** để kiểm tra phần sẽ gửi đến DeepSeek. Mặc định tối đa 10.000
   ký tự, 100 Rem, sâu tối đa 5 cấp; không theo portal/reference ra ngoài cây.
   Context luôn được giới hạn; ngôn ngữ/token tiếng Việt được tính khác tiếng Anh.
4. Nếu sách là PDF scan hoặc nội dung Reader không xuất hiện dưới dạng Rem text,
   dán phần văn bản của Lesson trong **Ngữ cảnh → Dùng văn bản này**. V1 không
   trích xuất/OCR toàn bộ PDF và không giả định SDK truy cập nội dung Reader.
5. Chọn **Vocabulary Tutor**, chọn/nhập từ trọng tâm rồi **Bắt đầu học**. Nếu đổi
   từ, dùng **Câu tiếp theo** để nhận câu hỏi cho từ đang nhập; **Từ kế tiếp**
   chuyển sang từ tiếp theo trong danh sách. Danh sách từ gợi ý được
   nhận diện từ tiêu đề Rem, có thể cần nhập tay nếu tài liệu định dạng phức tạp.
6. Tutor luân phiên hỏi nghĩa, gap-fill, collocations và đặt câu bằng ví dụ tự
   soạn. Nhập câu trả lời rồi bấm **Chấm câu trả lời**. Nút **Gửi** dùng cho hội
   thoại tự do và không tự cộng tiến độ.
7. Khi sai, dùng **Gợi ý** và **Thử lại câu này**. Câu đã chấm không được tính
   lại trừ khi chủ động bắt đầu lượt luyện lại. **Câu tiếp theo** tạo câu hỏi
   mới cho trọng tâm hiện tại; bạn có thể nhập lại từ muốn ôn trong ô trọng tâm.
8. **Tiến độ** hiển thị lượt chấm, điểm trung bình, từ đạt ≥80%, từ cần ôn và độ
   khó tự điều chỉnh theo 5 lượt gần nhất. Trạng thái từng từ lấy lượt chấm mới
   nhất; điểm trung bình tính mọi lượt. Đây là đánh giá AI, không phải thống
   kê SRS hay chứng nhận đã thuộc từ lâu dài.

Lịch sử, tiến độ và bản nháp lưu **cục bộ theo ID document** qua SDK, không đồng
bộ giữa thiết bị. Chuyển document tự đổi lịch sử sau tối đa khoảng 4 giây; trước
mỗi request plugin kiểm tra lại document. Khi sửa nội dung trong cùng document,
bấm **Cập nhật**. Văn bản dán/vùng chọn giữ trong ngữ cảnh hiện tại; sau reload
cần chọn/dán lại. Không gửi request AI chỉ vì mở tài liệu.

## Chế độ học

| Mode | Cách dùng |
| --- | --- |
| Socratic Tutor | Hỏi trước, dẫn dắt từng bước |
| Explain | Giải thích ngắn rồi hỏi để kiểm tra |
| Active Recall | Gọi nhớ khi chưa nhìn đáp án |
| Quiz | Từng câu với phương án trả lời |
| Vocabulary Tutor | Nghĩa, ngữ cảnh, collocations, câu tự đặt cho 504 |

Chọn ngôn ngữ, model và độ khó trong Cài đặt. Mặc định dùng `deepseek-flash`;
`deepseek-v4-pro` có thể chọn hoặc nhập tên model DeepSeek khác còn được hỗ trợ.
Model/giá được đối chiếu tài liệu DeepSeek ngày **15/12/2026**. Giá mặc định dùng
peak/cache miss: Flash $0.30 input / $1.20 output mỗi triệu token; Pro $1.32 /
$3.96. Đây là ước tính bảo thủ, có thể chỉnh, không xử lý chiết khấu cache/off-peak.
Chi phí mỗi request được cộng theo đơn giá tại lúc gọi. Lượt hủy/mất mạng có thể
đã bị tính phí nhưng không có usage cuối để ghi nhận. Chưa có thống kê tài khoản
DeepSeek toàn cục. Xem [giá chính thức](https://api-docs.deepseek.com/quick_start/pricing/).

## Flashcards và quyền

**Đề xuất thẻ** chỉ tạo bản nháp. Tab Flashcards cho sửa front/back, chọn từng
thẻ và xem document đích. Chỉ khi bấm **Xác nhận tạo thẻ**, plugin mới gọi SDK
tạo nhóm `DeepSeek Tutor · Flashcards` dưới document hiện tại và các Rem dạng
descriptor có front/back, bật practice. Trạng thái và ID từng Rem được lưu để
thử lại lỗi giữa chừng không tạo trùng. V1 tạo thẻ cơ bản, chưa tạo cloze/image
occlusion và chưa đọc/chỉnh thuật toán ôn tập RemNote.

Manifest yêu cầu `All / ReadCreateModify` để đọc document tùy chọn và cấu hình
các Rem vừa tạo. Không xin quyền Delete hoặc Native. Phạm vi này rộng ở cấp SDK;
mã hiện tại chỉ đọc cây document/vùng chọn và chỉ ghi các Rem do Tutor tạo.
Không sửa ghi chú gốc. Cần người dùng duyệt quyền khi cài vào RemNote.

## Bảo vệ API key và dữ liệu

SDK 0.0.46 công bố session/local/synced storage, không công bố secret vault có
bảo đảm mã hóa. Vì vậy API key chỉ nằm ở biến môi trường/file `.env` của proxy;
không ghi vào frontend bundle, settings, localStorage hoặc history của plugin.
File `.env` là văn bản trên máy, không phải kho bí mật OS: bảo vệ tài khoản và
quyền đọc file Windows; có thể dùng biến môi trường thay file.

Proxy dùng Node built-in, bind `127.0.0.1`, xác thực token ngẫu nhiên, CORS cho
origin RemNote/loopback, upstream cố định `https://api.deepseek.com`, lọc payload,
giới hạn 60.000 ký tự/request, tối đa 2 request đồng thời và 30 request/phút.
Không log key, prompt hoặc nội dung trả lời. Proxy token cho phép gọi API qua
proxy, cũng cần giữ riêng; không chia sẻ token hoặc công khai cổng proxy.

RemNote gửi ngữ cảnh đã chọn và tối đa 16 messages gần nhất tới proxy, rồi
DeepSeek. Chỉ thực hiện khi bạn bấm hành động AI. Nội dung nguồn được đánh dấu
untrusted trong system prompt; prompt injection không thể được loại bỏ tuyệt
đối, nhưng AI không có tool ghi Rem hay đọc key.

Nếu trình duyệt chặn mạng cục bộ, kiểm tra quyền Local network access cho
RemNote. Không tắt bảo vệ trình duyệt hoặc mở cổng proxy ra LAN. Với thiết bị
khác/HTTPS, tự triển khai proxy sau reverse proxy HTTPS có xác thực; backend v1
chỉ bind loopback. Khai báo đúng origin plugin HTTPS trong
`TUTOR_ALLOWED_ORIGINS` nếu cần, không dùng wildcard. Một origin iframe `null`
bị từ chối; trong trường hợp đó cần hosting/plugin origin HTTPS hợp lệ. Khả
năng kết nối từ iframe RemNote thật phải được xác minh trên môi trường của bạn.

## Build và cài bản đóng gói

```powershell
npm run check-types
npm test
npm run test:ui
npm run build
npm run verify:build
```

Đầu ra: **`PluginZip.zip`** (nội dung `dist` ở gốc ZIP). ZIP chỉ có frontend,
manifest và README, không gồm `.env` hoặc proxy. Proxy vẫn cần chạy trên máy.
Dùng luồng cài plugin từ ZIP/unlisted của bản RemNote bạn đang dùng nếu có; nếu
không có mục tải ZIP, host nguyên thư mục `dist` rồi thêm theo luồng development
hoặc [unlisted plugins](https://plugins.remnote.com/advanced/unlisted_plugins).
Đây chưa phải bản đã phát hành lên Marketplace.

`test:ui` dùng Chrome/Edge đã cài hoặc Chromium của Playwright; nếu máy chưa có
browser tương thích, chạy `npx playwright install chromium`. Test tự chạy dev
server ở cổng 8080 nếu chưa có. `npm run test:api` là kiểm thử API **thật**, đọc
key từ `.env`, gửi ba yêu cầu ngắn bằng nội dung tự soạn và có phát sinh phí
DeepSeek nhỏ; không chạy trong `npm test`. Kết quả tại `docs/TEST-REPORT.md`.

`http://localhost:<port>/?preview=1` là chế độ xem UI có nhãn rõ ràng, dùng ghi
chú luyện tập tự soạn cho 3 từ; không phải sách 504 đã được đọc từ tài khoản.
Preview có thể dùng proxy thật nếu bạn cấu hình, nhưng không tạo RemNote cards.

## Cấu trúc mã

- `src/widgets/index.tsx`: đăng ký sidebar, commands và trợ giúp settings.
- `src/widgets/deepseek_tutor.tsx`: entry widget và UI preview.
- `src/tutor/Tutor.tsx`, `tutor.css`: giao diện và điều phối phiên học.
- `src/tutor/context.ts`: đọc cây Rem/vùng chọn, hạn mức context.
- `src/tutor/bridge.ts`: SDK storage và tạo flashcards có xác nhận.
- `src/tutor/api.ts`, `learning.ts`: streaming, prompts, đánh giá và usage.
- `proxy/server.mjs`: proxy DeepSeek giữ API key.
- `tests/`: kiểm thử logic và proxy dùng dữ liệu mô phỏng, không dùng API key.
- `docs/RESEARCH.md`, `docs/TEST-REPORT.md`: nghiên cứu và kết quả kiểm thử.

Mã `sample_widget.tsx` và CSS template cũ được giữ để tham khảo, không còn đăng
ký làm sidebar mặc định. Mã khởi đầu dựa trên template RemNote, giữ nguyên LICENSE.
Repository phát hành: https://github.com/tminhvan2/remnote-deepseek-tutor.
