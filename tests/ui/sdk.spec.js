const { test, expect } = require('@playwright/test');

// Exercise the real SDK sandbox bootstrap, with only the RemNote host mocked.
// These are isolated test pages, never the user's signed-in browser or notes.
async function mockRemNoteHost(page) {
  await page.addInitScript(() => {
    window.__sdkCalls = [];
    const values = {};
    window.addEventListener('message', (event) => {
      const call = event.data;
      if (!call?.isIntendedForRemNoteAPIMain) return;
      window.__sdkCalls.push(call);
      let response;
      switch (call.methodName) {
        case 'window.getLastFocusedPane':
          response = 'study-pane';
          break;
        case 'window.getOpenPaneRemId':
          response = 'study-document';
          break;
        case 'rem.findOne':
          response =
            call.args.remId === 'study-document'
              ? {
                  _id: 'study-document',
                  text: ['504 · SDK connection test'],
                  children: ['study-word'],
                }
              : {
                  _id: 'study-word',
                  text: ['abandon'],
                  backText: ['to leave behind'],
                  children: [],
                };
          break;
        case 'richText.toString':
          response = Object.values(call.args).find(Array.isArray)?.join('') || '';
          break;
        case 'storage.getLocal':
        case 'storage.getSession':
          response = values[call.args.key];
          break;
        case 'storage.setLocal':
        case 'storage.setSession':
          values[call.args.key] = call.args.value;
          break;
      }
      window.postMessage(
        { isIntendedForRemNoteAPIPlugin: true, messageId: call.messageId, response },
        '*'
      );
      if (call.methodName === 'askToActivate')
        window.postMessage(
          {
            isIntendedForRemNoteAPIPlugin: true,
            eventId: 'onActivate',
            args: {
              inSandbox: true,
              widgetOptions: { dimensions: { height: 'auto', width: '100%' } },
              widgetInstanceId: 1,
              rootURL: location.origin + '/',
              styleSheetHREFs: [],
            },
          },
          '*'
        );
    });
  });
}

test('real SDK sandbox renders connected Tutor without preview', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await mockRemNoteHost(page);
  await page.goto('/?widgetName=deepseek_tutor');
  await expect(page.getByRole('heading', { name: 'DeepSeek Tutor', exact: true })).toBeVisible();
  await expect(page.getByText('504 · SDK connection test', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('real SDK index registers the Tutor command and invokes the sidebar API', async ({ page }) => {
  await mockRemNoteHost(page);
  await page.goto('/?widgetName=index');
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__sdkCalls.some(
          (c) => c.methodName === 'registerCommand' && c.args.id === 'open-deepseek-tutor'
        )
      )
    )
    .toBe(true);
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__sdkCalls.some(
          (c) => c.methodName === 'registerSidebarButton' && c.args.name === 'DeepSeek Tutor'
        )
      )
    )
    .toBe(true);
  // First activation must focus the sidebar without requiring an Omnibar command.
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__sdkCalls.some((c) => c.methodName === 'window.openWidgetInRightSidebar')
      )
    )
    .toBe(true);
  const previous = await page.evaluate(
    () => window.__sdkCalls.filter((c) => c.methodName === 'window.openWidgetInRightSidebar').length
  );
  await page.evaluate(() =>
    window.postMessage(
      { isIntendedForRemNoteAPIPlugin: true, callbackId: 'open-deepseek-tutor', args: {} },
      '*'
    )
  );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__sdkCalls.filter(
            (c) =>
              c.methodName === 'window.openWidgetInRightSidebar' &&
              c.args.fileName === 'deepseek_tutor'
          ).length
      )
    )
    .toBeGreaterThan(previous);
  await page.evaluate(() =>
    window.postMessage(
      { isIntendedForRemNoteAPIPlugin: true, callbackId: 'open-deepseek-tutor-in-pane', args: {} },
      '*'
    )
  );
  await expect
    .poll(() =>
      page.evaluate(() => window.__sdkCalls.some((c) => c.methodName === 'window.openWidgetInPane'))
    )
    .toBe(true);
});
