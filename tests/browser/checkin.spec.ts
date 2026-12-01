import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const dbName = 'nankai-checkin-2026:/nankai-demo/';
const at = (page: Page, hash: string) => page.goto('./#/' + hash);
const dialog = (page: Page) => page.getByRole('dialog');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function selectPerson(page: Page, table: string, id: string) {
  await page.getByTestId('table-' + table).click();
  await page.getByPlaceholder('输入姓名、部分姓名或人员 ID').fill(id);
  await dialog(page).getByRole('radio').check();
}
async function register(page: Page, table: string, id: string) {
  await selectPerson(page, table, id);
  await button(page, '确认签到').click();
  await expect(dialog(page)).toHaveCount(0);
}
async function twice(page: Page) {
  await dialog(page).getByRole('button', { name: '继续', exact: true }).click();
  await dialog(page).getByRole('button', { name: '确认执行', exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
}
function readRecords(page: Page) {
  return page.evaluate(name => new Promise<{ personId: string; tableId: string; checkedInAt: string }[]>((resolve, reject) => {
    const open = indexedDB.open(name);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('checkins');
      const all = tx.objectStore('checkins').getAll();
      tx.oncomplete = () => { db.close(); resolve(all.result); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }), dbName);
}

test('签到成功、重名选择、名单外拒绝、刷新保留和三标签同步', async ({ page, context }) => {
  const b = await context.newPage(), c = await context.newPage();
  await Promise.all([at(page, 'staff?tablet=A'), at(b, 'staff?tablet=B'), at(c, 'staff?tablet=C')]);
  await expect(page.getByTestId('unchecked')).toHaveText('200');
  await page.getByTestId('table-01').click();
  await page.getByPlaceholder('输入姓名、部分姓名或人员 ID').fill('无效人名');
  await expect(button(page, '确认签到')).toBeDisabled();
  await page.getByPlaceholder('输入姓名、部分姓名或人员 ID').fill('王明');
  await expect(dialog(page).getByRole('radio')).toHaveCount(2);
  await dialog(page).getByRole('radio', { name: /DEMO-200/ }).check();
  await button(page, '确认签到').click();
  await expect(page.getByText('王明已签到，已登记至01 号桌。')).toBeVisible();
  await expect(b.getByTestId('checked')).toHaveText('1');
  await expect(c.getByTestId('remaining')).toHaveText('199');
  await b.reload();
  await b.getByTestId('table-02').click();
  await b.getByPlaceholder('输入姓名、部分姓名或人员 ID').fill('DEMO-200');
  await expect(dialog(b).getByText('已签到 · 01 号桌')).toBeVisible();
  await expect(dialog(b).getByRole('radio')).toBeDisabled();
  expect(await readRecords(page)).toEqual([{ personId: 'DEMO-200', tableId: 'table-1', checkedInAt: expect.any(String) }]);
});

async function blockWrites(page: Page) {
  await page.evaluate(name => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open(name);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('checkins', 'readwrite');
      const store = tx.objectStore('checkins');
      let stop = false;
      const deadline = performance.now() + 15000;
      Object.assign(window, { releaseTestLock: () => { stop = true; } });
      function keepAlive() {
        if (!stop && performance.now() < deadline) store.count().onsuccess = keepAlive;
      }
      store.count().onsuccess = () => { keepAlive(); resolve(); };
      tx.oncomplete = () => db.close();
    };
  }), dbName);
}

test('真实 Chromium 中两个标签同时提交最后一席，复查事务提交后的记录', async ({ page, context }) => {
  const b = await context.newPage(), guard = await context.newPage();
  await at(page, 'admin');
  await button(page, '导出、备份与日志').click();
  await button(page, '初始化演示数据').click();
  await twice(page);
  await Promise.all([at(page, 'staff?tablet=A'), at(b, 'staff?tablet=B'), guard.goto('./')]);
  await Promise.all([selectPerson(page, '01', 'DEMO-199'), selectPerson(b, '01', 'DEMO-200')]);
  await blockWrites(guard);
  try {
    await Promise.all([button(page, '确认签到').click(), button(b, '确认签到').click()]);
    await expect(button(page, '正在登记…')).toBeVisible();
    await expect(button(b, '正在登记…')).toBeVisible();
  } finally {
    await guard.evaluate(() => (window as Window & { releaseTestLock?: () => void }).releaseTestLock?.());
  }
  const table = await readRecords(guard);
  expect(table.filter(record => record.tableId === 'table-1')).toHaveLength(10);
  expect(table.filter(record => ['DEMO-199', 'DEMO-200'].includes(record.personId))).toHaveLength(1);
  await expect.poll(async () =>
    Number(await page.getByText(/已签到，已登记至/).count()) + Number(await b.getByText(/已签到，已登记至/).count()),
  ).toBe(1);
  await expect.poll(async () =>
    Number(await page.getByRole('alert').count()) + Number(await b.getByRole('alert').count()),
  ).toBe(1);
  const loser = await page.getByRole('alert').count() ? page : b;
  await expect(loser.getByRole('alert')).toContainText('已满');
  await expect(dialog(loser).getByText('本桌已满员，可查看已登记人员名单。')).toBeVisible();
});

