import type { RNPlugin } from '@remnote/plugin-sdk';
import { Context, SourceLine } from './types';

export function vocabulary(lines: SourceLine[]): string[] {
  return Array.from(
    new Set(
      lines
        .map((l) =>
          l.text
            .replace(/^\s*(?:\d+[.)-]?\s*)/, '')
            .split(/\s*(?:\(|:|→|::|—|–|\t)\s*/)[0]
            .trim()
            .toLowerCase()
        )
        .filter((s) => /^[a-z][a-z '-]{1,35}$/.test(s) && s.split(' ').length <= 3)
    )
  ).slice(0, 60);
}

export async function currentDocumentId(plugin: RNPlugin): Promise<string | undefined> {
  const lastPane = await plugin.window.getLastFocusedPane();
  if (lastPane) {
    const id = await plugin.window.getOpenPaneRemId(lastPane);
    if (id) return id;
  }
  // A paired document may be open before either editor has received focus.
  const focusedPane = await plugin.window.getFocusedPaneId();
  if (focusedPane) {
    const id = await plugin.window.getOpenPaneRemId(focusedPane);
    if (id) return id;
  }
  const openDocuments = Array.from(new Set(await plugin.window.getOpenPaneRemIds()));
  // Never guess which document to send when different documents are open.
  return openDocuments.length === 1 ? openDocuments[0] : undefined;
}

export async function readContext(
  plugin: RNPlugin,
  limit: number,
  selection: boolean
): Promise<Context> {
  limit = Math.max(1000, Math.min(24000, limit));
  const documentId = await currentDocumentId(plugin);
  if (!documentId) throw new Error('Hãy mở document hoặc bài học trong RemNote trước.');
  const root = await plugin.rem.findOne(documentId);
  if (!root) throw new Error('Không đọc được tài liệu. Kiểm tra quyền truy cập plugin.');
  const title = await plugin.richText.toString(root.text || []);
  const selectedText = selection ? await plugin.editor.getSelectedText() : undefined;
  const selectedRem = selection && !selectedText ? await plugin.editor.getSelectedRem() : undefined;
  const ids = selectedRem?.remIds?.slice(0, 40);
  if (selection && !selectedText && !ids?.length)
    throw new Error(
      'Chưa có vùng chọn. Chọn Rem rồi dùng lệnh “Tutor selected Rems” trong Omnibar.'
    );
  const lines: SourceLine[] = [];
  let used = title.length + 2;
  let truncated = false;
  const visited = new Set<string>();
  const queue: { id: string; depth: number }[] = (ids?.length ? ids : root.children || []).map(
    (id) => ({ id, depth: 0 })
  );
  if (selectedText) {
    const text = await plugin.richText.toString(selectedText.richText);
    lines.push({ id: selectedText.remId, text: text.slice(0, limit - used), back: '', depth: 0 });
    truncated = text.length > limit - used;
  } else {
    while (queue.length && lines.length < 100 && used < limit) {
      const item = queue.shift()!;
      if (visited.has(item.id)) continue;
      visited.add(item.id);
      const rem = await plugin.rem.findOne(item.id);
      if (!rem) continue;
      const text = await plugin.richText.toString(rem.text || []);
      const back = rem.backText ? await plugin.richText.toString(rem.backText) : '';
      const remaining = limit - used - 32;
      if (remaining <= 0) {
        truncated = true;
        break;
      }
      const frontPart = text.slice(0, remaining);
      const backPart = back.slice(0, Math.max(0, remaining - frontPart.length));
      lines.push({ id: rem._id, text: frontPart, back: backPart, depth: item.depth });
      used += frontPart.length + backPart.length + 32;
      if (frontPart.length < text.length || backPart.length < back.length) truncated = true;
      if (item.depth < 5)
        queue.unshift(
          ...(rem.children || []).slice(0, 100).map((id) => ({ id, depth: item.depth + 1 }))
        );
      else if (rem.children?.length) truncated = true;
    }
    truncated ||= queue.length > 0;
  }
  return {
    documentId,
    title,
    lines,
    selected: selection,
    truncated,
    words: vocabulary(lines),
    text: `${title}\n${lines.map((l) => `${'  '.repeat(l.depth)}[${l.id}] ${l.text}${l.back ? ' → ' + l.back : ''}`).join('\n')}`.slice(
      0,
      limit
    ),
  };
}
