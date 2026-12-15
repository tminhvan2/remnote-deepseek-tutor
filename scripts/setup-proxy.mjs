import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
if (!existsSync('.env'))
  writeFileSync('.env', readFileSync('.env.example', 'utf8'), { mode: 0o600 });
let contents = readFileSync('.env', 'utf8');
if (!/^TUTOR_PROXY_TOKEN=.+$/m.test(contents)) {
  contents = contents.replace(
    /^TUTOR_PROXY_TOKEN=.*$/m,
    `TUTOR_PROXY_TOKEN=${randomBytes(32).toString('hex')}`
  );
  writeFileSync('.env', contents, { mode: 0o600 });
}
console.log(
  'Đã chuẩn bị .env. Mở file bằng VS Code, nhập DEEPSEEK_API_KEY và sao chép TUTOR_PROXY_TOKEN vào Cài đặt Tutor. Không gửi key qua chat.'
);
