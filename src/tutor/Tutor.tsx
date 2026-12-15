import React, { useEffect, useRef, useState } from 'react';
import { completion, ApiMessage, validateProxyUrl } from './api';
import {
  Action,
  addUsage,
  cardSuggestions,
  effectiveDifficulty,
  grade,
  systemPrompt,
} from './learning';
import {
  Context,
  DEFAULT_SETTINGS,
  MODES,
  Mode,
  newSession,
  Session,
  Settings,
  TutorBridge,
  uid,
} from './types';
import './tutor.css';

const ACTION_TEXT: Record<Action, string> = {
  start: 'Bắt đầu học: kiểm tra kiến thức bằng một câu hỏi về mục tiêu hiện tại. Chờ tôi trả lời.',
  next: 'Đặt câu hỏi tiếp theo về mục tiêu hiện tại. Thay đổi kiểu bài tập; không tiết lộ đáp án.',
  hint: 'Cho tôi một gợi ý nhỏ cho câu hỏi hiện tại, không đưa đáp án hoặc câu hỏi mới.',
  check: '',
  chat: '',
  cards: 'Đề xuất flashcards cho những từ và kiến thức vừa học. Trả JSON theo cấu trúc yêu cầu.',
};
const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Có lỗi xảy ra.');

export function Tutor({ bridge }: { bridge: TutorBridge }) {
  const [context, setContext] = useState<Context>();
  const [session, setSession] = useState<Session>(newSession);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [token, setToken] = useState('');
  const [tab, setTab] = useState<'study' | 'cards' | 'progress'>('study');
  const [showSettings, setShowSettings] = useState(false);
  const [showContext, setShowContext] = useState(false);
  const [paste, setPaste] = useState('');
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [stream, setStream] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmCards, setConfirmCards] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const controller = useRef<AbortController>();
  const locked = useRef(false);
  const current = useRef(session);
  const saveQueue = useRef(Promise.resolve());
  const end = useRef<HTMLDivElement>(null);
  current.current = session;

  async function persist(value: Session, documentId = context?.documentId) {
    current.current = value;
    setSession(value);
    if (!documentId) return;
    // Serialize saves so a slower earlier write cannot replace newer history.
    const pending = saveQueue.current
      .catch(() => {})
      .then(() => bridge.saveSession(documentId, value));
    saveQueue.current = pending;
    await pending;
  }
  async function refresh(selection = false, config = settings) {
    if (locked.current) return;
    locked.current = true;
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const source = await bridge.loadContext(config.contextLimit, selection);
      await saveQueue.current.catch(() => {});
      if (source.documentId !== context?.documentId) {
        const stored = await bridge.loadSession(source.documentId);
        const value = stored || newSession();
        value.word ||= source.words[0] || '';
        setSession(value);
        current.current = value;
        setInput('');
        setConfirmCards(false);
      }
      setContext(source);
      setPaste('');
    } catch (e) {
      setContext(undefined);
      setError(errorText(e));
    } finally {
      locked.current = false;
      setLoading(false);
    }
  }
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [config, savedToken] = await Promise.all([bridge.loadSettings(), bridge.getToken()]);
        if (!alive) return;
        setSettings(config);
        setToken(savedToken);
        await refresh(false, config);
      } catch (e) {
        if (alive) {
          setError(errorText(e));
          setLoading(false);
        }
      }
    })();
    return () => {
      alive = false;
      controller.current?.abort();
    };
  }, [bridge]);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
  }, [session.messages.length, stream]);
  useEffect(() => {
    const timer = window.setInterval(async () => {
      if (locked.current || loading) return;
      try {
        const id = await bridge.currentDocumentId();
        if (id && id !== context?.documentId) await refresh();
      } catch {
        /* A temporarily unavailable pane is retried without losing the session. */
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [bridge, context?.documentId, loading, settings.contextLimit]);

  async function run(action: Action) {
    if (locked.current || !context) return;
    if (!context.text.trim() || (!context.lines.length && !paste)) {
      setError('Chưa có nội dung bài học đọc được. Dán phần văn bản của bài trong Ngữ cảnh.');
      return;
    }
    if ((action === 'chat' || action === 'check') && !input.trim()) {
      setError('Hãy nhập câu trả lời trước.');
      return;
    }
    if ((action === 'hint' || action === 'check') && !session.questionId) {
      setError('Bắt đầu một câu hỏi trước.');
      return;
    }
    if (action === 'check' && session.questionAnswered) {
      setError('Câu này đã chấm. Chọn Câu tiếp theo để tránh tính trùng tiến độ.');
      return;
    }
    locked.current = true;
    setBusy(true);
    setStream('');
    setError('');
    setNotice('');
    const abort = new AbortController();
    controller.current = abort;
    const timeout = window.setTimeout(() => abort.abort(), 125000);
    let value = current.current;
    let completed = false;
    const answer = input.trim();
    try {
      const activeId = await bridge.currentDocumentId();
      if (activeId && activeId !== context.documentId)
        throw new Error('Document đang mở đã thay đổi. Bấm Cập nhật trước khi tiếp tục.');
      if (!token.trim()) {
        setShowSettings(true);
        throw new Error(
          'Nhập proxy token trong Cài đặt. DeepSeek API key nằm trong .env của proxy.'
        );
      }
      const prompt =
        action === 'chat'
          ? answer
          : action === 'check'
            ? `Evaluate my answer to the current question: ${answer}`
            : ACTION_TEXT[action];
      const history = value.messages
        .slice(-16)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 1800) }));
      const messages: ApiMessage[] = [
        { role: 'system', content: systemPrompt(context, value, settings, action) },
        ...history,
        { role: 'user', content: prompt },
      ];
      const result = await completion(
        settings,
        token,
        messages,
        action === 'check' || action === 'cards',
        abort.signal,
        setStream
      );
      value = {
        ...value,
        usage: addUsage(value.usage, result.input, result.output, result.estimated, settings),
      };
      // Billable usage is retained even if structured output fails validation.
      await persist(value);
      if (action === 'cards') {
        const cards = cardSuggestions(result.text);
        value = {
          ...value,
          drafts: [
            ...value.drafts,
            ...cards.map((c) => ({ ...c, id: uid(), selected: true })),
          ].slice(-40),
        };
        setTab('cards');
        setConfirmCards(false);
      } else {
        let content = result.text;
        if (action === 'check') {
          const assessment = grade(result.text);
          content = `${assessment.feedback}\n\nĐánh giá AI: ${Math.round(assessment.score * 100)}%.`;
          value = {
            ...value,
            questionAnswered: true,
            attempts: [
              ...value.attempts,
              {
                questionId: value.questionId!,
                word: value.word || 'Bài học',
                score: assessment.score,
                at: Date.now(),
              },
            ].slice(-500),
          };
          if (assessment.score < 0.8) content += '\nChọn “Thử lại câu này” để luyện lại sau gợi ý.';
        }
        if (action === 'start' || action === 'next')
          value = { ...value, questionId: uid(), question: content, questionAnswered: false };
        value = {
          ...value,
          messages: [
            ...value.messages,
            {
              id: uid(),
              role: 'user' as const,
              content: action === 'check' || action === 'chat' ? answer : prompt,
              action,
            },
            { id: uid(), role: 'assistant' as const, content },
          ].slice(-100),
        };
        if (action === 'chat' || action === 'check') setInput('');
      }
      await persist(value);
      completed = true;
    } catch (e) {
      setError(
        abort.signal.aborted
          ? 'Đã dừng yêu cầu hoặc hết thời gian. Phản hồi chưa hoàn chỉnh không được chấm; DeepSeek vẫn có thể tính phí phần đã xử lý.'
          : errorText(e)
      );
    } finally {
      clearTimeout(timeout);
      setBusy(false);
      locked.current = false;
      setStream('');
      if (completed)
        setNotice(
          action === 'cards' ? 'Chỉ là bản nháp. Xem trước và xác nhận để tạo trong RemNote.' : ''
        );
    }
  }
  async function saveSettings(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    try {
      validateProxyUrl(settings.proxyUrl);
      if (
        ![settings.contextLimit, settings.inputRate, settings.outputRate].every(Number.isFinite) ||
        settings.contextLimit < 1000 ||
        settings.contextLimit > 24000 ||
        settings.inputRate < 0 ||
        settings.outputRate < 0
      )
        throw new Error('Giới hạn context hoặc đơn giá không hợp lệ.');
      if (!/^deepseek-[a-z0-9.-]{1,60}$/.test(settings.model))
        throw new Error('Nhập tên model DeepSeek hợp lệ.');
      await bridge.saveSettings(settings);
      await bridge.setToken(token.trim());
      setShowSettings(false);
      setNotice('Đã lưu. Proxy token chỉ giữ trong phiên hiện tại.');
    } catch (e) {
      setError(errorText(e));
    }
  }
  async function checkConnection() {
    setError('');
    setNotice('Đang kiểm tra proxy…');
    const abort = new AbortController();
    const timer = window.setTimeout(() => abort.abort(), 8000);
    try {
      validateProxyUrl(settings.proxyUrl);
      const response = await fetch(`${settings.proxyUrl.replace(/\/$/, '')}/health`, {
        headers: { Authorization: `Bearer ${token.trim()}` },
        signal: abort.signal,
      });
      if (!response.ok)
        throw new Error(`Proxy HTTP ${response.status}. Kiểm tra token và terminal proxy.`);
      setNotice('Proxy đã kết nối. API key chỉ được xác minh khi gọi DeepSeek.');
    } catch (e) {
      setNotice('');
      setError(
        `Chưa kết nối proxy: ${errorText(e)}. Chạy npm run proxy; kiểm tra quyền truy cập mạng cục bộ của trình duyệt.`
      );
    } finally {
      clearTimeout(timer);
    }
  }
  async function createCards() {
    if (!context || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      const value = await bridge.createCards(context, current.current, (s) => persist(s));
      await persist(value);
      setConfirmCards(false);
      setNotice('Đã tạo các thẻ được chọn trong nhóm DeepSeek Tutor · Flashcards.');
    } catch (e) {
      setError(errorText(e));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  const attempts = session.attempts;
  const accuracy = attempts.length
    ? Math.round((attempts.reduce((s, a) => s + a.score, 0) / attempts.length) * 100)
    : 0;
  const latestByWord = Object.values(Object.fromEntries(attempts.map((a) => [a.word, a])));
  const learned = latestByWord.filter((a) => a.score >= 0.8).map((a) => a.word);
  const weak = latestByWord.filter((a) => a.score < 0.8).map((a) => a.word);
  const pendingCards = session.drafts.filter((c) => c.selected && c.error !== 'created');
  const mutate = (value: Session) => {
    persist(value).catch((e) => setError(`Không lưu được: ${errorText(e)}`));
  };
  const changeFocus = (changes: Partial<Session>) =>
    mutate({
      ...session,
      ...changes,
      questionId: undefined,
      question: undefined,
      questionAnswered: false,
    });
  const disabled = busy || loading;

  return (
    <main className="tutor">
      <header className="top">
        <div>
          <h1>DeepSeek Tutor</h1>
          <p>Học từng ý. Nhớ bằng thực hành.</p>
        </div>
        <button
          className="icon-button"
          aria-label="Cài đặt"
          title="Cài đặt"
          onClick={() => setShowSettings(!showSettings)}
          disabled={disabled}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <path d="M4 7h16M4 17h16" />
            <circle cx="9" cy="7" r="3" fill="var(--ground)" />
            <circle cx="15" cy="17" r="3" fill="var(--ground)" />
          </svg>
        </button>
      </header>
      {bridge.preview && (
        <div className="preview-note">
          Xem trước giao diện · Nội dung luyện tập tự soạn · Chưa kết nối RemNote
        </div>
      )}
      <section className="source" aria-label="Ngữ cảnh tài liệu">
        <div className="source-heading">
          <span className="source-label">Tài liệu đang học</span>
          <button onClick={() => refresh()} disabled={disabled} title="Đọc lại document đang mở">
            {loading ? 'Đang đọc…' : 'Cập nhật'}
          </button>
        </div>
        <strong>{context?.title || 'Mở một bài học trong RemNote'}</strong>
        <div className="source-meta">
          <span>
            {context?.selected ? 'Rem được chọn' : 'Document'} ·{' '}
            {context?.text.length.toLocaleString() || 0} ký tự
            {context?.truncated ? ' · Đã giới hạn' : ''}
          </span>
          <button onClick={() => setShowContext(!showContext)} aria-expanded={showContext}>
            Ngữ cảnh
          </button>
        </div>
        {showContext && (
          <div className="context-panel">
            <p>
              Chỉ phần dưới đây được gửi đến DeepSeek khi bạn yêu cầu. Giới hạn{' '}
              {settings.contextLimit.toLocaleString()} ký tự. Không đọc toàn bộ knowledge base.
            </p>
            <pre>{context?.text || 'Chưa có nội dung.'}</pre>
            <button disabled={disabled} onClick={() => refresh(true)}>
              Đọc Rem đang chọn
            </button>
            <label>
              Văn bản bài học (dùng khi PDF chưa có text)
              <textarea
                value={paste}
                onChange={(e) => setPaste(e.target.value)}
                rows={4}
                maxLength={24000}
                placeholder="Dán bài học bạn có quyền sử dụng…"
              />
            </label>
            <button
              disabled={disabled || !context || !paste.trim()}
              onClick={() => {
                if (context) {
                  const text = paste.slice(0, settings.contextLimit);
                  setContext({
                    ...context,
                    text,
                    lines: [{ id: context.documentId, text, back: '', depth: 0 }],
                    selected: true,
                    truncated: paste.length > text.length,
                    words: [],
                  });
                  setNotice('Đã dùng văn bản dán làm ngữ cảnh cho phiên này.');
                }
              }}
            >
              Dùng văn bản này
            </button>
          </div>
        )}
      </section>
      <nav className="tabs" aria-label="Tutor">
        <button className={tab === 'study' ? 'active' : ''} onClick={() => setTab('study')}>
          Học cùng Tutor
        </button>
        <button className={tab === 'cards' ? 'active' : ''} onClick={() => setTab('cards')}>
          Flashcards{session.drafts.length ? ` (${session.drafts.length})` : ''}
        </button>
        <button className={tab === 'progress' ? 'active' : ''} onClick={() => setTab('progress')}>
          Tiến độ
        </button>
      </nav>
      {error && (
        <div className="alert" role="alert">
          {error}
          <button onClick={() => setError('')} aria-label="Đóng thông báo">
            ×
          </button>
        </div>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {showSettings && (
        <form className="settings" onSubmit={saveSettings}>
          <h2>Cài đặt kết nối</h2>
          <p>
            DeepSeek API key được cấu hình trong <code>.env</code> trên máy chạy proxy. Không lưu
            key vào RemNote.
          </p>
          <label>
            Proxy URL
            <input
              type="url"
              required
              value={settings.proxyUrl}
              onChange={(e) => setSettings({ ...settings, proxyUrl: e.target.value })}
            />
          </label>
          <label>
            Proxy token (chỉ trong phiên)
            <input
              type="password"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="TUTOR_PROXY_TOKEN trong .env"
            />
          </label>
          <label>
            Model
            <input
              required
              list="models"
              value={settings.model}
              onChange={(e) => {
                const model = e.target.value;
                setSettings({
                  ...settings,
                  model,
                  ...(model === 'deepseek-flash'
                    ? { inputRate: 0.3, outputRate: 1.2 }
                    : model === 'deepseek-v4-pro'
                      ? { inputRate: 1.32, outputRate: 3.96 }
                      : {}),
                });
              }}
            />
            <datalist id="models">
              <option value="deepseek-flash" />
              <option value="deepseek-v4-pro" />
            </datalist>
          </label>
          <div className="fields">
            <label>
              Ngôn ngữ
              <select
                value={settings.language}
                onChange={(e) => setSettings({ ...settings, language: e.target.value })}
              >
                <option>Tiếng Việt</option>
                <option>English</option>
                <option>Tiếng Việt + English</option>
              </select>
            </label>
            <label>
              Độ khó
              <select
                value={settings.difficulty}
                onChange={(e) => setSettings({ ...settings, difficulty: e.target.value })}
              >
                <option>Adaptive</option>
                <option>Beginner / A2</option>
                <option>Intermediate / B1</option>
                <option>Advanced / B2-C1</option>
              </select>
            </label>
          </div>
          <label>
            Giới hạn context (ký tự)
            <input
              type="number"
              min={1000}
              max={24000}
              required
              value={settings.contextLimit}
              onChange={(e) => setSettings({ ...settings, contextLimit: Number(e.target.value) })}
            />
          </label>
          <div className="fields">
            <label>
              USD / 1M input tokens
              <input
                type="number"
                step="0.001"
                min="0"
                required
                value={settings.inputRate}
                onChange={(e) => setSettings({ ...settings, inputRate: Number(e.target.value) })}
              />
            </label>
            <label>
              USD / 1M output tokens
              <input
                type="number"
                step="0.001"
                min="0"
                required
                value={settings.outputRate}
                onChange={(e) => setSettings({ ...settings, outputRate: Number(e.target.value) })}
              />
            </label>
          </div>
          <p>
            Giá mặc định là mức peak/cache miss, tham chiếu 15/12/2026. Ước tính không phải hóa đơn;
            có thể chỉnh theo{' '}
            <a
              href="https://api-docs.deepseek.com/quick_start/pricing/"
              target="_blank"
              rel="noreferrer"
            >
              bảng giá DeepSeek
            </a>
            .
          </p>
          <div className="actions">
            <button type="submit" className="primary">
              Lưu cài đặt
            </button>
            <button type="button" onClick={checkConnection}>
              Kiểm tra proxy
            </button>
          </div>
        </form>
      )}
      {tab === 'study' && (
        <>
          <section className="study-controls">
            <label>
              Chế độ học
              <select
                value={session.mode}
                disabled={disabled}
                onChange={(e) => changeFocus({ mode: e.target.value as Mode })}
              >
                {MODES.map((mode) => (
                  <option key={mode}>{mode}</option>
                ))}
              </select>
            </label>
            <label>
              Từ / chủ đề trọng tâm
              <input
                list="lesson-words"
                disabled={disabled}
                value={session.word}
                placeholder="Ví dụ: abandon"
                onChange={(e) => changeFocus({ word: e.target.value.slice(0, 100) })}
              />
              <datalist id="lesson-words">
                {context?.words.map((word) => (
                  <option key={word}>{word}</option>
                ))}
              </datalist>
            </label>
            <div className="progress-line">
              <span>
                {learned.length} từ đã đạt · {attempts.length} lượt chấm
              </span>
              <span>{accuracy}%</span>
            </div>
            <progress value={accuracy} max="100" aria-label="Điểm trung bình các lượt chấm" />
          </section>
          <section className="conversation" aria-label="Hội thoại" aria-busy={busy}>
            {!session.messages.length && !busy && (
              <div className="welcome">
                <div className="tutor-mark" aria-hidden="true">
                  d<span>•</span>
                </div>
                <h2>Cùng học bài này nhé</h2>
                <p>
                  Thử nhớ trước khi xem đáp án. Tutor sẽ hỏi từng câu, gợi ý khi bạn cần và ôn lại
                  những từ còn khó.
                </p>
                <button
                  className="primary"
                  disabled={disabled || !context}
                  onClick={() => run('start')}
                >
                  Bắt đầu học
                </button>
                <small>Gợi ý cho 504: mở một Lesson hoặc chọn 12 từ, rồi cập nhật ngữ cảnh.</small>
              </div>
            )}
            {session.messages.map((message) => (
              <article key={message.id} className={`message ${message.role}`}>
                <span className="speaker">
                  {message.role === 'assistant' ? 'DeepSeek Tutor' : 'Bạn'}
                </span>
                <div>{message.content}</div>
              </article>
            ))}
            {busy && (
              <article className="message assistant streaming">
                <span className="speaker">DeepSeek Tutor</span>
                <div>
                  {stream && !stream.trimStart().startsWith('{') ? stream : 'Đang suy nghĩ…'}
                </div>
                <button onClick={() => controller.current?.abort()}>Dừng</button>
              </article>
            )}
            <div ref={end} />
          </section>
          <div className="quick-actions">
            <button disabled={disabled || !session.questionId} onClick={() => run('hint')}>
              Gợi ý
            </button>
            <button disabled={disabled || !context} onClick={() => run('next')}>
              Câu tiếp theo
            </button>
            {session.mode === 'Vocabulary Tutor' && (context?.words.length || 0) > 1 && (
              <button
                disabled={disabled || !context}
                onClick={() => {
                  const words = context?.words || [];
                  const index = words.indexOf(session.word);
                  const word = words.length ? words[(index + 1) % words.length] : session.word;
                  current.current = { ...session, word };
                  setSession(current.current);
                  run('next');
                }}
              >
                Từ kế tiếp
              </button>
            )}
            {session.questionAnswered && (
              <button
                disabled={disabled}
                onClick={() => mutate({ ...session, questionId: uid(), questionAnswered: false })}
              >
                Thử lại câu này
              </button>
            )}
            <button
              disabled={disabled || !context || !session.messages.length}
              onClick={() => run('cards')}
            >
              Đề xuất thẻ
            </button>
          </div>
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              run('chat');
            }}
          >
            <label className="sr-only" htmlFor="answer">
              Câu trả lời hoặc câu hỏi
            </label>
            <textarea
              id="answer"
              rows={3}
              maxLength={4000}
              placeholder="Nhập câu trả lời hoặc hỏi Tutor…"
              value={input}
              disabled={disabled}
              onChange={(e) => setInput(e.target.value)}
            />
            <div className="composer-actions">
              <span>{settings.model}</span>
              <button
                type="button"
                disabled={
                  disabled || !input.trim() || !session.questionId || session.questionAnswered
                }
                onClick={() => run('check')}
              >
                Chấm câu trả lời
              </button>
              <button
                type="submit"
                className="primary"
                disabled={disabled || !input.trim() || !context}
              >
                Gửi
              </button>
            </div>
          </form>
        </>
      )}
      {tab === 'cards' && (
        <section className="card-panel">
          <h2>Ôn lâu hơn bằng flashcards</h2>
          <p>Chỉnh mặt trước và sau, chọn thẻ cần giữ, rồi xác nhận tạo trong tài liệu hiện tại.</p>
          <button disabled={disabled || !context} onClick={() => run('cards')}>
            Đề xuất flashcards
          </button>
          {!session.drafts.length && (
            <p className="empty">
              Chưa có thẻ đề xuất. Học một vài từ trước hoặc tạo từ ngữ cảnh hiện tại.
            </p>
          )}
          {session.drafts.map((card) => (
            <div className="draft" key={card.id}>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={card.selected}
                  disabled={disabled || !!card.createdId}
                  onChange={(e) =>
                    mutate({
                      ...session,
                      drafts: session.drafts.map((c) =>
                        c.id === card.id ? { ...c, selected: e.target.checked } : c
                      ),
                    })
                  }
                />
                {card.error === 'created' ? 'Đã tạo trong RemNote' : 'Chọn thẻ này'}
              </label>
              <label>
                Mặt trước
                <textarea
                  rows={2}
                  value={card.front}
                  disabled={disabled || !!card.createdId}
                  onChange={(e) =>
                    mutate({
                      ...session,
                      drafts: session.drafts.map((c) =>
                        c.id === card.id ? { ...c, front: e.target.value.slice(0, 1000) } : c
                      ),
                    })
                  }
                />
              </label>
              <label>
                Mặt sau
                <textarea
                  rows={3}
                  value={card.back}
                  disabled={disabled || !!card.createdId}
                  onChange={(e) =>
                    mutate({
                      ...session,
                      drafts: session.drafts.map((c) =>
                        c.id === card.id ? { ...c, back: e.target.value.slice(0, 3000) } : c
                      ),
                    })
                  }
                />
              </label>
              {card.error && card.error !== 'created' && <p role="alert">{card.error}</p>}
            </div>
          ))}
          {pendingCards.length > 0 &&
            (!confirmCards ? (
              <button
                className="primary"
                disabled={
                  disabled ||
                  bridge.preview ||
                  pendingCards.some((c) => !c.front.trim() || !c.back.trim())
                }
                onClick={() => setConfirmCards(true)}
              >
                Xem xác nhận tạo {pendingCards.length} thẻ
              </button>
            ) : (
              <div className="confirmation">
                <strong>
                  Tạo {pendingCards.length} thẻ trong “{context?.title}”?
                </strong>
                <p>
                  Các thẻ sẽ nằm trong nhóm DeepSeek Tutor · Flashcards. Nội dung ghi chú gốc được
                  giữ nguyên.
                </p>
                <div className="actions">
                  <button className="primary" disabled={disabled} onClick={createCards}>
                    Xác nhận tạo thẻ
                  </button>
                  <button disabled={disabled} onClick={() => setConfirmCards(false)}>
                    Hủy
                  </button>
                </div>
              </div>
            ))}
        </section>
      )}
      {tab === 'progress' && (
        <section className="progress-panel">
          <h2>Tiến độ của tài liệu</h2>
          <p>Dựa trên các lượt chấm của DeepSeek, không phải dữ liệu ôn tập SRS của RemNote.</p>
          <div className="metrics">
            <div>
              <strong>{attempts.length}</strong>
              <span>Lượt trả lời đã chấm</span>
            </div>
            <div>
              <strong>{accuracy}%</strong>
              <span>Điểm trung bình</span>
            </div>
            <div>
              <strong>{learned.length}</strong>
              <span>Từ / chủ đề đạt ≥ 80%</span>
            </div>
          </div>
          <h3>Cần ôn lại</h3>
          {weak.length ? (
            <div className="word-list">
              {weak.map((word) => (
                <button
                  key={word}
                  disabled={disabled}
                  onClick={() => {
                    changeFocus({ word });
                    setTab('study');
                  }}
                >
                  {word}
                </button>
              ))}
            </div>
          ) : (
            <p>{attempts.length ? 'Chưa có từ cần ôn lại.' : 'Chưa chấm câu trả lời nào.'}</p>
          )}
          <h3>Độ khó hiện tại</h3>
          <p>{effectiveDifficulty(session, settings.difficulty)}</p>
          <h3>Sử dụng API trong tài liệu</h3>
          <dl>
            <div>
              <dt>Input tokens</dt>
              <dd>{session.usage.input.toLocaleString()}</dd>
            </div>
            <div>
              <dt>Output tokens</dt>
              <dd>{session.usage.output.toLocaleString()}</dd>
            </div>
            <div>
              <dt>Chi phí ước tính</dt>
              <dd>${session.usage.cost.toFixed(5)}</dd>
            </div>
          </dl>
          <p>
            {session.usage.estimated
              ? 'Có lượt ước lượng token theo ký tự.'
              : 'Token lấy từ usage API của những lượt hoàn tất.'}{' '}
            Lượt bị hủy/ngắt có thể phát sinh phí chưa ghi nhận.
          </p>
          {confirmClear ? (
            <div className="confirmation">
              <p>Xóa lịch sử học cục bộ của tài liệu? Flashcards đã tạo vẫn còn trong RemNote.</p>
              <button
                disabled={disabled}
                onClick={() => {
                  mutate(newSession());
                  setConfirmClear(false);
                }}
              >
                Xác nhận xóa lịch sử
              </button>
              <button onClick={() => setConfirmClear(false)}>Hủy</button>
            </div>
          ) : (
            <button disabled={disabled} onClick={() => setConfirmClear(true)}>
              Xóa lịch sử học của tài liệu
            </button>
          )}
        </section>
      )}
      <footer>
        DeepSeek API riêng · Không dùng RemNote AI credits<span>v1.0</span>
      </footer>
    </main>
  );
}