test('真实浏览器运行三项实验并验证失败者的原桌记录', async ({ page }) => {
  await at(page, 'lab');
  for (const [name, outcome] of [
    ['两台平板争抢最后一席', '目标桌由 9 人增至 10 人'],
    ['两台平板同时登记同一人', '该人员仅有 1 条签到记录'],
    ['两人同时换入仅剩一席的桌', '换桌失败者保留原座位'],
  ]) {
    await button(page, name).click();
    await expect(page.getByRole('status')).toContainText(outcome);
    await expect(page.getByText('事务已提交', { exact: false })).toHaveCount(1);
  }
});

test('管理员换桌、撤销会自动同步到打开的工作人员页', async ({ page, context }) => {
  await at(page, 'staff');
  await register(page, '01', 'DEMO-002');
  const staff = await context.newPage();
  await at(staff, 'staff?tablet=C');
  await at(page, 'admin');
  await button(page, '签到记录').click();
  await button(page, '换桌').click();
  await dialog(page).getByLabel('目标桌号').selectOption('table-2');
  await button(page, '确认换桌').click();
  await expect(staff.getByTestId('table-02')).toHaveAccessibleName(/已登记 1\/10/);
  expect((await readRecords(staff))[0].tableId).toBe('table-2');
  await button(page, '撤销签到').click();
  await twice(page);
  await expect(staff.getByTestId('checked')).toHaveText('0');
  expect(await readRecords(staff)).toEqual([]);
});

test('CSV 校验和导入、Excel 导出并重新导入、各文件可下载', async ({ page }) => {
  await at(page, 'admin');
  const uploader = page.getByLabel('导入 Excel 或 CSV');
  await uploader.setInputFiles({
    name: 'invalid.csv', mimeType: 'text/csv',
    buffer: Buffer.from('唯一ID,姓名\nP01,同名\nP01,重复'),
  });
  await expect(page.getByText(/唯一 ID 与第 2 行重复/)).toBeVisible();
  await expect(button(page, '确认导入')).toBeDisabled();
  await uploader.setInputFiles({
    name: 'valid.csv', mimeType: 'text/csv',
    buffer: Buffer.from('唯一ID,姓名,毕业年份,院系,备注\nP01,同名,2001,甲院,测试\nP02,同名,2002,乙院,测试'),
  });
  await expect(page.getByText(/2 条通过校验/)).toBeVisible();
  await button(page, '确认导入').click();
  await expect(page.getByText('人员资料已保存。')).toHaveCount(0);
  await expect(page.getByText('名单已导入。')).toBeVisible();
  const [template] = await Promise.all([page.waitForEvent('download'), button(page, '下载 Excel 模板').click()]);
  const xlsxPath = test.info().outputPath('template.xlsx');
  await template.saveAs(xlsxPath);
  await uploader.setInputFiles(xlsxPath);
  await expect(page.getByText('示例校友', { exact: true })).toBeVisible();
  await button(page, '确认导入').click();
  await expect(page.getByText(/显示 203 \/ 203 人/)).toBeVisible();
  await button(page, '导出、备份与日志').click();
  for (const [name, extension] of [['导出 Excel', '.xlsx'], ['导出 CSV', '.csv']]) {
    const [download] = await Promise.all([page.waitForEvent('download'), button(page, name).click()]);
    expect(download.suggestedFilename()).toMatch(new RegExp(extension.replace('.', '\\.') + '$'));
    expect(await download.failure()).toBeNull();
  }
});

