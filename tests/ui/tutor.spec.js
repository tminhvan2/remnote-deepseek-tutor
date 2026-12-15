const { test, expect } = require('@playwright/test');

async function configure(page) {
  await page.getByRole('button', { name: 'Cài đặt', exact: true }).click();
  await page.getByLabel('Proxy token (chỉ trong phiên)').fill('test-only-token');
  await page.getByRole('button', { name: 'Lưu cài đặt' }).click();
}
test('sidebar loads at phone, tablet and desktop widths without horizontal overflow', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/?preview=1');
    await expect(page.getByRole('heading', { name: 'DeepSeek Tutor', exact: true })).toBeVisible();
    await expect(
      page.getByText('504 Absolutely Essential Words · Practice lesson', { exact: true })
    ).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
  }
  expect(errors).toEqual([]);
});
test('real UI supports streaming, answer grading, progress, drafts and persisted history with mocked provider', async ({
  page,
}) => {
  let calls = 0;
  await page.route('**/chat/completions', async (route) => {
    calls++;
    const payload = route.request().postDataJSON();
    const prompt = payload.messages[0].content;
    expect(prompt).toContain('<study_material>');
    if (payload.stream) {
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: 'data: {"choices":[{"delta":{"content":"What does abandon mean? Use it in your own sentence."}}]}\n\ndata: {"choices":[],"usage":{"prompt_tokens":120,"completion_tokens":20}}\n\ndata: [DONE]\n\n',
      });
    } else {
      const content = prompt.includes('"cards"')
        ? JSON.stringify({
            cards: [{ front: 'What does abandon mean?', back: 'To leave behind or give up.' }],
          })
        : JSON.stringify({ feedback: 'Đúng. Bạn đã dùng từ đúng ngữ cảnh.', score: 0.9 });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          choices: [{ message: { content } }],
          usage: { prompt_tokens: 100, completion_tokens: 30 },
        }),
      });
    }
  });
  await page.goto('/?preview=1');
  await configure(page);
  await page.getByRole('button', { name: 'Bắt đầu học', exact: true }).click();
  await expect(
    page.getByText('What does abandon mean? Use it in your own sentence.', { exact: true })
  ).toBeVisible();
  await page
    .getByLabel('Câu trả lời hoặc câu hỏi')
    .fill('It means to leave behind. They abandoned the unsafe road.');
  await page.getByRole('button', { name: 'Chấm câu trả lời', exact: true }).click();
  await expect(page.getByText(/Đánh giá AI: 90%/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Chấm câu trả lời', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Tiến độ', exact: true }).click();
  await expect(page.getByText('90%', { exact: true })).toBeVisible();
  await expect(page.getByText('120', { exact: true })).not.toBeVisible();
  await page.getByRole('button', { name: 'Flashcards', exact: true }).click();
  await page.getByRole('button', { name: 'Đề xuất flashcards', exact: true }).click();
  await expect(page.getByLabel('Mặt trước')).toHaveValue('What does abandon mean?');
  expect(calls).toBe(3);
  // Preview must never write cards into a real RemNote account.
  await expect(page.getByRole('button', { name: 'Xem xác nhận tạo 1 thẻ' })).toBeDisabled();
  await page.reload();
  await page.getByRole('button', { name: 'Học cùng Tutor', exact: true }).click();
  await expect(page.getByText(/Đánh giá AI: 90%/)).toBeVisible();
  expect(calls).toBe(3);
});
test('missing token opens setup without sending a provider request', async ({ page }) => {
  let calls = 0;
  await page.route('**/chat/completions', (route) => {
    calls++;
    return route.abort();
  });
  await page.goto('/?preview=1');
  await page.getByRole('button', { name: 'Bắt đầu học', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Nhập proxy token');
  await expect(page.getByLabel('Proxy token (chỉ trong phiên)')).toBeVisible();
  expect(calls).toBe(0);
});
test('provider errors do not add grades or fake assistant messages', async ({ page }) => {
  await page.route('**/chat/completions', (route) =>
    route.fulfill({
      status: 402,
      contentType: 'application/json',
      body: '{"error":{"message":"Tài khoản DeepSeek không đủ số dư."}}',
    })
  );
  await page.goto('/?preview=1');
  await configure(page);
  await page.getByRole('button', { name: 'Bắt đầu học', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('không đủ số dư');
  await expect(page.getByRole('button', { name: 'Bắt đầu học', exact: true })).toBeEnabled();
  expect(await page.locator('.message.assistant').count()).toBe(0);
});
