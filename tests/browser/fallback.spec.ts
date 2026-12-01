import { expect, test } from '@playwright/test';

test('BroadcastChannel 不可用时仍从同源数据库刷新', async ({ context, page }) => {
  const observer = await context.newPage();
  await observer.addInitScript(() => Object.defineProperty(window, 'BroadcastChannel', { value: undefined }));
  await observer.goto('./#/staff?tablet=B');
  await expect(observer.getByTestId('checked')).toHaveText('0');
  await page.goto('./#/staff?tablet=A');
  await page.getByTestId('table-01').click();
  await page.getByPlaceholder('输入姓名、部分姓名或人员 ID').fill('DEMO-021');
  await page.getByRole('radio').check();
  await page.getByRole('button', { name: '确认签到', exact: true }).click();
  await expect(observer.getByTestId('checked')).toHaveText('1', { timeout: 10000 });
});

test('独立浏览器存储不会泄露另一台设备的签到记录', async ({ browser, page }) => {
  await page.goto('./#/staff?tablet=A');
  await page.getByTestId('table-01').click();
  await page.getByPlaceholder('输入姓名、部分姓名或人员 ID').fill('DEMO-002');
  await page.getByRole('radio').check();
  await page.getByRole('button', { name: '确认签到', exact: true }).click();
  await expect(page.getByTestId('checked')).toHaveText('1');
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const query = await mobile.newPage();
    await query.goto(new URL('query.html', page.url()).href);
    await query.getByRole('textbox', { name: '姓名', exact: true }).fill('王若宁');
    await query.getByRole('button', { name: '查询', exact: true }).click();
    await expect(query.getByRole('status')).toContainText('您尚未完成签到登记');
  } finally {
    await mobile.close();
  }
});