test('容量修改、布局、备份清空与恢复在真实浏览器生效', async ({ page }) => {
  await at(page, 'staff');
  await register(page, '01', 'DEMO-002');
  await at(page, 'admin');
  await button(page, '桌位与布局').click();
  await page.getByTestId('table-01').click();
  await dialog(page).getByLabel('每桌容量').fill('7');
  await dialog(page).getByLabel('横向中心 %').fill('12');
  await button(page, '保存圆桌').click();
  await expect(page.getByTestId('table-01')).toHaveAttribute('style', /left: 12%/);
  await button(page, '编辑舞台及通道').click();
  await dialog(page).getByLabel('名称', { exact: true }).first().fill('新舞台');
  await button(page, '保存布局').click();
  await expect(page.getByText('新舞台', { exact: true })).toBeVisible();
  await button(page, '导出、备份与日志').click();
  const [backup] = await Promise.all([page.waitForEvent('download'), button(page, '下载 JSON 备份').click()]);
  const path = test.info().outputPath('backup.json');
  await backup.saveAs(path);
  await button(page, '清空全部本地数据').click();
  await twice(page);
  expect(await readRecords(page)).toEqual([]);
  await page.getByLabel('选择 JSON 备份').setInputFiles(path);
  await twice(page);
  expect(await readRecords(page)).toHaveLength(1);
  await at(page, 'staff');
  await expect(page.getByTestId('table-01')).toHaveAccessibleName(/已登记 1\/7/);
  await expect(page.getByText('新舞台', { exact: true })).toBeVisible();
});

test('子路径直接访问与刷新，二维码 PNG 链接包含 Pages 子路径', async ({ page }) => {
  const urls: string[] = [];
  page.on('request', req => urls.push(req.url()));
  for (const [route, heading] of [['staff?tablet=B', '签到选桌系统'], ['query', '桌号查询'], ['admin', '管理后台']]) {
    await page.goto('about:blank');
    const response = route === 'query' ? await page.goto('./query.html') : await at(page, route);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    expect((await page.reload())?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  }
  expect(urls.filter(url => /\.[mc]?js$|\.css$/.test(url)).every(url => url.includes('/nankai-demo/assets/'))).toBe(true);
  await button(page, '查询二维码').click();
  await expect(page.getByText(/请填写 GitHub Pages/)).toBeVisible();
  await page.getByLabel('部署首页地址').fill('https://example.github.io/nankai-2026/');
  await button(page, '生成二维码').click();
  await expect(page.getByRole('img', { name: '桌号查询二维码' })).toHaveAttribute('src', /^data:image\/png;base64,/);
  await expect(page.getByRole('link', { name: 'https://example.github.io/nankai-2026/query.html' })).toBeVisible();
  const [qr] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: '下载二维码 PNG' }).click()]);
  expect(qr.suggestedFilename()).toBe('nankai-table-lookup.png');
  expect(await qr.failure()).toBeNull();
});

test('手机查询区分未签到、无匹配、重名和已签到桌位', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./query.html');
  const name = page.getByRole('textbox', { name: '姓名', exact: true });
  await name.fill('姓名不存在');
  await button(page, '查询').click();
  await expect(page.getByRole('status')).toContainText('未查询到相关信息');
  await name.fill('王若宁');
  await button(page, '查询').click();
  await expect(page.getByRole('status')).toContainText('您尚未完成签到登记');
  await button(page, '体验固定示例').click();
  await name.fill('王明');
  await button(page, '查询').click();
  await expect(page.getByRole('status').last()).toContainText('同名人员');
  await page.getByPlaceholder('人员 ID、毕业年份或院系').fill('DEMO-001');
  await button(page, '查询').click();
  await expect(page.getByText('王明 · 已签到')).toBeVisible();
  await expect(page.getByText('01 号桌', { exact: true })).toBeVisible();
  await button(page, '查看桌位位置').click();
  await expect(page.getByLabel('01 号桌', { exact: true })).toHaveAttribute('aria-current', 'location');
});

