# Nghiên cứu triển khai — 15/12/2026

Workspace ban đầu là template React 17 + TypeScript + Webpack, SDK cài sẵn
0.0.14. Đã kiểm tra mã nguồn, cấu hình, git diff và file khai báo SDK trước khi
thay entry. Giữ stack và các file ví dụ. Sau đối chiếu registry, nâng và pin SDK
**0.0.46**; cập nhật hook mẫu sang `useTrackerPlugin` và xử lý text/children có
thể undefined theo khai báo mới. Giữ React 17 theo peerDependencies của SDK.

## SDK công khai đã đối chiếu

- [Giới thiệu](https://plugins.remnote.com/): sandbox iframe, widget và quyền.
- [Quick start](https://plugins.remnote.com/getting-started/quick_start_guide):
  development localhost, đăng ký RightSidebar, cấu trúc widget entry.
- [Quyền](https://plugins.remnote.com/advanced/permissions): All và các mức
  Read/ReadCreate/ReadCreateModify/ReadCreateModifyDelete. Plugin không xin Delete.
- [Rem API](https://plugins.remnote.com/advanced/rem_api): findOne, createRem,
  text/backText, children, setParent, setType và flashcard properties.
- [StorageNamespace](https://plugins.remnote.com/api/classes/StorageNamespace):
  local persistent, session unsynced, synced persistent; không có cam kết secret
  vault mã hóa. Không lưu DeepSeek key vào các namespace này.

Đối chiếu trực tiếp `.d.ts` SDK đã cài cho `window.getLastFocusedPane`,
`window.getOpenPaneRemId`, `editor.getSelectedRem/getSelectedText`,
`richText.toString`, `rem.findOne`, `Rem.getCards`, `setBackText`,
`setType(DESCRIPTOR)`, `setEnablePractice`, `storage.getLocal/setLocal`,
`settings.registerStringSetting` và `app.registerWidget/registerCommand`.

Có thể đọc front/back của Rem và metadata card qua API công khai; không giả
định có thể lấy toàn bộ PDF Reader/OCR, nội dung tài liệu ngoài quyền, hoặc API
nội bộ Remy. V1 dùng cây document và vùng chọn, không crawl toàn KB.

## Remy và tài liệu 504

[Tutoring Sessions with Remy](https://help.remnote.com/en/articles/15724936-tutoring-sessions-with-remy)
mô tả sidebar có bài học, kiểm tra và flashcards, tiến độ theo tài liệu và câu hỏi
gọi nhớ từng bước. V1 lấy các đặc điểm tương tác đó làm hướng thiết kế, không
sao chép thương hiệu hoặc tuyên bố tương đương tất cả tính năng Remy.

Browser plugin trả `USER_NOT_LOGGED_IN`; browser host dự phòng không khả dụng.
Vì vậy **chưa truy cập được document 504 của người dùng, chưa quan sát Remy trực
tiếp**. Preview dùng ghi chú tự soạn có nhãn; không coi là nội dung sách hoặc dữ
liệu thật. PDF scan cần người dùng trích xuất văn bản bài học.

## DeepSeek

- [API chính thức](https://api-docs.deepseek.com/): endpoint
  `https://api.deepseek.com/chat/completions`, Bearer auth, streaming.
- [Models & Pricing](https://api-docs.deepseek.com/quick_start/pricing/): tại ngày
  đối chiếu dùng `deepseek-flash`, `deepseek-v4-pro`; cập nhật giá tại Cài đặt.

Không dùng alias model cũ làm giả định. Proxy giới hạn đường dẫn upstream và
payload, không cấp tool cho model. Chat dùng SSE, chấm điểm và đề xuất thẻ dùng
JSON có kiểm tra cấu trúc. Người dùng đã cấu hình key cục bộ; đã xác minh thành
công ba request thật qua proxy: chat streaming, chấm JSON và đề xuất flashcards.
Chi tiết token và giới hạn ở TEST-REPORT.md; không ghi key vào báo cáo.

## Quyết định giao diện

Áp dụng skill `design-taste-frontend` cho component sidebar trong RemNote, giữ
font hệ thống/nền trung tính của môi trường. Bản draw đầu ra editorial-greeting
(seed 1573425952) phù hợp personal home nhưng không phù hợp sidebar 350-450px;
chỉ giữ nhịp chữ và nền phẳng, ưu tiên bố cục RemNote theo yêu cầu người dùng.
Signature của sản phẩm: tài liệu đang học → từ trọng tâm → một câu hỏi → gợi ý /
chấm → tiến độ. Không dùng dashboard nhiều KPI hay nội dung thành tích giả.
