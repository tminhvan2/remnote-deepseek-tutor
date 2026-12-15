import { SetRemType, type RNPlugin } from '@remnote/plugin-sdk';
import { readContext } from './context';
import { Context, DEFAULT_SETTINGS, Session, Settings, TutorBridge } from './types';

export async function createConfirmedCards(
  plugin: RNPlugin,
  context: Context,
  session: Session,
  update: (s: Session) => Promise<void>
): Promise<Session> {
  if (!context.documentId || !(await plugin.rem.findOne(context.documentId)))
    throw new Error('Tài liệu đích không còn tồn tại hoặc thiếu quyền.');
  let next = { ...session, drafts: session.drafts.map((c) => ({ ...c })) };
  if (!next.containerId) {
    const folder = await plugin.rem.createRem();
    if (!folder) throw new Error('Không tạo được nhóm flashcards. Kiểm tra quyền plugin.');
    // Persist each new ID before any later SDK call to make retry idempotent.
    next.containerId = folder._id;
    await update(next);
  }
  const folder = await plugin.rem.findOne(next.containerId);
  if (!folder) throw new Error('Không tìm thấy nhóm flashcards đã tạo.');
  await folder.setText(['DeepSeek Tutor · Flashcards']);
  await folder.setParent(context.documentId);
  for (let i = 0; i < next.drafts.length; i++) {
    const card = next.drafts[i];
    if (!card.selected || card.error === 'created') continue;
    try {
      if (!card.createdId) {
        const rem = await plugin.rem.createRem();
        if (!rem) throw new Error('RemNote không cho phép tạo Rem.');
        card.createdId = rem._id;
        await update({ ...next, drafts: next.drafts.map((c) => ({ ...c })) });
      }
      const rem = await plugin.rem.findOne(card.createdId);
      if (!rem) throw new Error('Rem đã tạo không còn tồn tại.');
      await rem.setParent(next.containerId!);
      await rem.setText([card.front]);
      await rem.setBackText([card.back]);
      await rem.setType(SetRemType.DESCRIPTOR);
      await rem.setEnablePractice(true);
      card.error = 'created';
      card.selected = false;
    } catch (error) {
      card.error = error instanceof Error ? error.message : 'Lỗi tạo thẻ';
      await update({ ...next, drafts: next.drafts.map((c) => ({ ...c })) });
      throw new Error(
        `Đã lưu tiến độ tạo thẻ. ${card.error} Hãy thử lại để tiếp tục, không tạo trùng.`
      );
    }
    await update({ ...next, drafts: next.drafts.map((c) => ({ ...c })) });
  }
  return next;
}

export function remnoteBridge(plugin: RNPlugin): TutorBridge {
  return {
    preview: false,
    currentDocumentId: async () =>
      plugin.window.getOpenPaneRemId(await plugin.window.getLastFocusedPane()),
    loadContext: async (limit, selection) => {
      const captured = await plugin.storage.getSession<Context>('tutor-captured-selection');
      if (captured) {
        await plugin.storage.setSession('tutor-captured-selection', null);
        return { ...captured, text: captured.text.slice(0, limit) };
      }
      return readContext(plugin, limit, selection);
    },
    loadSession: (id) => plugin.storage.getLocal<Session>(`tutor-v1:${id}`),
    saveSession: (id, value) => plugin.storage.setLocal(`tutor-v1:${id}`, value),
    loadSettings: async () => ({
      ...DEFAULT_SETTINGS,
      ...(await plugin.storage.getLocal<Settings>('tutor-settings')),
    }),
    saveSettings: (s) => plugin.storage.setLocal('tutor-settings', s),
    getToken: async () => (await plugin.storage.getSession<string>('tutor-proxy-token')) || '',
    setToken: (token) => plugin.storage.setSession('tutor-proxy-token', token),
    createCards: (context, session, update) =>
      createConfirmedCards(plugin, context, session, update),
  };
}

// Original sample notes for UI inspection; not an embedded copy of the book.
export function previewBridge(): TutorBridge {
  const context: Context = {
    documentId: 'preview-504-lesson',
    title: '504 Absolutely Essential Words · Practice lesson',
    selected: false,
    truncated: false,
    words: ['abandon', 'keen', 'jealous'],
    lines: [
      {
        id: 'demo-abandon',
        text: 'abandon',
        back: 'to leave behind or give up. The team abandoned the unsafe route.',
        depth: 0,
      },
      {
        id: 'demo-keen',
        text: 'keen',
        back: 'eager or strongly interested. She is keen to learn a new language.',
        depth: 0,
      },
      {
        id: 'demo-jealous',
        text: 'jealous',
        back: 'unhappy because someone has something you want.',
        depth: 0,
      },
    ],
    text: 'Original practice notes: abandon → leave behind or give up; keen → eager or interested; jealous → unhappy about what others have.',
  };
  return {
    preview: true,
    currentDocumentId: async () => context.documentId,
    loadContext: async () => context,
    loadSession: async (id) =>
      JSON.parse(localStorage.getItem(`preview:${id}`) || 'null') || undefined,
    saveSession: async (id, s) => {
      localStorage.setItem(`preview:${id}`, JSON.stringify(s));
    },
    loadSettings: async () => ({
      ...DEFAULT_SETTINGS,
      ...JSON.parse(localStorage.getItem('preview:settings') || '{}'),
    }),
    saveSettings: async (s) => {
      localStorage.setItem('preview:settings', JSON.stringify(s));
    },
    getToken: async () => sessionStorage.getItem('preview:token') || '',
    setToken: async (token) => {
      sessionStorage.setItem('preview:token', token);
    },
    createCards: async () => {
      throw new Error('Chế độ xem trước không kết nối RemNote và không tạo thẻ.');
    },
  };
}