test('三种实际视口容纳业务界面，平板横屏桌位可点击', async ({ page }) => {
  for (const [width, height] of [[1024, 768], [1280, 800], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await at(page, 'staff');
    await expect(page.getByRole('heading', { name: '宴会厅桌位图' })).toBeVisible();
    const table = page.getByTestId('table-20');
    await expect(table).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    expect((await table.boundingBox())!.width).toBeGreaterThan(44);
    await table.click();
    await expect(dialog(page)).toBeVisible();
    await button(page, '取消').click();
  }
});

test('多个标签真实并发争抢有限席位，同一人员只能提交一次', async ({ page, context }) => {
  await at(page, 'admin');
  await button(page, '桌位与布局').click();
  await page.getByTestId('table-01').click();
  await dialog(page).getByLabel('每桌容量').fill('3');
  await button(page, '保存圆桌').click();
  await expect(dialog(page)).toHaveCount(0);
  const tabs = await Promise.all(Array.from({ length: 6 }, () => context.newPage()));
  const choices = [['01', 'DEMO-001'], ['02', 'DEMO-001'], ['01', 'DEMO-002'],
    ['01', 'DEMO-003'], ['01', 'DEMO-004'], ['01', 'DEMO-005']];
  await Promise.all(tabs.map(async (tab, index) => {
    await at(tab, 'staff?tablet=' + (index % 2 ? 'B' : 'A'));
    await selectPerson(tab, choices[index][0], choices[index][1]);
  }));
  await blockWrites(page);
  try {
    await Promise.all(tabs.map(tab => button(tab, '确认签到').click()));
    await Promise.all(tabs.map(tab => expect(button(tab, '正在登记…')).toBeVisible()));
  } finally {
    await page.evaluate(() => (window as Window & { releaseTestLock?: () => void }).releaseTestLock?.());
  }
  const records = await readRecords(page);
  expect(records.filter(record => record.tableId === 'table-1')).toHaveLength(3);
  expect(records.filter(record => record.personId === 'DEMO-001')).toHaveLength(1);
  expect(records).toHaveLength(records.some(record => record.tableId === 'table-2') ? 4 : 3);
});


test('独立桌号查询页兼容旧二维码且没有管理或签到导航', async ({ page }) => {
  await at(page, 'staff');
  await register(page, '01', 'DEMO-002');
  await page.getByRole('link', { name: '桌号查询', exact: true }).click();
  await expect(page).toHaveURL(/\/nankai-demo\/query\.html$/);
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(page.getByRole('link')).toHaveCount(0);
  await page.getByRole('textbox', { name: '姓名', exact: true }).fill('王若宁');
  await button(page, '查询').click();
  await expect(page.getByText('01 号桌', { exact: true })).toBeVisible();

  await page.evaluate(() => { location.hash = '/admin'; });
  await expect(page.getByRole('heading', { name: '桌号查询' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '管理后台' })).toHaveCount(0);
  await at(page, 'query');
  await expect(page).toHaveURL(/\/query\.html$/);
  await expect(page.getByRole('heading', { name: '桌号查询' })).toBeVisible();
});

test('后台直接分桌签到和换桌，桌外环同步实际占用', async ({ page, context }) => {
  await at(page, 'admin');
  await button(page, '导出、备份与日志').click();
  await button(page, '初始化演示数据').click();
  await twice(page);

  const staff = await context.newPage();
  await at(staff, 'staff?tablet=A');
  const ring = (table: string) => staff.getByTestId('table-' + table).locator('.table-ring');
  await expect(ring('01')).toHaveAttribute('style', /--occupancy: 90%/);
  await expect(ring('04')).toHaveAttribute('style', /--occupancy: 0%/);
  await expect(staff.locator('.chair')).toHaveCount(0);

  await button(page, '人员名单').click();
  await page.getByLabel('搜索名单').fill('DEMO-199');
  await button(page, '分桌签到').click();
  await expect(dialog(page).getByRole('option', { name: /02 号桌.*满员/ })).toBeDisabled();
  await dialog(page).getByLabel('目标桌号').selectOption('table-1');
  await button(page, '确认分桌签到').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(ring('01')).toHaveAttribute('style', /--occupancy: 100%/);
  const original = (await readRecords(staff)).find(record => record.personId === 'DEMO-199');
  expect(original).toMatchObject({ tableId: 'table-1', checkedInAt: expect.any(String) });
  await expect(page.getByRole('row', { name: /DEMO-199/ })).toContainText('01 号桌');

  await button(page, '换桌').click();
  await dialog(page).getByLabel('目标桌号').selectOption('table-4');
  await button(page, '确认换桌').click();
  await expect(ring('01')).toHaveAttribute('style', /--occupancy: 90%/);
  await expect(ring('04')).toHaveAttribute('style', /--occupancy: 10%/);
  expect((await readRecords(staff)).find(record => record.personId === 'DEMO-199')).toEqual({ ...original, tableId: 'table-4' });

  await button(page, '签到记录').click();
  await page.getByLabel('签到状态').selectOption('pending');
  await page.getByLabel('搜索人员').fill('DEMO-200');
  await button(page, '分桌签到').click();
  await dialog(page).getByLabel('目标桌号').selectOption('table-4');
  await button(page, '确认分桌签到').click();
  await expect(ring('04')).toHaveAttribute('style', /--occupancy: 20%/);
  await expect(page.getByRole('row', { name: /DEMO-200/ })).toHaveCount(0);
});
