// 干粮来源与保底：每日口粮、召回与超时退款、稿费分账、互动奖励上限、街坊粮仓。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { JobPayload } from '@pets/shared';
import { mockOutput } from '../../worker/src/mock.ts';
import { creditJobReward, creditSocial } from '../src/economy.ts';
import { call, ok, player, start, workerToken, type Server } from './helpers.ts';

const MIN = 60_000;
const DAY = 86_400_000;

/** 直接设定余额，并补一条流水保持对账。 */
function setBalance(s: Server, uid: string, grains: number, rationClaimed = true) {
  const { db } = s.app;
  const cur = db.get<{ g: number }>(`SELECT food_grains AS g FROM users WHERE uid = ?`, uid)!.g;
  db.run(`UPDATE users SET food_grains = ?, last_subsidy_day = ? WHERE uid = ?`, grains, rationClaimed ? new Date().toISOString().slice(0, 10) : null, uid);
  db.run(`INSERT INTO food_ledger (uid, delta, reason, created_at) VALUES (?, ?, 'test', 0)`, uid, grains - cur);
}
const balance = (s: Server, uid: string) => s.app.db.get<{ g: number }>(`SELECT food_grains AS g FROM users WHERE uid = ?`, uid)!.g;
const uidOf = async (s: Server, token: string) => (await ok(s, 'GET', '/api/me', token)).uid as string;
function assertBooks(s: Server) {
  const bad = s.app.db.all(
    `SELECT u.uid FROM users u WHERE u.food_grains != (SELECT COALESCE(SUM(delta), 0) FROM food_ledger l WHERE l.uid = u.uid)`,
  );
  assert.deepEqual(bad, [], '余额必须和流水对得上');
}
const solo = (s: Server, token: string) => ok(s, 'POST', '/api/outings', token, { mode: 'solo', item_ids: [] });
const claim = async (s: Server, token: string) => (await ok(s, 'POST', '/api/jobs/claim', token, { wait_sec: 0 })).job as JobPayload;
const submit = (s: Server, token: string, job: JobPayload, output: unknown = mockOutput(job)) =>
  ok(s, 'POST', `/api/jobs/${job.job_id}/submit`, token, { output });

test('每日口粮：剩零头也能领，宠物在外也能领，存粮够 3 份不发', async () => {
  const s = await start();
  try {
    const a = await player(s, '零头');
    for (const grains of [0, 1, 99, 299]) {
      setBalance(s, a.uid, grains, false);
      const me = await ok(s, 'GET', '/api/me', a.token);
      assert.equal(me.food_grains, grains + 100);
      assert.equal(me.ration_arrived, true);
      const again = await ok(s, 'GET', '/api/me', a.token);
      assert.equal(again.food_grains, grains + 100, '同一天只发一次');
      assert.equal(again.ration_arrived, false);
    }
    setBalance(s, a.uid, 300, false);
    assert.equal((await ok(s, 'GET', '/api/me', a.token)).food_grains, 300);
    setBalance(s, a.uid, 100, false);
    await solo(s, a.token);
    assert.equal((await ok(s, 'GET', '/api/me', a.token)).food_grains, 100);
    assertBooks(s);
  } finally { await s.close(); }
});

test('召回：不满半小时不退，满半小时退，动笔后不能召回', async () => {
  const s = await start();
  try {
    const a = await player(s, '煤球', { secret: '主人偷偷练习跳舞' });
    setBalance(s, a.uid, 300);
    const { db } = s.app;
    const go = () => ok(s, 'POST', '/api/outings', a.token, { mode: 'pair', item_ids: a.items.slice(0, 2), secret_id: a.secretId });
    const age = (ms: number) => db.run(`UPDATE outings SET started_at = ? WHERE owner_uid = ? AND status != 'returned'`, Date.now() - ms, a.uid);

    await go();
    age(29 * MIN);
    assert.equal((await ok(s, 'POST', '/api/outings/recall', a.token)).refunded, 0);
    assert.equal(balance(s, a.uid), 200);
    const room = await ok(s, 'GET', '/api/room', a.token);
    assert.equal(room.outing, null);
    assert.equal(room.pet.status, 'home');
    assert.ok(room.items.every((i: { status: string }) => i.status === 'room'));
    assert.equal(room.secrets[0].status, 'home');
    assert.equal((await call(s, 'POST', '/api/outings/recall', a.token)).status, 409);

    await go();
    age(30 * MIN);
    assert.equal((await ok(s, 'POST', '/api/outings/recall', a.token)).refunded, 100);
    assert.equal(balance(s, a.uid), 200);

    await solo(s, a.token);
    age(60 * MIN);
    await claim(s, (await workerToken(s, '写手')).workerToken);
    assert.equal((await call(s, 'POST', '/api/outings/recall', a.token)).status, 409);
    assertBooks(s);
  } finally { await s.close(); }
});

test('超时：没写手动笔就自动回家退款，没到时间不动', async () => {
  const s = await start();
  try {
    const a = await player(s, '煤球');
    setBalance(s, a.uid, 100);
    await solo(s, a.token);
    const now = Date.now();
    s.app.engine.sweep(now + DAY - MIN);
    assert.equal(balance(s, a.uid), 0);
    s.app.engine.sweep(now + DAY + MIN);
    assert.equal(balance(s, a.uid), 100);
    assert.equal((await ok(s, 'GET', '/api/room', a.token)).pet.status, 'home');
    const note = (await ok(s, 'GET', '/api/notifications', a.token)).find((n: { kind: string }) => n.kind === 'pet_lost');
    assert.equal(note.payload.reason, 'no_writer');
    s.app.engine.sweep(now + 2 * DAY);
    assert.equal(balance(s, a.uid), 100, '不会重复退款');
    assertBooks(s);
  } finally { await s.close(); }
});

