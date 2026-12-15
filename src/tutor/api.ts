import { Settings } from './types';
export interface ApiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}
export interface ApiResult {
  text: string;
  input: number;
  output: number;
  estimated: boolean;
}
export function validateProxyUrl(value: string): void {
  const url = new URL(value);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    (url.protocol === 'http:' && !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  )
    throw new Error('Proxy phải dùng HTTPS, hoặc HTTP tại localhost.');
  if (url.username || url.password || url.search || url.hash)
    throw new Error('Proxy URL không được chứa thông tin đăng nhập, query hoặc fragment.');
}
export async function completion(
  settings: Settings,
  token: string,
  messages: ApiMessage[],
  json: boolean,
  signal: AbortSignal,
  onText: (text: string) => void
): Promise<ApiResult> {
  validateProxyUrl(settings.proxyUrl);
  if (!token.trim()) throw new Error('Mở Cài đặt và nhập proxy token từ file .env.');
  const response = await fetch(`${settings.proxyUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token.trim()}` },
    body: JSON.stringify({
      model: settings.model,
      messages,
      stream: !json,
      max_tokens: json ? 2000 : 1200,
      ...(json
        ? { response_format: { type: 'json_object' } }
        : { stream_options: { include_usage: true } }),
    }),
  });
  if (!response.ok) {
    let error: any;
    try {
      error = await response.json();
    } catch {}
    throw new Error(
      error?.error?.message ||
        `Proxy / DeepSeek HTTP ${response.status}. Kiểm tra key, số dư và model.`
    );
  }
  let text = '';
  let usage: any;
  if (
    json ||
    !response.body ||
    !(response.headers.get('content-type') || '').includes('text/event-stream')
  ) {
    const data = await response.json();
    text = data.choices?.[0]?.message?.content || '';
    usage = data.usage;
    if (data.choices?.[0]?.finish_reason === 'length')
      throw new Error('Phản hồi bị cắt do giới hạn token. Giảm ngữ cảnh và thử lại.');
    onText(text);
  } else {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let doneEvent = false;
    const frame = (value: string) => {
      const data = value
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim())
        .join('\n');
      if (!data) return;
      if (data === '[DONE]') {
        doneEvent = true;
        return;
      }
      const event = JSON.parse(data);
      if (event.error) throw new Error(event.error.message || 'DeepSeek stream failed');
      if (event.usage) usage = event.usage;
      if (event.choices?.[0]?.finish_reason === 'length')
        throw new Error('Phản hồi bị cắt do giới hạn token. Hãy thử lại.');
      const delta = event.choices?.[0]?.delta?.content;
      if (delta) {
        text += delta;
        onText(text);
      }
    };
    try {
      while (true) {
        const chunk = await reader.read();
        buffer = (buffer + decoder.decode(chunk.value, { stream: !chunk.done })).replace(
          /\r\n/g,
          '\n'
        );
        let index: number;
        while ((index = buffer.indexOf('\n\n')) >= 0) {
          frame(buffer.slice(0, index));
          buffer = buffer.slice(index + 2);
        }
        if (chunk.done) {
          if (buffer.trim()) frame(buffer);
          break;
        }
      }
      if (!doneEvent) throw new Error('Kết nối streaming bị ngắt. Hãy thử lại.');
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }
  if (!text.trim()) throw new Error('DeepSeek chưa trả nội dung. Kiểm tra model hoặc thử lại.');
  const estimated =
    !usage || !Number.isFinite(usage.prompt_tokens) || !Number.isFinite(usage.completion_tokens);
  return {
    text,
    input: estimated
      ? Math.ceil(messages.reduce((s, m) => s + m.content.length, 0) / 3)
      : usage.prompt_tokens,
    output: estimated ? Math.ceil(text.length / 3) : usage.completion_tokens,
    estimated,
  };
}
