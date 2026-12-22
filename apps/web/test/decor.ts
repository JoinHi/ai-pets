import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { start } from '../../server/test/helpers.ts';
const s = await start({ webDistDir: path.resolve(import.meta.dirname, '../dist') });
const chrome = await chromium.launch({ channel: 'chrome' });
try {
  const page = await chrome.newPage({
    locale: 'zh-CN',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  page.setDefaultTimeout(5000);
  const send = async (url: string, data: object, method = 'POST') => {
    const res = await page.request.fetch(s.base + '/api/' + url, {
      method,
      headers: { 'x-pets': '1', origin: s.base },
      data,
    });
    assert.ok(res.ok(), String(res.status()));
    return res.json();
  };
  await send('auth/register', { nickname: '小院子' });
  const pet = await send('pets', {
    name: '年糕',
    personality: '开朗',
    catchphrase: '下雪了',
    hidden_obsession: '下雪',
  });
  const it = await send('items', {
    name: '初雪',
    description: '圣诞礼物',
    drawing: process.env.ART_FILE ? JSON.parse(readFileSync(process.env.ART_FILE, 'utf8')) : undefined,
  });
  await send(
    'room/placements',
    {
      placements: [
        { ref_kind: 'item', ref_id: it.item_id, pos_x: 192, pos_y: 112, z_index: 2 },
        { ref_kind: 'pet', ref_id: pet.pet_id, pos_x: 80, pos_y: 144, z_index: 1 },
      ],
    },
    'PUT',
  );
  const edit = page.getByRole('button', { name: '布置小家' });
  const item = page.locator('.sprite-wrap.item');
  const shot = async (name: string) => {
    if (process.env.STUDIO_CAPTURE)
      await page.locator('.room-frame').screenshot({ path: path.join(process.env.STUDIO_CAPTURE, name + '.png') });
  };
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(s.base);
    await edit.click();
    await item.tap();
    // 贴边的摆件选中后会平滑移进画面，等它停稳。
    let last = NaN;
    for (let x = (await item.boundingBox())!.x; x !== last; x = (await item.boundingBox())!.x) {
      last = x;
      await page.waitForTimeout(120);
    }
    const startBox = (await item.boundingBox())!;
    const ratio = startBox.width / 32;
    const corner = page.locator('.scale-knob.se');
    const handle = (await corner.boundingBox())!;
    await page.mouse.move(handle.x + 12, handle.y + 12);
    await page.mouse.down();
    await page.mouse.move(handle.x + 12 + 32 * ratio, handle.y + 12 + 32 * ratio, { steps: 8 });
    const save = () => page.waitForResponse((r) => r.url().endsWith('/api/room/placements') && r.ok());
    await Promise.all([save(), page.mouse.up()]);
    await page.getByText('2×', { exact: true }).waitFor();
    await shot('resize' + width);
    const b = (await item.boundingBox())!;
    assert.equal(b.width, b.height);
    assert.ok(Math.abs(b.width - 2 * startBox.width) < 1);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x - 6 * ratio, b.y + 51 * ratio, { steps: 8 });
    const shadow = page.locator('.drop-ghost');
    await shadow.waitFor();
    const relative = async (el: typeof item) => {
      const b = (await el.boundingBox())!;
      const room = (await page.locator('.room').boundingBox())!;
      return { ...b, x: b.x - room.x, y: b.y - room.y };
    };
    const ghost = await relative(shadow);
    await shot('shadow' + width);
    await Promise.all([save(), page.mouse.up()]);
    await page.reload();
    await item.waitFor();
    const after = await relative(item);
    console.log(width, ghost, after);
    for (const k of ['x', 'y', 'width', 'height'] as const) assert.ok(Math.abs(after[k] - ghost[k]) < 1, k);
    await send(
      'room/placements',
      {
        placements: [
          { ref_kind: 'item', ref_id: it.item_id, pos_x: 192, pos_y: 112, z_index: 2, display_size: 32 },
        ],
      },
      'PUT',
    );
  }

  // 看房间：窄屏能左右拖动，拖动不会误搬或误点摆件。
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(s.base);
  const view = page.locator('.room-view');
  const scrollX = () => view.evaluate((el) => el.scrollLeft);
  let saves = 0;
  page.on('request', (r) => { if (r.url().endsWith('/api/room/placements')) saves++; });
  await view.evaluate((el) => { el.scrollLeft = 200; });
  const grab = (await item.boundingBox())!;
  await page.mouse.move(grab.x + 20, grab.y + 20);
  await page.mouse.down();
  await page.mouse.move(grab.x - 80, grab.y + 20, { steps: 6 });
  await page.mouse.up();
  assert.equal(await scrollX(), 300, 'mouse pan');
  assert.equal(await page.getByRole('dialog').count(), 0, 'pan must not open the item');
  const cdp = await page.context().newCDPSession(page);
  const touchAt = (await item.boundingBox())!;
  await cdp.send('Input.synthesizeScrollGesture', {
    x: touchAt.x + 20, y: touchAt.y + 20, xDistance: 120, yDistance: 0, gestureSourceType: 'touch', preventFling: true,
  });
  assert.ok((await scrollX()) < 220, 'touch pan starting on an item');
  assert.equal(await page.getByRole('dialog').count(), 0);
  assert.equal(saves, 0, 'panning must not move items');
  await item.tap();
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');

  // 布置时只剩「完成」；把摆件拖到边缘，房间会自动跟过去。
  await edit.click();
  assert.equal(await page.locator('.hud-tl, .hud-tr, .hud-bl, .hud-br').locator('visible=true').count(), 0);
  await view.evaluate((el) => { el.scrollLeft = 200; });
  const carry = (await item.boundingBox())!;
  await page.mouse.move(carry.x + 32, carry.y + 32);
  await page.mouse.down();
  await page.mouse.move(380, carry.y + 32, { steps: 6 });
  await page.waitForFunction(() => {
    const el = document.querySelector('.room-view')!;
    return el.scrollLeft >= el.scrollWidth - el.clientWidth - 1;
  });
  await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/api/room/placements') && r.ok()),
    page.mouse.up(),
  ]);
  const { items } = await (await page.request.get(s.base + '/api/room')).json();
  assert.ok(items[0].pos_x >= 432, `carried to the far side, got ${items[0].pos_x}`);
  await page.getByRole('button', { name: '完成' }).click();
  await edit.waitFor();

  // 横放手机：整间房一屏看全，页面不出现滚动。
  for (const [width, height] of [[844, 390], [844, 330], [667, 331]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction((h) => document.querySelector('.room')!.clientHeight === h, height);
    const fit = await view.evaluate((el) => el.scrollWidth - el.clientWidth);
    assert.ok(fit <= 6, `${width}x${height} hides ${fit}px`);
  }
  console.log('Decor OK');
} finally {
  await chrome.close();
  await s.close();
}
