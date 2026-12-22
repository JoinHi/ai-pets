// npm run build && node apps/web/test/studio.ts (Chrome, local disposable database)
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { start, workerToken } from '../../server/test/helpers.ts';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
const s = await start({ webDistDir: path.resolve(import.meta.dirname, '../dist') });
const chrome = await chromium.launch({ channel: 'chrome' });
const page = await chrome.newPage({
  locale: 'zh-CN',
  viewport: { width: 375, height: 812 },
  hasTouch: true,
  isMobile: true,
});
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));
page.setDefaultTimeout(5000);
const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
const shot = async (name: string) => {
  if (process.env.STUDIO_CAPTURE)
    await page.screenshot({ path: path.join(process.env.STUDIO_CAPTURE, name + '.png') });
};
try {
  const signup = await page.request.post(s.base + '/api/auth/register', {
    headers: { 'x-pets': '1', origin: s.base },
    data: { nickname: '画室访客' },
  });
  assert.ok(signup.ok(), String(signup.status()));
  await page.goto(s.base);
  await click('自己画');
  await click('对称');
  await page.locator('.ps-palette button').nth(24).click();
  await click('3');
  const board = page.locator('.ps-board');
  await board.tap({ position: { x: 105, y: 150 } });
  await click('↶ 撤销');
  assert.ok(await page.locator('.ps header .mint').isDisabled());
  await click('↷ 重做');
  // Draw a symmetric cat through the actual palette, brush and fill controls.
  await click('↶ 撤销');
  await click('1');
  const box = await board.boundingBox();
  if (!box) throw Error('Missing drawing board');
  const point = (x: number, y: number) =>
    [box.x + ((x + 0.5) * box.width) / 32, box.y + ((y + 0.5) * box.height) / 32] as const;
  async function pathStroke(c: number, points: number[][]) {
    await page.locator('.ps-palette button').nth(c).click();
    for (const [i, [x, y]] of points.entries()) {
      await page.mouse.move(...point(x, y));
      if (!i) await page.mouse.down();
    }
    await page.mouse.up();
  }
  await pathStroke(0, [
    [15, 8],
    [12, 8],
    [8, 4],
    [6, 4],
    [6, 12],
    [4, 15],
    [4, 19],
    [6, 22],
    [11, 24],
    [15, 24],
  ]);
  await click('填充');
  await page.locator('.ps-palette button').nth(5).click();
  await page.mouse.click(...point(12, 13));
  await click('画笔');
  await pathStroke(24, [
    [7, 7],
    [7, 10],
    [9, 9],
    [7, 8],
  ]);
  await pathStroke(0, [
    [10, 15],
    [10, 17],
    [11, 17],
    [11, 16],
  ]);
  await pathStroke(25, [
    [7, 19],
    [10, 19],
  ]);
  await pathStroke(0, [
    [15, 18],
    [15, 19],
    [14, 20],
    [13, 20],
  ]);
  await pathStroke(24, [[15, 18]]);
  await pathStroke(23, [
    [10, 24],
    [10, 26],
    [15, 26],
  ]);
  await pathStroke(24, [
    [11, 25],
    [15, 25],
    [14, 24],
    [15, 24],
  ]);
  await pathStroke(0, [
    [3, 17],
    [6, 18],
  ]);
  await pathStroke(0, [
    [3, 21],
    [6, 20],
  ]);
  await shot('studio');
  await click('完成 ✓');
  await page.locator('form input').first().fill('年糕');
  await page.locator('form input').nth(1).fill('好家伙');
  await page.locator('textarea').first().fill('爱吃糖的小猫');
  await page.locator('textarea').nth(1).fill('收集圆圆的东西');
  await click('就决定是它啦');
  await page.locator('.pet-badge-pill').click();
  await click('编辑资料');
  // 没改画面就点完成，保存时不应提交画稿。
  await click('重画形象');
  await page.locator('.ps header .mint:enabled').click();
  const [patch] = await Promise.all([
    page.waitForRequest((r) => r.url().endsWith('/api/pets/me') && r.method() === 'PATCH'),
    click('保存档案'),
  ]);
  assert.equal(patch.postDataJSON().drawing, undefined);
  await click('编辑资料');
  await click('重画形象');
  await page.locator('.ps header .mint:enabled').waitFor();
  await page.locator('.ps-palette button').nth(19).click();
  await page.mouse.click(...point(14, 9));
  await click('完成 ✓');
  await click('保存档案');
  await click('关闭');
  await click('百宝箱与做礼物');
  await click('✦ AI 帮我画');
  await page.locator('.ps-ai textarea').fill('一个带着红丝带的小玻璃瓶');
  await page.locator('.ps-ai .mint:enabled').click();
  await page.getByText(/等待画师接单/).waitFor();
  // 轮询失败一次后要能自己恢复，后面的画稿仍会自动出现。
  await page.route('**/api/studio', (r) => r.fulfill({ status: 502, body: '{}' }), { times: 1 });
  await page.locator('.ps-ai .err').waitFor();
  await page.locator('.ps-ai .err').waitFor({ state: 'detached', timeout: 10000 });
  const w = await workerToken(s, '画师', 'mcp');
  const client = new Client({ name: 'studio-test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(s.base + '/mcp/' + w.workerToken)));
  const claim = await client.callTool({ name: 'claim_job', arguments: {} });
  const id = JSON.stringify(claim.content).match(/art_[a-zA-Z0-9_-]+/)![0];
  const bottle = [
    ['rect', 18, 12, 3, 19, 8],
    ['rect', 10, 11, 8, 20, 15],
    ['oval', 8, 5, 11, 26, 29],
    ['oval', 11, 6, 12, 25, 28],
    ['oval', 10, 7, 18, 24, 27],
    ['line', 6, 10, 16, 10, 20],
    ['rect', 24, 10, 9, 21, 11],
    ['line', 23, 17, 11, 22, 16],
  ];
  const result = await client.callTool({
    name: 'submit_job',
    arguments: {
      job_id: id,
      output: { designs: [bottle, [...bottle, ['oval', 24, 5, 6, 14, 12], ['oval', 24, 17, 6, 26, 12]]] },
    },
  });
  assert.ok(!result.isError);
  await client.close();
  await page.locator('.ps-options button').last().click();
  await shot('art');
  await click('接着画');
  await page.locator('.ps-palette button').nth(6).click();
  await board.tap({ position: { x: 120, y: 165 } });
  await click('完成 ✓');
  await page.locator('.modal form input').first().fill('月亮瓶');
  await page.locator('.modal form textarea').first().fill('装了一瓶月光');
  await click('摆进小木屋');
  await page.locator('.item-card').first().waitFor();
  assert.equal(s.app.db.get("select art_source from items where name='月亮瓶'")?.art_source, 'mixed');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByText('做一件新礼物').click();
  await click('本机草稿');
  await page.locator('.ps-draft button').first().click();
  await shot('desktop');
  await click('预览');
  await page.locator('.ps-room .sprite-img').first().waitFor();
  await shot('room');
  await page.keyboard.press('Escape');
  await page.locator('.modal').waitFor();
  assert.deepEqual(errors, []);
  console.log('Studio OK');
} catch (e) {
  console.log(errors, await page.locator('body').innerText());
  throw e;
} finally {
  await chrome.close();
  await s.close();
}