test('故事停在半路：主人全额退款，已交稿的写手照付，主人自己写的不重复付', async () => {
  const s = await start({ workerIndependence: 'off' });
  try {
    const a = await player(s, '煤球');
    setBalance(s, a.uid, 100);
    await solo(s, a.token);
    const own = await ok(s, 'POST', '/api/workers', a.token, { name: '自己' });
    s.app.db.run(`UPDATE workers SET kind = 'mock' WHERE worker_id = ?`, own.worker_id);
    const w = await workerToken(s, '写手');
    const writer = await uidOf(s, w.userToken);
    await submit(s, own.token, await claim(s, own.token));
    const job = await claim(s, w.workerToken);
    await submit(s, w.workerToken, job);
    const now = Date.now();
    s.app.engine.sweep(now + DAY - MIN);
    assert.equal(balance(s, writer), 300);
    s.app.engine.sweep(now + DAY + MIN);
    assert.equal(balance(s, a.uid), 100);
    assert.equal(balance(s, writer), 300 + job.reward_grains);
    const notes = await ok(s, 'GET', '/api/notifications', w.userToken);
    assert.deepEqual(notes[0].payload, { reason: 'unfinished', grains: job.reward_grains, shared: 0 });
    assertBooks(s);
  } finally { await s.close(); }
});

test('打回重写换了人：两位写手平分这一节，总量仍守恒', async () => {
  const s = await start({ workerIndependence: 'off', outlineCandidates: 1 });
  try {
    const a = await player(s, '煤球');
    await solo(s, a.token);
    const first = await workerToken(s, '初稿');
    const second = await workerToken(s, '改稿');
    let active = first;
    let sentBack = false;
    for (let i = 0; i < 60; i++) {
      const job = await claim(s, active.workerToken);
      if (!job) break;
      const out = mockOutput(job) as Record<string, unknown>;
      if (job.stage === 'review' && !sentBack) {
        sentBack = true;
        await submit(s, active.workerToken, job, { ...out, verdict: 'rewrite', rewrite: [{ stage: 'lore', reason: '传说太平淡' }] });
        active = second;
      } else await submit(s, active.workerToken, job, out);
    }
    const { db } = s.app;
    assert.equal(db.get<{ status: string }>(`SELECT status FROM encounters`)!.status, 'done');
    const paid = (uid: string) => db.get<{ s: number }>(`SELECT COALESCE(SUM(delta), 0) AS s FROM food_ledger WHERE uid = ? AND reason = 'job_reward'`, uid)!.s;
    const [one, two] = [paid(await uidOf(s, first.userToken)), paid(await uidOf(s, second.userToken))];
    assert.equal(one + two, 100);
    // 改稿人：传说 8 和审稿 8 各分一半，记忆 6 全拿
    assert.equal(two, 14);
    assertBooks(s);
  } finally { await s.close(); }
});

test('互动奖励：每天合计最多 1 份，系统账号不发', async () => {
  const s = await start();
  try {
    const a = await player(s, '煤球');
    const now = Date.now();
    const got = Array.from({ length: 7 }, (_, i) => creditSocial(s.app.db, a.uid, 'gift', `i${i}`, now));
    assert.deepEqual(got, [20, 20, 20, 20, 20, 0, 0]);
    assert.equal(creditSocial(s.app.db, a.uid, 'rate', 'next', now + DAY), 20);
    assert.equal(creditSocial(s.app.db, 'u_world', 'gift', 'x', now), 0);
    assertBooks(s);
  } finally { await s.close(); }
});

test('街坊粮仓：超额稿费入仓，没粮的人每天领两次，领到时知道来自谁', async () => {
  const s = await start();
  try {
    const rich = await player(s, '高产写手');
    const other = await player(s, '第二位写手');
    const poor = await player(s, '没粮的人');
    const { db } = s.app;
    const now = Date.now();
    setBalance(s, rich.uid, 1950);
    assert.deepEqual(creditJobReward(db, rich.uid, 110, 'e1', now), { credited: 50, shared: 60 });
    setBalance(s, rich.uid, 0);
    assert.deepEqual(creditJobReward(db, rich.uid, 1000, 'e2', now), { credited: 950, shared: 50 });
    setBalance(s, other.uid, 2000);
    assert.deepEqual(creditJobReward(db, other.uid, 190, 'e3', now), { credited: 0, shared: 190 });

    assert.equal((await call(s, 'POST', '/api/pantry/claim', poor.token)).status, 409, '还有干粮时不能领');
    setBalance(s, poor.uid, 40);
    assert.equal((await ok(s, 'GET', '/api/me', poor.token)).pantry_ready, true);
    assert.deepEqual(await ok(s, 'POST', '/api/pantry/claim', poor.token), { grains: 100, donors: ['高产写手'] });
    assert.equal(balance(s, poor.uid), 140);
    setBalance(s, poor.uid, 0);
    assert.deepEqual((await ok(s, 'POST', '/api/pantry/claim', poor.token)).donors, ['高产写手', '第二位写手']);
    setBalance(s, poor.uid, 0);
    const food = await ok(s, 'GET', '/api/food', poor.token);
    assert.deepEqual(food.pantry, { grains: 100, claims_left: 0, needy: true, can_claim: false });
    assert.equal((await call(s, 'POST', '/api/pantry/claim', poor.token)).status, 409);
    assert.equal((await ok(s, 'GET', '/api/workers', rich.token)).shared_grains, 110);
    assertBooks(s);
  } finally { await s.close(); }
});
