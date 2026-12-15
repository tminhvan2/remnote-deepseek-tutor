import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { readFileSync, existsSync } from 'node:fs';

export function loadEnv(file = '.env') {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (match && !process.env[match[1]])
      process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
export function validOrigin(origin, extra = []) {
  if (!origin) return true; // Non-browser requests still require bearer authentication.
  if (extra.includes(origin)) return true;
  try {
    const url = new URL(origin);
    return (
      (url.protocol === 'https:' &&
        (url.hostname === 'remnote.com' || url.hostname.endsWith('.remnote.com'))) ||
      (['http:', 'https:'].includes(url.protocol) &&
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    );
  } catch {
    return false;
  }
}
function authenticated(header, token) {
  const actual = Buffer.from(header || '');
  const expected = Buffer.from(`Bearer ${token}`);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
export function validateRequest(body) {
  if (!body || typeof body.model !== 'string' || !/^deepseek-[a-z0-9.-]{1,60}$/.test(body.model))
    throw new Error('Model DeepSeek không hợp lệ.');
  if (!Array.isArray(body.messages) || !body.messages.length || body.messages.length > 28)
    throw new Error('Số lượng messages không hợp lệ.');
  let length = 0;
  const messages = body.messages.map((m) => {
    if (!m || !['system', 'user', 'assistant'].includes(m.role) || typeof m.content !== 'string')
      throw new Error('Message không hợp lệ.');
    length += m.content.length;
    return { role: m.role, content: m.content };
  });
  if (length > 60000) throw new Error('Context quá lớn (tối đa 60.000 ký tự mỗi request).');
  const stream = body.stream === true;
  return {
    model: body.model,
    messages,
    stream,
    max_tokens: Math.max(128, Math.min(2400, Number(body.max_tokens) || 1200)),
    // Tutor replies are short. Disable default thinking on models that support it.
    thinking: { type: 'disabled' },
    ...(stream ? { stream_options: { include_usage: true } } : {}),
    ...(body.response_format?.type === 'json_object'
      ? { response_format: { type: 'json_object' } }
      : {}),
  };
}
export function createProxy({ apiKey, token, fetchImpl = fetch, allowedOrigins = [] }) {
  if (!apiKey || !token || token.length < 24)
    throw new Error('Cần DEEPSEEK_API_KEY và TUTOR_PROXY_TOKEN (ít nhất 24 ký tự) trong .env.');
  let active = 0;
  let windowStart = Date.now();
  let requests = 0;
  return http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    const fail = (status, message) => {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: { message } }));
    };
    if (!validOrigin(origin, allowedOrigins)) return fail(403, 'Origin không được phép.');
    if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.headers['access-control-request-private-network'] === 'true')
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }
    if (!authenticated(req.headers.authorization, token))
      return fail(401, 'Proxy token không đúng. Nhập lại trong Cài đặt Tutor.');
    if (req.url === '/health' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end('{"ok":true,"provider":"DeepSeek"}');
    }
    if (req.url !== '/chat/completions' || req.method !== 'POST')
      return fail(404, 'Không tìm thấy endpoint.');
    if (!(req.headers['content-type'] || '').startsWith('application/json'))
      return fail(415, 'Cần JSON.');
    if (Date.now() - windowStart > 60000) {
      windowStart = Date.now();
      requests = 0;
    }
    if (active >= 2 || ++requests > 30)
      return fail(429, 'Quá nhiều yêu cầu. Chờ một phút rồi thử lại.');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120000);
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });
    active++;
    try {
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 256000) {
          fail(413, 'Request quá lớn.');
          return;
        }
        chunks.push(chunk);
      }
      let payload;
      try {
        payload = validateRequest(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (error) {
        return fail(400, error.message);
      }
      const upstream = await fetchImpl('https://api.deepseek.com/chat/completions', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(payload),
      });
      if (!upstream.ok) {
        // Do not forward raw upstream payloads or log keys, prompts or responses.
        const errors = {
          401: 'DeepSeek API key không hợp lệ.',
          402: 'Tài khoản DeepSeek không đủ số dư.',
          429: 'DeepSeek giới hạn tốc độ. Hãy thử lại sau.',
        };
        await upstream.body?.cancel();
        return fail(
          upstream.status,
          errors[upstream.status] ||
            `DeepSeek HTTP ${upstream.status}. Kiểm tra model hoặc thử lại.`
        );
      }
      res.writeHead(200, {
        'Content-Type': upstream.headers.get('content-type') || 'application/json',
        'Cache-Control': 'no-store',
        'X-Accel-Buffering': 'no',
      });
      if (!upstream.body) return res.end();
      for await (const chunk of upstream.body) {
        if (!res.write(chunk))
          await new Promise((resolve) => {
            const done = () => {
              res.off('drain', done);
              res.off('close', done);
              resolve();
            };
            res.once('drain', done);
            res.once('close', done);
          });
        if (controller.signal.aborted) break;
      }
      res.end();
    } catch (error) {
      fail(
        error.name === 'AbortError' ? 504 : 502,
        'Không kết nối được DeepSeek hoặc request đã hết thời gian.'
      );
    } finally {
      active--;
      clearTimeout(timer);
    }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  loadEnv();
  try {
    const port = Number(process.env.TUTOR_PROXY_PORT || 8787);
    const server = createProxy({
      apiKey: process.env.DEEPSEEK_API_KEY,
      token: process.env.TUTOR_PROXY_TOKEN,
      allowedOrigins: (process.env.TUTOR_ALLOWED_ORIGINS || '').split(',').filter(Boolean),
    });
    server.on('error', (error) => {
      console.error(
        error.code === 'EADDRINUSE'
          ? `Cổng proxy ${port} đang bận. Dừng proxy cũ hoặc đổi TUTOR_PROXY_PORT.`
          : 'Không khởi động được proxy.'
      );
      process.exitCode = 1;
    });
    server.listen(port, '127.0.0.1', () =>
      console.log(`DeepSeek proxy: http://127.0.0.1:${port} (API key chỉ ở server)`)
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
