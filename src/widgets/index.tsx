import { declareIndexPlugin, type ReactRNPlugin, WidgetLocation } from '@remnote/plugin-sdk';
import { readContext } from '../tutor/context';

async function openTutor(plugin: ReactRNPlugin) {
  try {
    await plugin.window.openWidgetInRightSidebar('deepseek_tutor');
    return true;
  } catch (error) {
    await plugin.app.toast(
      `Không mở được DeepSeek Tutor: ${error instanceof Error ? error.message : 'Lỗi sidebar'}. Thử lệnh “Open DeepSeek Tutor in pane”.`
    );
    return false;
  }
}

async function onActivate(plugin: ReactRNPlugin) {
  await plugin.app.registerWidget('deepseek_tutor', WidgetLocation.RightSidebar, {
    widgetTabTitle: 'DeepSeek Tutor',
    dimensions: { height: 'auto', width: '100%' },
  });
  await plugin.settings.registerStringSetting({
    id: 'tutor-help',
    title: 'DeepSeek Tutor setup',
    defaultValue:
      'Chạy npm run proxy:setup, cấu hình .env, rồi mở Cài đặt trong sidebar DeepSeek Tutor. Không nhập API key vào đây.',
  });
  await plugin.app.registerCommand({
    id: 'open-deepseek-tutor',
    name: 'Open DeepSeek Tutor',
    description: 'Learn the current document with your own DeepSeek API.',
    action: async () => {
      await openTutor(plugin);
    },
  });
  try {
    await plugin.app.registerSidebarButton({
      id: 'deepseek-tutor-sidebar',
      name: 'DeepSeek Tutor',
      action: async () => {
        await openTutor(plugin);
      },
    });
  } catch {
    console.warn(
      'DeepSeek Tutor: sidebar shortcut unavailable; use the Open DeepSeek Tutor command.'
    );
  }
  await plugin.app.registerCommand({
    id: 'open-deepseek-tutor-in-pane',
    name: 'Open DeepSeek Tutor in pane',
    description: 'Open Tutor in an editor pane when the right sidebar is unavailable.',
    action: async () => {
      await plugin.window.openWidgetInPane('deepseek_tutor');
    },
  });
  await plugin.app.registerCommand({
    id: 'tutor-selected-rems',
    name: 'Tutor selected Rems',
    description: 'Capture the selected Rems before opening the Tutor sidebar.',
    action: async () => {
      try {
        const context = await readContext(plugin, 10000, true);
        await plugin.storage.setSession('tutor-captured-selection', context);
        if (!(await openTutor(plugin))) return;
        await plugin.app.toast(
          'Đã chọn ngữ cảnh. Nếu Tutor đã mở, bấm Cập nhật để nhận vùng chọn.'
        );
      } catch (error) {
        await plugin.app.toast(
          error instanceof Error ? error.message : 'Không đọc được vùng chọn.'
        );
      }
    },
  });
  // Registration alone does not focus the Tutor tab. Open it once per session.
  if (!(await plugin.storage.getSession<boolean>('tutor-auto-opened-v102'))) {
    if (await openTutor(plugin)) await plugin.storage.setSession('tutor-auto-opened-v102', true);
  }
}
async function onDeactivate(_: ReactRNPlugin) {}
declareIndexPlugin(onActivate, onDeactivate);
