// 《铃铛镇串门记》出门新方案全量验收测试：
// 1. 接口边界、在途实际类型与画面钩子、旧版独行与 rule_version=1 兼容
// 2. 8% 邀约抽签、10/30/45 分钟临界点、首趟/连独行保护、全池可见性防误判、跨语/拉黑与 shadow 暗跑
// 3. 好友保护（invite_wait / invite_paired / guest 超 45 分钟不转独行）、解绑不重抽、并发锁配
// 4. 首批 6 个跨场开头、单宠/街坊去重、三段续篇路径、前情鉴权、好友暗号隐私、请客零侵入与分栏指标

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { JobPayload } from '@pets/shared';
import { loadConfig } from '../src/config.ts';
import { recentPetSeeds } from '../src/context.ts';
import { addGrains } from '../src/economy.ts';
import { mockOutput } from '../../worker/src/mock.ts';
import { call, mockWorker, ok, player, runWorkers, start, until, workerToken, type Server } from './helpers.ts';

async function befriend(s: Server, a: { token: string; uid: string }, b: { token: string; uid: string }) {
  const meB = await ok(s, 'GET', '/api/me', b.token);
  await ok(s, 'POST', '/api/friends/requests', a.token, { house_code: meB.house_code });
  await ok(s, 'POST', `/api/friends/requests/${a.uid}/accept`, b.token);
}

async function finishAll(s: Server, workers: string[], waitCheck: () => Promise<boolean>, generate?: (job: JobPayload) => unknown) {
  const crew = runWorkers(s, workers, generate);
  try {
    await until(waitCheck);
  } finally {
    await crew.stop();
  }
}

test('出门接口边界：请客禁止约伴纸条、应约禁止混带好友参数、在途返回实际 encounter_kind 与不剧透画面钩子', async () => {
  const s = await start({
    allowSelfWork: false,
    workerIndependence: 'off',
    pairTimeoutSec: 1800,
    soloInviteWaitSec: 600,
    consecutiveSoloTimeoutSec: 2700,
    soloInviteRate: 0,
  });
  try {
    const alice = await player(s, '豆包', { items: 1 });
    const bob = await player(s, '麻薯', { items: 1 });
    await befriend(s, alice, bob);
    addGrains(s.app.db, alice.uid, 500, 'test_topup', null, Date.now());

    // 请客局禁止携带约伴纸条
    const badGuest = await call(s, 'POST', '/api/outings', alice.token, {
      mode: 'pair', item_ids: [], target_uid: bob.uid, target_mode: 'guest', invite_note: '偷带纸条',
    });
    assert.equal(badGuest.status, 400);

    // 应约禁止夹带 target_uid / target_mode
    const inv = await ok(s, 'POST', '/api/outings', alice.token, {
      mode: 'pair', item_ids: [], target_uid: bob.uid, target_mode: 'invite',
    });
    const badAccept = await call(s, 'POST', '/api/outings', bob.token, {
      mode: 'pair', item_ids: [], invite_id: inv.invite_id, target_uid: alice.uid, target_mode: 'guest',
    });
    assert.equal(badAccept.status, 400);
    await ok(s, 'POST', '/api/outings/recall', alice.token);

    // 随缘出门（mode='pair'），超时转独行后，/api/room 返回实际 encounter_kind='solo'、NPC 名与定稿后的 live_hook
    const out = await ok(s, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: [] });
    const t0 = Date.now();
    s.app.db.run(`UPDATE outings SET started_at = ?, pool_entered_at = ?, first_pool_entered_at = ? WHERE outing_id = ?`, t0 - 2000_000, t0 - 2000_000, t0 - 2000_000, out.outing_id);

    const w = await workerToken(s, '写手一');
    const c1 = await ok(s, 'POST', '/api/jobs/claim', w.workerToken, { wait_sec: 0 });
    assert.ok(c1.job);
    assert.equal(c1.job.stage, 'outline');
    assert.equal(c1.job.context.encounter.kind, 'solo');

    // 大纲尚未定稿：已能看到实际 encounter_kind='solo' 与 NPC，但 outline_ready 仍为 false
    const roomBeforeOutline = await ok(s, 'GET', '/api/room', alice.token);
    assert.equal(roomBeforeOutline.outing.mode, 'pair');
    assert.equal(roomBeforeOutline.outing.encounter_kind, 'solo');
    assert.ok(roomBeforeOutline.outing.encounter_npc_name);
    assert.equal(roomBeforeOutline.outing.outline_ready, false);
    assert.equal(roomBeforeOutline.outing.live_hook, null);

    // 提交两份大纲并完成 outline_pick → 立刻透出不剧透画面钩子 live_hook
    await ok(s, 'POST', `/api/jobs/${c1.job.job_id}/submit`, w.workerToken, { output: mockOutput(c1.job) });
    const c2 = await ok(s, 'POST', '/api/jobs/claim', w.workerToken, { wait_sec: 0 });
    await ok(s, 'POST', `/api/jobs/${c2.job.job_id}/submit`, w.workerToken, { output: mockOutput(c2.job) });
    const cPick = await ok(s, 'POST', '/api/jobs/claim', w.workerToken, { wait_sec: 0 });
    assert.equal(cPick.job.stage, 'outline_pick');
    await ok(s, 'POST', `/api/jobs/${cPick.job.job_id}/submit`, w.workerToken, { output: mockOutput(cPick.job) });

    const roomAfterOutline = await ok(s, 'GET', '/api/room', alice.token);
    assert.equal(roomAfterOutline.outing.outline_ready, true);
    assert.ok(typeof roomAfterOutline.outing.live_hook === 'string' && roomAfterOutline.outing.live_hook.length > 5);
    assert.ok(roomAfterOutline.outing.encounter_location_name);
  } finally {
    await s.close();
  }
});

test('随缘新规则：首趟保护、8% 抽签 10/30/45 分钟临界点、有伴优先、全池防误判、跨语、拉黑与客串不干扰连独行保护', async () => {
  const s = await start({
    allowSelfWork: false,
    workerIndependence: 'off',
    pairTimeoutSec: 1800,
    soloInviteWaitSec: 600,
    consecutiveSoloTimeoutSec: 2700,
    crossLangWaitSec: 120,
    soloInviteRate: 1, // 强制命中抽签，测资格与边界
    officialDelaySec: 600,
  });
  const MIN = 60_000;
  try {
    const alice = await player(s, '团子', { items: 0 });
    const bob = await player(s, '花生', { items: 0 });
    const carol = await player(s, 'Biscuit', { items: 0 });
    await befriend(s, alice, bob);
    for (const u of [alice, bob, carol]) addGrains(s.app.db, u.uid, 1000, 'test_topup', null, Date.now());

    const w = await workerToken(s, '公证写手');
    const wRow = s.app.db.get<{ worker_id: string; owner_uid: string; kind: string }>(`SELECT worker_id, owner_uid, kind FROM workers WHERE owner_uid = (SELECT owner_uid FROM workers WHERE kind = 'mock' LIMIT 1)`)!;

    // 1. 首趟保护：即使 soloInviteRate=1，首趟新宠物跳过抽签，10 分钟不独行，30 分钟才转 pair_timeout
    const aFirst = await ok(s, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: [] });
    const aFirstRow = s.app.db.get<{ solo_invite_eligible: number; solo_invite_rolled: number; rule_version: number; prev_own_kind: string | null }>(
      `SELECT solo_invite_eligible, solo_invite_rolled, rule_version, prev_own_kind FROM outings WHERE outing_id = ?`, aFirst.outing_id,
    )!;
    assert.equal(aFirstRow.rule_version, 2);
    assert.equal(aFirstRow.solo_invite_eligible, 0, '首趟新宠物应跳过随机邀约抽签');
    assert.equal(aFirstRow.solo_invite_rolled, 0);
    assert.equal(aFirstRow.prev_own_kind, 'none');

    const t0 = s.app.db.get<{ started_at: number }>(`SELECT started_at FROM outings WHERE outing_id = ?`, aFirst.outing_id)!.started_at;
    assert.equal(s.app.engine.claim(wRow, t0 + 15 * MIN), null, '首趟 15 分钟不应提前独行');
    assert.equal(s.app.engine.claim(wRow, t0 + 29 * MIN), null, '首趟 29 分钟不到 30 分钟不应独行');

    // 2. 全池可见性修补：Alice 已等满 35 分钟，但 Bob 刚进入公海；Bob 自己的写手（受 allowSelfWork=false 限制）不能误判 Alice 落单！
    const bFirst = await ok(s, 'POST', '/api/outings', bob.token, { mode: 'pair', item_ids: [] });
    const now2 = Date.now();
    // 把 Alice 拨回 35 分钟前，Bob 拨回 1 分钟前（保证两人都不在未来时间）
    s.app.db.run(`UPDATE outings SET started_at = ?, pool_entered_at = ?, first_pool_entered_at = ? WHERE outing_id = ?`, now2 - 35 * MIN, now2 - 35 * MIN, now2 - 35 * MIN, aFirst.outing_id);
    s.app.db.run(`UPDATE outings SET started_at = ?, pool_entered_at = ?, first_pool_entered_at = ? WHERE outing_id = ?`, now2 - 1 * MIN, now2 - 1 * MIN, now2 - 1 * MIN, bFirst.outing_id);
    const bobWorker = await mockWorker(s, bob.token);
    const bobWRow = s.app.db.get<{ worker_id: string; owner_uid: string; kind: string }>(`SELECT worker_id, owner_uid, kind FROM workers WHERE worker_id = ?`, bobWorker.worker_id)!;
    assert.equal(
      s.app.engine.claim(bobWRow, now2),
      null,
      '池里有合适伙伴 Bob，只是当前写手受限，绝不能把等满 35 分钟的 Alice 误判转独行',
    );
    // 官方写手（因 Bob 仅入池 1 分钟，未满 officialDelaySec=600s 暂不能写 Bob）也绝不能把 Alice 误判转独行！
    const offRow = { worker_id: 'w_off_test', owner_uid: 'u_world', kind: 'official' };
    assert.equal(
      s.app.engine.claim(offRow, now2),
      null,
      '官方写手因延迟过滤掉刚入池的 Bob 时，绝不能把 Alice 误判转独行',
    );

    // 第三方写手正常将 Alice 与 Bob 结伴完稿
    await finishAll(s, [w.workerToken], async () =>
      (await ok(s, 'GET', '/api/room', alice.token)).outing === null
      && (await ok(s, 'GET', '/api/room', bob.token)).outing === null);

    // 3. 上一趟为结伴后，Alice 第 2 趟符合 8% 邀约资格（此处 rate=1 必中）
    const aSecond = await ok(s, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: [] });
    const aSecondRow = s.app.db.get<{ started_at: number; solo_invite_eligible: number; solo_invite_rolled: number }>(
      `SELECT started_at, solo_invite_eligible, solo_invite_rolled FROM outings WHERE outing_id = ?`, aSecond.outing_id,
    )!;
    assert.equal(aSecondRow.solo_invite_eligible, 1);
    assert.equal(aSecondRow.solo_invite_rolled, 1);

    // 3a. 跨语伙伴 Carol 在池中且已过 2 分钟跨语窗：即使 Alice 抽中邀约且等满 15 分钟，仍必须优先跨语结伴！
    await ok(s, 'POST', '/api/outings', carol.token, { mode: 'pair', item_ids: [], lang: 'en' });
    s.app.db.run(
      `UPDATE outings SET started_at = ?, pool_entered_at = ?, first_pool_entered_at = ? WHERE outing_id = ?`,
      Date.now() - 15 * MIN, Date.now() - 15 * MIN, Date.now() - 15 * MIN, aSecond.outing_id,
    );
    const jobCross = s.app.engine.claim(wRow, Date.now());
    assert.ok(jobCross);
    assert.equal(jobCross.context.encounter.kind, 'pair', '抽中邀约且满 10 分钟，只要池里有跨语合适伙伴仍须优先结伴');
    assert.equal(jobCross.context.encounter.bilingual_mode, true);
    s.app.engine.abandon(wRow, jobCross.job_id, Date.now());
    await finishAll(s, [w.workerToken], async () =>
      (await ok(s, 'GET', '/api/room', alice.token)).outing === null
      && (await ok(s, 'GET', '/api/room', carol.token)).outing === null);

    // 3b. 真正落单且抽中邀约：9 分钟不独行，满 10 分钟触发 invite_lottery！
    const aThird = await ok(s, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: [] });
    const t3 = s.app.db.get<{ started_at: number }>(`SELECT started_at FROM outings WHERE outing_id = ?`, aThird.outing_id)!.started_at;
    assert.equal(s.app.engine.claim(wRow, t3 + 9 * MIN), null, '9 分钟未满提前独行窗口');
    s.app.db.run(
      `UPDATE outings SET started_at = ?, pool_entered_at = ?, first_pool_entered_at = ? WHERE outing_id = ?`,
      Date.now() - 10 * MIN, Date.now() - 10 * MIN, Date.now() - 10 * MIN, aThird.outing_id,
    );
    const jobEarlySolo = s.app.engine.claim(wRow, Date.now());
    assert.ok(jobEarlySolo);
    assert.equal(jobEarlySolo.context.encounter.kind, 'solo');
    assert.equal(jobEarlySolo.context.encounter.solo_reason, 'invite_lottery');
    s.app.engine.abandon(wRow, jobEarlySolo.job_id, Date.now());
    await finishAll(s, [w.workerToken], async () => (await ok(s, 'GET', '/api/room', alice.token)).outing === null);

    // 4. 连独行保护（45 分钟）且被好友请客客串不破坏连独行保护：
    // Bob 请客拉 Alice 客串一趟（Alice 本人没有 outing 单），Alice 自己下一趟仍应受“上一趟独行 → 跳过邀约 + 等满 45 分钟”保护！
    await ok(s, 'POST', '/api/outings', bob.token, { mode: 'pair', item_ids: [], target_uid: alice.uid, target_mode: 'guest' });
    await finishAll(s, [w.workerToken], async () => (await ok(s, 'GET', '/api/room', bob.token)).outing === null);

    const aFourth = await ok(s, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: [] });
    const aFourthRow = s.app.db.get<{ started_at: number; solo_invite_eligible: number; solo_invite_rolled: number; prev_own_kind: string | null }>(
      `SELECT started_at, solo_invite_eligible, solo_invite_rolled, prev_own_kind FROM outings WHERE outing_id = ?`, aFourth.outing_id,
    )!;
    assert.equal(aFourthRow.solo_invite_eligible, 0, '上一趟本人独行（客串不算），应跳过随机邀约');
    assert.equal(aFourthRow.solo_invite_rolled, 0);
    assert.equal(aFourthRow.prev_own_kind, 'solo', '客串不覆盖 prev_own_kind=solo');

    // 把 Carol 拉黑并放进公海（Carol 刚入池 0 分钟）：拉黑对象不算合适伙伴，Alice 在 30/44 分钟仍受连独行保护，45 分钟触发 consecutive_solo_timeout！
    await ok(s, 'POST', `/api/friends/${carol.uid}/block`, alice.token);
    await ok(s, 'POST', '/api/outings', carol.token, { mode: 'pair', item_ids: [] });
    const now4 = Date.now();
    s.app.db.run(`UPDATE outings SET started_at = ?, pool_entered_at = ? WHERE outing_id = ?`, now4 - 30 * MIN, now4 - 30 * MIN, aFourth.outing_id);
    assert.equal(s.app.engine.claim(wRow, now4), null, '连独行保护下 30 分钟不应独行');
    s.app.db.run(`UPDATE outings SET started_at = ?, pool_entered_at = ? WHERE outing_id = ?`, now4 - 44 * MIN, now4 - 44 * MIN, aFourth.outing_id);
    assert.equal(s.app.engine.claim(wRow, now4), null, '连独行保护下 44 分钟不应独行');
    s.app.db.run(`UPDATE outings SET started_at = ?, pool_entered_at = ? WHERE outing_id = ?`, now4 - 45 * MIN, now4 - 45 * MIN, aFourth.outing_id);
    const job45 = s.app.engine.claim(wRow, now4);
    assert.ok(job45);
    assert.equal(job45.context.encounter.kind, 'solo');
    assert.equal(job45.context.encounter.solo_reason, 'consecutive_solo_timeout');
    assert.equal(job45.context.encounter.pet_a.pet_id, alice.petId);
  } finally {
    await s.close();
  }
});

test('好友保护、解绑不重抽、并发锁配与 shadow 暗跑模式', async () => {
  const MIN = 60_000;
  // Part A：好友局超 45 分钟不转独行 + 解绑保留抽签不变与去重指标
  const s = await start({
    allowSelfWork: false,
    workerIndependence: 'off',
    pairTimeoutSec: 1800,
    soloInviteWaitSec: 600,
    consecutiveSoloTimeoutSec: 2700,
    friendWaitSec: 6 * 3600,
    soloInviteRate: 1,
  });
  try {
    const alice = await player(s, '小卷友甲', { items: 0 });
    const bob = await player(s, '小卷友乙', { items: 0 });
    await befriend(s, alice, bob);
    addGrains(s.app.db, alice.uid, 1000, 'test_topup', null, Date.now());
    addGrains(s.app.db, bob.uid, 1000, 'test_topup', null, Date.now());

    // 先让两人完成一趟普通结伴，这样后续入池才具备 8% 邀约资格
    await ok(s, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: [] });
    await ok(s, 'POST', '/api/outings', bob.token, { mode: 'pair', item_ids: [] });
    const w = await workerToken(s, '写手甲');
    const wRow = s.app.db.get<{ worker_id: string; owner_uid: string; kind: string }>(`SELECT worker_id, owner_uid, kind FROM workers WHERE kind = 'mock' LIMIT 1`)!;
    await finishAll(s, [w.workerToken], async () =>
      (await ok(s, 'GET', '/api/room', alice.token)).outing === null
      && (await ok(s, 'GET', '/api/room', bob.token)).outing === null);

    // 1. Bob 在 29 分钟前进公海（命中抽签 rolled=1），等了 9 分钟后在 20 分钟前被 Alice 即时秒配锁定 → 锁定 20 分钟后解绑，Bob 累计公海等待仍为 9 分钟且不重抽
    const bobOut = await ok(s, 'POST', '/api/outings', bob.token, { mode: 'pair', item_ids: [] });
    const now = Date.now();
    s.app.db.run(
      `UPDATE outings SET started_at = ?, pool_entered_at = ?, first_pool_entered_at = ? WHERE outing_id = ?`,
      now - 29 * MIN, now - 29 * MIN, now - 29 * MIN, bobOut.outing_id,
    );
    const beforeLock = s.app.db.get<{ solo_invite_rolled: number; first_pool_entered_at: number }>(
      `SELECT solo_invite_rolled, first_pool_entered_at FROM outings WHERE outing_id = ?`, bobOut.outing_id,
    )!;
    assert.equal(beforeLock.solo_invite_rolled, 1);

    // 即时锁定（此时就算推进 60 分钟，invite_paired 也绝不转独行！）
    const lockRes = await ok(s, 'POST', '/api/outings', alice.token, {
      mode: 'pair', item_ids: [], target_uid: bob.uid, target_mode: 'invite', fallback_to_public: false,
    });
    assert.equal(lockRes.paired_immediately, true);

    // 把互锁时刻拨回 20 分钟前（即先在公海等了 9 分钟，再被好友锁定了 20 分钟）
    s.app.db.run(`UPDATE outings SET paired_at = ? WHERE outing_id IN (?, ?)`, now - 20 * MIN, bobOut.outing_id, lockRes.outing_id);
    const aliceOwnW = await mockWorker(s, alice.token);
    const aliceOwnRow = s.app.db.get<{ worker_id: string; owner_uid: string; kind: string }>(`SELECT worker_id, owner_uid, kind FROM workers WHERE worker_id = ?`, aliceOwnW.worker_id)!;
    assert.equal(s.app.engine.claim(aliceOwnRow, now + 60 * MIN), null, 'invite_paired 超过 60 分钟绝不转独行');

    await ok(s, 'POST', '/api/outings/recall', alice.token);
    const afterUnlink = s.app.db.get<{ solo_invite_rolled: number; first_pool_entered_at: number; pool_entered_at: number; free_recall: number }>(
      `SELECT solo_invite_rolled, first_pool_entered_at, pool_entered_at, free_recall FROM outings WHERE outing_id = ?`, bobOut.outing_id,
    )!;
    assert.equal(afterUnlink.solo_invite_rolled, 1, '解绑重入池不得重抽');
    assert.equal(afterUnlink.first_pool_entered_at, beforeLock.first_pool_entered_at, '首次入池时间不变');
    assert.equal(afterUnlink.free_recall, 1);
    const elapsedPoolMin = (Date.now() - afterUnlink.pool_entered_at) / MIN;
    assert.ok(elapsedPoolMin >= 8.5 && elapsedPoolMin <= 9.8, `扣除 20 分钟互锁耗时后累计公海等待应约为 9 分钟，实际 ${elapsedPoolMin.toFixed(2)}`);
    // 刚解绑时只累计 9 分钟，不到 10 分钟不转独行；再把 pool_entered_at 往前拨 2 分钟达到 11 分钟才触发 invite_lottery
    assert.equal(s.app.engine.claim(wRow, Date.now()), null);
    s.app.db.run(`UPDATE outings SET pool_entered_at = pool_entered_at - ? WHERE outing_id = ?`, 2 * MIN, bobOut.outing_id);
    const soloAfter = s.app.engine.claim(wRow, Date.now());
    assert.ok(soloAfter);
    assert.equal(soloAfter.context.encounter.kind, 'solo');
    assert.equal(soloAfter.context.encounter.solo_reason, 'invite_lottery');
    s.app.engine.abandon(wRow, soloAfter.job_id, Date.now());
    await finishAll(s, [w.workerToken], async () => (await ok(s, 'GET', '/api/room', bob.token)).outing === null);

    // 2. guest 超过 60 分钟绝不转独行（永远生成 pair 客串局）
    const guestOut = await ok(s, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: [], target_uid: bob.uid, target_mode: 'guest' });
    s.app.db.run(`UPDATE outings SET started_at = ? WHERE outing_id = ?`, Date.now() - 90 * MIN, guestOut.outing_id);
    const guestJob = s.app.engine.claim(wRow, Date.now());
    assert.ok(guestJob);
    assert.equal(guestJob.context.encounter.kind, 'pair');
    assert.equal(guestJob.context.encounter.outing_relation, 'friend_guest');
    s.app.engine.abandon(wRow, guestJob.job_id, Date.now());
    await finishAll(s, [w.workerToken], async () => (await ok(s, 'GET', '/api/room', alice.token)).outing === null);

    // 3. 验收指标去重：Bob 解绑重入池过一次，仍按 1 张出门单计数
    const m = s.app.engine.outingMetrics();
    assert.equal(m.random_pool.effective_outings, 3, 'Alice/Bob 首次结伴 2 单 + Bob 解绑重入池 1 单 = 3（不重复计数）');
    assert.equal(m.random_pool.early_solo, 1);
    assert.equal(m.friend_guest.done, 1);
  } finally {
    await s.close();
  }

  // Part B：shadow 暗跑模式：记录 shadow_early_solo_at 但不提前转独行
  const sShadow = await start({
    allowSelfWork: false,
    workerIndependence: 'off',
    pairTimeoutSec: 1800,
    soloInviteWaitSec: 600,
    soloInviteRate: 1,
    outingRulesMode: 'shadow',
  });
  try {
    const p1 = await player(sShadow, '暗跑甲', { items: 0 });
    const p2 = await player(sShadow, '暗跑乙', { items: 0 });
    await ok(sShadow, 'POST', '/api/outings', p1.token, { mode: 'pair', item_ids: [] });
    await ok(sShadow, 'POST', '/api/outings', p2.token, { mode: 'pair', item_ids: [] });
    const w = await workerToken(sShadow, '暗跑写手');
    const wRow = sShadow.app.db.get<{ worker_id: string; owner_uid: string; kind: string }>(`SELECT worker_id, owner_uid, kind FROM workers WHERE kind = 'mock' LIMIT 1`)!;
    await finishAll(sShadow, [w.workerToken], async () =>
      (await ok(sShadow, 'GET', '/api/room', p1.token)).outing === null
      && (await ok(sShadow, 'GET', '/api/room', p2.token)).outing === null);

    const out = await ok(sShadow, 'POST', '/api/outings', p1.token, { mode: 'pair', item_ids: [] });
    const row = sShadow.app.db.get<{ started_at: number; rule_version: number; solo_invite_rolled: number }>(
      `SELECT started_at, rule_version, solo_invite_rolled FROM outings WHERE outing_id = ?`, out.outing_id,
    )!;
    assert.equal(row.rule_version, 1, 'shadow 模式下出门单沿用旧门槛 rule_version=1');
    assert.equal(row.solo_invite_rolled, 1, 'shadow 模式下照常记录固定抽签结果');

    // 15 分钟时不转独行，但落库 shadow_early_solo_at
    assert.equal(sShadow.app.engine.claim(wRow, row.started_at + 15 * MIN), null);
    const afterShadow = sShadow.app.db.get<{ shadow_early_solo_at: number | null }>(`SELECT shadow_early_solo_at FROM outings WHERE outing_id = ?`, out.outing_id)!;
    assert.ok(afterShadow.shadow_early_solo_at !== null);
    assert.equal(sShadow.app.engine.outingMetrics().random_pool.shadow_early_solo, 1);

    // 到旧门槛 30 分钟后正常走 pair_timeout
    const job30 = sShadow.app.engine.claim(wRow, row.started_at + 30 * MIN);
    assert.ok(job30);
    assert.equal(job30.context.encounter.kind, 'solo');
    assert.equal(job30.context.encounter.solo_reason, 'pair_timeout');
  } finally {
    await sShadow.close();
  }
});

test('6 个跨场开头与三段续篇路径：独行起步 → 好友续上（保另一方线索、前情鉴权）→ 没约成独行收口、客串零侵入与去重', async () => {
  const s = await start({
    allowSelfWork: false,
    workerIndependence: 'off',
    pairTimeoutSec: 1,
    soloInviteWaitSec: 1,
    consecutiveSoloTimeoutSec: 1,
    soloInviteRate: 0,
    sequelTriggerRate: 1,
  });
  try {
    const alice = await player(s, '豆包', { items: 0 });
    const bob = await player(s, '麻薯', { items: 0 });
    const charlie = await player(s, '团团', { items: 0 });
    await befriend(s, alice, bob);
    for (const u of [alice, bob, charlie]) addGrains(s.app.db, u.uid, 1200, 'test_topup', null, Date.now());

    const w = await workerToken(s, '编剧写手');
    const wRow = s.app.db.get<{ worker_id: string; owner_uid: string; kind: string }>(`SELECT worker_id, owner_uid, kind FROM workers WHERE kind = 'mock' LIMIT 1`)!;

    // 1. 第 1 趟：Alice 空手 + 漂流池为空，独行起步（拿到 6 个开头之一，并生成 arc_step=1 续篇线索）
    const a1 = await ok(s, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: [] });
    s.app.db.run(`UPDATE outings SET started_at = started_at - 5000, pool_entered_at = pool_entered_at - 5000 WHERE outing_id = ?`, a1.outing_id);
    await finishAll(s, [w.workerToken], async () => (await ok(s, 'GET', '/api/room', alice.token)).outing === null);

    const aList1 = await ok(s, 'GET', '/api/encounters', alice.token);
    assert.equal(aList1.mine.length, 1);
    const enc1Id = aList1.mine[0].encounter_id as string;
    assert.equal(aList1.mine[0].kind, 'solo');
    assert.ok(aList1.mine[0].npc_name, '手账摘要应含具体街坊名');
    assert.ok(aList1.mine[0].story_seed_title, '应选中首批 6 个跨场开头之一');

    const hook1 = s.app.db.get<{ hook_id: string; seed_id: string; arc_step: number; remaining_trips: number; status: string }>(
      `SELECT hook_id, seed_id, arc_step, remaining_trips, status FROM pet_sequel_hooks WHERE pet_id = ? AND status = 'active'`, alice.petId,
    )!;
    assert.ok(hook1);
    assert.equal(hook1.arc_step, 1);
    assert.equal(hook1.remaining_trips, 3);

    // 主动召回不消耗续篇次数
    await ok(s, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: [] });
    await ok(s, 'POST', '/api/outings/recall', alice.token);
    const hook1AfterRecall = s.app.db.get<{ remaining_trips: number }>(`SELECT remaining_trips FROM pet_sequel_hooks WHERE hook_id = ?`, hook1.hook_id)!;
    assert.equal(hook1AfterRecall.remaining_trips, 3);

    // 同时给好友 Bob 也造一条不同的活跃续篇线索（模拟 Bob 也有自己的短篇线索）
    const bSolo = await ok(s, 'POST', '/api/outings', bob.token, { mode: 'pair', item_ids: [] });
    s.app.db.run(`UPDATE outings SET started_at = started_at - 5000, pool_entered_at = pool_entered_at - 5000 WHERE outing_id = ?`, bSolo.outing_id);
    await finishAll(s, [w.workerToken], async () => (await ok(s, 'GET', '/api/room', bob.token)).outing === null);
    const bobHookBefore = s.app.db.get<{ hook_id: string; remaining_trips: number; created_at: number }>(
      `SELECT hook_id, remaining_trips, created_at FROM pet_sequel_hooks WHERE pet_id = ? AND status = 'active'`, bob.petId,
    )!;
    assert.ok(bobHookBefore);
    // 确保 Alice 的线索更早创建，第 2 趟结伴时会选中演绎 Alice 的线索，而保留 Bob 的线索不动！
    s.app.db.run(`UPDATE pet_sequel_hooks SET created_at = ? WHERE hook_id = ?`, bobHookBefore.created_at - 10_000, hook1.hook_id);

    // 1.5 被请客客串绝不读写或消耗被请客方（Bob）的活跃线索（让 Charlie 请客拉 Bob 跑完一整局）
    await befriend(s, charlie, bob);
    await ok(s, 'POST', '/api/outings', charlie.token, { mode: 'pair', item_ids: [], target_uid: bob.uid, target_mode: 'guest' });
    await finishAll(s, [w.workerToken], async () => (await ok(s, 'GET', '/api/room', charlie.token)).outing === null);
    const bobHookAfterGuest = s.app.db.get<{ status: string; remaining_trips: number }>(
      `SELECT status, remaining_trips FROM pet_sequel_hooks WHERE hook_id = ?`, bobHookBefore.hook_id,
    )!;
    assert.equal(bobHookAfterGuest.status, 'active', '被请客客串绝不能消耗被请客方的续篇线索');
    assert.equal(bobHookAfterGuest.remaining_trips, 3);
    // 清理 Charlie 的自动新线索，避免影响后面公海匹配测试
    s.app.db.run(`UPDATE pet_sequel_hooks SET status = 'expired' WHERE pet_id = ?`, charlie.petId);

    // 2. 第 2 趟：Alice 约好友 Bob 续上（附带私密约伴纸条 SECRET_NOTE_99）
    const inv = await ok(s, 'POST', '/api/outings', alice.token, {
      mode: 'pair', item_ids: [], target_uid: bob.uid, target_mode: 'invite', invite_note: 'SECRET_NOTE_99 桥洞暗号',
    });
    await ok(s, 'POST', '/api/outings', bob.token, { mode: 'pair', item_ids: [], invite_id: inv.invite_id });

    // 检查双候选大纲共用同一份 story_seed / sequel_hook 快照
    const seenSeedIds = new Set<string>();
    const seenHookIds = new Set<string>();
    await finishAll(
      s,
      [w.workerToken],
      async () => (await ok(s, 'GET', '/api/room', alice.token)).outing === null && (await ok(s, 'GET', '/api/room', bob.token)).outing === null,
      (job) => {
        if (job.stage === 'outline') {
          if (job.context.encounter.story_seed?.seed_id) seenSeedIds.add(job.context.encounter.story_seed.seed_id);
          if (job.context.encounter.sequel_hook?.hook_id) seenHookIds.add(job.context.encounter.sequel_hook.hook_id);
        }
        return mockOutput(job);
      },
    );
    assert.deepEqual([...seenSeedIds], [hook1.seed_id]);
    assert.deepEqual([...seenHookIds], [hook1.hook_id]);

    // Bob 未被选中的线索应原样保留（status='active', remaining_trips=3）
    const bobHookAfter = s.app.db.get<{ status: string; remaining_trips: number }>(
      `SELECT status, remaining_trips FROM pet_sequel_hooks WHERE hook_id = ?`, bobHookBefore.hook_id,
    )!;
    assert.equal(bobHookAfter.status, 'active');
    assert.equal(bobHookAfter.remaining_trips, 3, '双人均有线索时只演一条，另一条保留剩余次数');

    // Alice 的第 1 段线索被消费，生成第 2 段收口线索（arc_step=2），且私密纸条绝不渗入续篇线索！
    const hook1Consumed = s.app.db.get<{ status: string }>(`SELECT status FROM pet_sequel_hooks WHERE hook_id = ?`, hook1.hook_id)!;
    assert.equal(hook1Consumed.status, 'consumed');
    const hook2 = s.app.db.get<{ hook_id: string; seed_id: string; arc_step: number; source_summary: string; key_detail: string; friend_cue: string | null }>(
      `SELECT hook_id, seed_id, arc_step, source_summary, key_detail, friend_cue FROM pet_sequel_hooks WHERE pet_id = ? AND status = 'active'`, alice.petId,
    )!;
    assert.ok(hook2);
    assert.equal(hook2.seed_id, hook1.seed_id);
    assert.equal(hook2.arc_step, 2);
    assert.ok(!hook2.source_summary.includes('SECRET_NOTE_99'), '私密约伴纸条不得渗入前情摘要');
    assert.ok(!hook2.key_detail.includes('SECRET_NOTE_99'));
    assert.ok(hook2.friend_cue, '双人续篇留有好友暗号供「约它续上」使用');

    // 检查前情鉴权与具体旅途标签：
    const aList2 = await ok(s, 'GET', '/api/encounters', alice.token);
    const enc2Id = aList2.mine[0].encounter_id as string;
    assert.equal(aList2.mine[0].partner_name, '麻薯');
    assert.equal(aList2.mine[0].is_reunion, false, '两人首次见面标为初见');
    assert.equal(aList2.mine[0].has_previous_episode, true);

    const detailA2 = await ok(s, 'GET', `/api/encounters/${enc2Id}`, alice.token);
    assert.equal(detailA2.previous_episode.encounter_id, enc1Id, 'Alice 是第 1 趟当事人，能点开「上回那件事」');
    assert.equal(detailA2.sequel_from, undefined, '响应不得直接暴露原始 sequel_from');
    assert.ok(detailA2.sequel_offer?.active);
    assert.ok(detailA2.sequel_offer?.friend_cue);

    const detailB2 = await ok(s, 'GET', `/api/encounters/${enc2Id}`, bob.token);
    assert.equal(detailB2.previous_episode, null, 'Bob 不是第 1 趟独行当事人，绝不能暴露 Alice 的私人前情链接');
    assert.equal(detailB2.sequel_from, undefined, '不得通过原始 sequel_from 向 Bob 泄露 Alice 的私人前情');

    const previewW2 = await ok(s, 'GET', `/api/encounters/${enc2Id}`, w.userToken);
    assert.equal(previewW2.previous_episode, null, '写手抢先看不暴露前情链接');
    assert.equal(previewW2.sequel_from, undefined, '不得通过原始 sequel_from 向写手泄露前情');
    assert.equal(previewW2.sequel_offer, null);

    // 检验：好友暗号绝不向第三只宠物 Charlie 泄密！
    // 让 Alice 和 Charlie 在公海匹配并校验 claim 拿到的 context 中 friend_cue 为 null（然后失败退粮不影响后续第 3 趟）
    const aLeakCheck = await ok(s, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: [] });
    const cLeakCheck = await ok(s, 'POST', '/api/outings', charlie.token, { mode: 'pair', item_ids: [] });
    const leakJob = s.app.engine.claim(wRow, Date.now());
    assert.ok(leakJob);
    assert.equal(leakJob.context.encounter.sequel_hook?.hook_id, hook2.hook_id);
    assert.equal(leakJob.context.encounter.sequel_hook?.friend_cue, null, '好友专属暗号绝不能向第三只宠物泄密');
    // 模拟该局写作失败（双候选共 2 个 outline 任务，需持续放弃直至达到 maxJobAttempts=6 触发 failEncounter）：失败不消耗 hook2！
    s.app.engine.abandon(wRow, leakJob.job_id, Date.now());
    for (let i = 0; i < 16; i++) {
      const stillOut = (await ok(s, 'GET', '/api/room', alice.token)).outing;
      if (!stillOut) break;
      const j = s.app.engine.claim(wRow, Date.now());
      if (!j) break;
      s.app.engine.abandon(wRow, j.job_id, Date.now());
    }
    assert.equal((await ok(s, 'GET', '/api/room', alice.token)).outing, null, '写作失败后双方应退粮回家');
    const hook2AfterFail = s.app.db.get<{ status: string; remaining_trips: number }>(`SELECT status, remaining_trips FROM pet_sequel_hooks WHERE hook_id = ?`, hook2.hook_id)!;
    assert.equal(hook2AfterFail.status, 'active', '写作失败不消耗续篇线索');
    assert.equal(hook2AfterFail.remaining_trips, 3);
    assert.ok(aLeakCheck && cLeakCheck);

    // 3. 第 3 趟：Alice 约好友 Bob 续上但 Bob 婉拒 → 滑入随缘 → 独行撞见对应街坊体面收口！
    const inv3 = await ok(s, 'POST', '/api/outings', alice.token, {
      mode: 'pair', item_ids: [], target_uid: bob.uid, target_mode: 'invite', fallback_to_public: true,
    });
    await ok(s, 'POST', `/api/outing-invites/${inv3.invite_id}/decline`, bob.token);
    s.app.db.run(`UPDATE outings SET pool_entered_at = pool_entered_at - 5000 WHERE outing_id = ?`, inv3.outing_id);
    await finishAll(s, [w.workerToken], async () => (await ok(s, 'GET', '/api/room', alice.token)).outing === null);

    const aList3 = await ok(s, 'GET', '/api/encounters', alice.token);
    const enc3Id = aList3.mine[0].encounter_id as string;
    assert.equal(aList3.mine[0].kind, 'solo');
    const detailA3 = await ok(s, 'GET', `/api/encounters/${enc3Id}`, alice.token);
    assert.equal(detailA3.previous_episode.encounter_id, enc2Id, '第 3 趟独行收口可追溯回第 2 趟好友续篇');
    // 第 3 段（arc_step=2）完结收口，不再生成同主题新线索
    assert.equal(
      s.app.db.get(`SELECT 1 FROM pet_sequel_hooks WHERE pet_id = ? AND status = 'active'`, alice.petId),
      undefined,
      '三段路径收口后本条短篇完结',
    );

    // 读完第 2 趟续篇后 Alice 再次出门了，校验续篇次日再出门指标 > 0
    const metrics = s.app.engine.outingMetrics();
    assert.ok(metrics.sequel.reads >= 1);
    assert.ok(metrics.sequel.next_day_returned >= 1);
    assert.ok(metrics.sequel.next_day_return_rate > 0);
  } finally {
    await s.close();
  }
});

test('单宠维度去重：连续 3 趟新开头不重复、连续 2 次无续篇独行不撞同一位街坊', async () => {
  const s = await start({
    allowSelfWork: false,
    workerIndependence: 'off',
    pairTimeoutSec: 1,
    soloInviteWaitSec: 1,
    consecutiveSoloTimeoutSec: 1,
    soloInviteRate: 0,
  });
  try {
    const alice = await player(s, '去重小猫', { items: 0 });
    addGrains(s.app.db, alice.uid, 1200, 'test_topup', null, Date.now());
    const w = await workerToken(s, '去重写手');

    const seeds: string[] = [];
    const npcs: string[] = [];
    for (let i = 0; i < 4; i++) {
      // 清掉自动生成的续篇线索，专注验证“新开头 3 趟去重 + 独行街坊 2 次去重”
      s.app.db.run(`UPDATE pet_sequel_hooks SET status = 'expired' WHERE pet_id = ? AND status = 'active'`, alice.petId);
      const out = await ok(s, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: [] });
      s.app.db.run(`UPDATE outings SET started_at = started_at - 5000, pool_entered_at = pool_entered_at - 5000 WHERE outing_id = ?`, out.outing_id);
      await finishAll(s, [w.workerToken], async () => (await ok(s, 'GET', '/api/room', alice.token)).outing === null);
      const enc = s.app.db.get<{ story_seed_id: string; npc_id: string }>(
        `SELECT story_seed_id, npc_id FROM encounters WHERE pet_a_id = ? ORDER BY finished_at DESC LIMIT 1`, alice.petId,
      )!;
      seeds.push(enc.story_seed_id);
      npcs.push(enc.npc_id);
    }

    assert.equal(new Set(seeds.slice(0, 3)).size, 3, `最近 3 趟开头不应重复：${JSON.stringify(seeds)}`);
    assert.equal(new Set(seeds.slice(1, 4)).size, 3, `滑动 3 趟窗口开头不应重复：${JSON.stringify(seeds)}`);
    for (let i = 2; i < npcs.length; i++) {
      assert.notEqual(npcs[i], npcs[i - 1], `连续独行不应撞同一街坊：${JSON.stringify(npcs)}`);
      assert.notEqual(npcs[i], npcs[i - 2], `最近 2 次独行不应撞同一街坊：${JSON.stringify(npcs)}`);
    }
  } finally {
    await s.close();
  }
});

test('修复验证：续篇 null 不建线索、3 趟窗口递减过期、双语 pet_b 母语线索、legacy/shadow 默认超时、跨语顺位与超长软截断', async () => {
  // 1. config 默认值：legacy/shadow 默认 12h（43200s），shadow 提前邀约保持 600s；v2 默认 1800/600/2700
  const prevEnv = {
    PAIR_TIMEOUT_SEC: process.env.PAIR_TIMEOUT_SEC,
    SOLO_INVITE_WAIT_SEC: process.env.SOLO_INVITE_WAIT_SEC,
    CONSECUTIVE_SOLO_TIMEOUT_SEC: process.env.CONSECUTIVE_SOLO_TIMEOUT_SEC,
    OUTING_RULES_MODE: process.env.OUTING_RULES_MODE,
  };
  delete process.env.PAIR_TIMEOUT_SEC;
  delete process.env.SOLO_INVITE_WAIT_SEC;
  delete process.env.CONSECUTIVE_SOLO_TIMEOUT_SEC;
  delete process.env.OUTING_RULES_MODE;
  try {
    const cfgV2 = loadConfig({ outingRulesMode: 'v2' });
    assert.equal(cfgV2.pairTimeoutSec, 1800);
    assert.equal(cfgV2.soloInviteWaitSec, 600);
    assert.equal(cfgV2.consecutiveSoloTimeoutSec, 2700);
    assert.equal(cfgV2.sequelTriggerRate, 0.5);

    const cfgLegacy = loadConfig({ outingRulesMode: 'legacy' });
    assert.equal(cfgLegacy.pairTimeoutSec, 12 * 3600);

    const cfgShadow = loadConfig({ outingRulesMode: 'shadow' });
    assert.equal(cfgShadow.pairTimeoutSec, 12 * 3600);
    assert.equal(cfgShadow.soloInviteWaitSec, 600);
  } finally {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }

  // 2. sequel_clue=null 不建线索；sequelTriggerRate=0 时 remaining_trips 3->2->1->expired；recentPetSeeds 按不重复开头去重
  const s1 = await start({
    allowSelfWork: false,
    workerIndependence: 'off',
    pairTimeoutSec: 1,
    soloInviteWaitSec: 1,
    consecutiveSoloTimeoutSec: 1,
    soloInviteRate: 0,
    sequelTriggerRate: 0,
  });
  try {
    const alice = await player(s1, '窗口猫', { items: 0 });
    addGrains(s1.app.db, alice.uid, 1500, 'test_topup', null, Date.now());
    const w = await workerToken(s1, '窗口写手');

    // 2a. LLM 返回 sequel_clue: null → 不生成续篇线索
    const oNull = await ok(s1, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: [] });
    s1.app.db.run(`UPDATE outings SET started_at = started_at - 5000, pool_entered_at = pool_entered_at - 5000 WHERE outing_id = ?`, oNull.outing_id);
    await finishAll(
      s1,
      [w.workerToken],
      async () => (await ok(s1, 'GET', '/api/room', alice.token)).outing === null,
      (job) => {
        const out = mockOutput(job) as Record<string, unknown>;
        if (job.stage === 'memory') return { ...out, sequel_clue: null };
        return out;
      },
    );
    assert.equal(
      s1.app.db.get(`SELECT 1 FROM pet_sequel_hooks WHERE pet_id = ?`, alice.petId),
      undefined,
      'memory.sequel_clue 为 null 时不得强行用默认文案建线索',
    );

    // 2b. 生成 1 条活跃线索（remaining_trips=3），后续在 sequelTriggerRate=0 下连续 3 趟递减 3->2->1->expired
    const oSeed = await ok(s1, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: [] });
    s1.app.db.run(`UPDATE outings SET started_at = started_at - 5000, pool_entered_at = pool_entered_at - 5000 WHERE outing_id = ?`, oSeed.outing_id);
    await finishAll(s1, [w.workerToken], async () => (await ok(s1, 'GET', '/api/room', alice.token)).outing === null);
    const hook = s1.app.db.get<{ hook_id: string; remaining_trips: number; status: string }>(
      `SELECT hook_id, remaining_trips, status FROM pet_sequel_hooks WHERE pet_id = ? AND status = 'active'`, alice.petId,
    )!;
    assert.ok(hook);
    assert.equal(hook.remaining_trips, 3);

    for (const expectedLeft of [2, 1]) {
      const oSkip = await ok(s1, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: [] });
      s1.app.db.run(`UPDATE outings SET started_at = started_at - 5000, pool_entered_at = pool_entered_at - 5000 WHERE outing_id = ?`, oSkip.outing_id);
      await finishAll(s1, [w.workerToken], async () => (await ok(s1, 'GET', '/api/room', alice.token)).outing === null);
      const row = s1.app.db.get<{ remaining_trips: number; status: string }>(
        `SELECT remaining_trips, status FROM pet_sequel_hooks WHERE hook_id = ?`, hook.hook_id,
      )!;
      assert.equal(row.status, 'active');
      assert.equal(row.remaining_trips, expectedLeft);
    }

    // 第 3 趟仍未触发 → 原线索过期，并允许本趟写入新线索
    const oExpire = await ok(s1, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: [] });
    s1.app.db.run(`UPDATE outings SET started_at = started_at - 5000, pool_entered_at = pool_entered_at - 5000 WHERE outing_id = ?`, oExpire.outing_id);
    await finishAll(s1, [w.workerToken], async () => (await ok(s1, 'GET', '/api/room', alice.token)).outing === null);
    const expired = s1.app.db.get<{ remaining_trips: number; status: string }>(
      `SELECT remaining_trips, status FROM pet_sequel_hooks WHERE hook_id = ?`, hook.hook_id,
    )!;
    assert.equal(expired.status, 'expired');
    assert.equal(expired.remaining_trips, 0);
    const replacement = s1.app.db.get<{ hook_id: string }>(
      `SELECT hook_id FROM pet_sequel_hooks WHERE pet_id = ? AND status = 'active'`, alice.petId,
    );
    assert.ok(replacement && replacement.hook_id !== hook.hook_id, '旧线索过期后本趟可建立新线索');

    // recentPetSeeds 返回 3 个互不重复的种子 ID
    const recent3 = recentPetSeeds(s1.app.db, alice.petId, 3);
    assert.equal(recent3.length, 3);
    assert.equal(new Set(recent3).size, 3);
  } finally {
    await s1.close();
  }

  // 3. 双语结伴（zh + en）pet_b 拿母语线索（含省略 sequel_clue_b 兜底）、超长 live_hook/friend_cue 软截断、好友再约原伙伴必触发
  const s2 = await start({
    allowSelfWork: false,
    workerIndependence: 'off',
    pairTimeoutSec: 1800,
    crossLangWaitSec: 120,
    soloInviteRate: 0,
    sequelTriggerRate: 0.0001, // 极低随机率，检验好友再约原伙伴仍必触发
  });
  try {
    const zhP = await player(s2, '饺子', { items: 0 });
    const enP = await player(s2, 'Waffle', { items: 0 });
    const zhP2 = await player(s2, '汤圆', { items: 0 });
    await befriend(s2, zhP, enP);
    for (const u of [zhP, enP, zhP2]) addGrains(s2.app.db, u.uid, 1000, 'test_topup', null, Date.now());
    const w = await workerToken(s2, '双语写手');

    // 3a. 双语局：Worker 不提供 sequel_clue_b，且故意传超长 live_hook(200字) 和超长 friend_cue(85字) → 不打回、温和截断、pet_b 自动落英文种子文案
    const inv1 = await ok(s2, 'POST', '/api/outings', zhP.token, {
      mode: 'pair', item_ids: [], target_uid: enP.uid, target_mode: 'invite',
    });
    await ok(s2, 'POST', '/api/outings', enP.token, {
      mode: 'pair', item_ids: [], invite_id: inv1.invite_id, lang: 'en',
    });
    const longHook = '雨棚底下多出了一串脚印'.repeat(20); // 200 chars > 140
    const longCue = '下回一定记得再去老街拐角验收那桩神秘怪事的下半集暗号呀'.repeat(4); // 104 chars > 60
    await finishAll(
      s2,
      [w.workerToken],
      async () => (await ok(s2, 'GET', '/api/room', zhP.token)).outing === null && (await ok(s2, 'GET', '/api/room', enP.token)).outing === null,
      (job) => {
        const out = mockOutput(job) as Record<string, unknown>;
        if (job.stage === 'outline') return { ...out, live_hook: longHook };
        if (job.stage === 'memory') {
          return {
            ...out,
            sequel_clue: { key_detail: '中文关键细节'.repeat(40), next_hint: '中文下回线索'.repeat(40), friend_cue: longCue },
            sequel_clue_b: undefined,
          };
        }
        return out;
      },
    );

    const zhHook = s2.app.db.get<{ key_detail: string; next_hint: string; friend_cue: string; partner_pet_id: string }>(
      `SELECT key_detail, next_hint, friend_cue, partner_pet_id FROM pet_sequel_hooks WHERE pet_id = ? AND status = 'active'`, zhP.petId,
    )!;
    const enHook = s2.app.db.get<{ key_detail: string; next_hint: string; friend_cue: string; partner_pet_id: string }>(
      `SELECT key_detail, next_hint, friend_cue, partner_pet_id FROM pet_sequel_hooks WHERE pet_id = ? AND status = 'active'`, enP.petId,
    )!;
    assert.ok(zhHook && enHook);
    assert.equal([...zhHook.friend_cue].length, 60, '超长 friend_cue 应软截断至 60 字符而非打回');
    assert.equal([...zhHook.key_detail].length, 180, '超长 key_detail 应软截断至 180 字符');
    assert.ok(!/[\u4e00-\u9fff]/.test(enHook.key_detail), `双语局英文 pet_b 线索不应混入中文：${enHook.key_detail}`);
    assert.ok(!/[\u4e00-\u9fff]/.test(enHook.next_hint), `双语局英文 pet_b next_hint 不应混入中文：${enHook.next_hint}`);
    assert.ok(!/[\u4e00-\u9fff]/.test(enHook.friend_cue), `双语局英文 pet_b friend_cue 不应混入中文：${enHook.friend_cue}`);

    // 校验 live_hook 也被温和截断至 140 字符
    const zhEncs = await ok(s2, 'GET', '/api/encounters', zhP.token);
    const zhDetail = await ok(s2, 'GET', `/api/encounters/${zhEncs.mine[0].encounter_id}`, zhP.token);
    assert.equal([...zhDetail.live_hook].length, 140, '超长 live_hook 应软截断至 140 字符');

    // 3b. 好友明确再约原伙伴（「约它续上」）：即使 sequelTriggerRate=0.0001 也必触发续篇，且这次带入 sequel_clue_b
    const inv2 = await ok(s2, 'POST', '/api/outings', zhP.token, {
      mode: 'pair', item_ids: [], target_uid: enP.uid, target_mode: 'invite', invite_note: zhHook.friend_cue,
    });
    await ok(s2, 'POST', '/api/outings', enP.token, {
      mode: 'pair', item_ids: [], invite_id: inv2.invite_id, lang: 'en',
    });
    let sawSequelHook = false;
    await finishAll(
      s2,
      [w.workerToken],
      async () => (await ok(s2, 'GET', '/api/room', zhP.token)).outing === null && (await ok(s2, 'GET', '/api/room', enP.token)).outing === null,
      (job) => {
        if (job.stage === 'outline' && job.context.encounter.sequel_hook) sawSequelHook = true;
        return mockOutput(job);
      },
    );
    assert.equal(sawSequelHook, true, '好友明确再约原伙伴应必触发续篇');

    // 3c. 同语伙伴被当前写手受限时，允许按到达顺序落入已过跨语窗的跨语伙伴（不倒置 pet_a / pet_b 顺位）
    const MIN = 60_000;
    const now = Date.now();
    const oA = await ok(s2, 'POST', '/api/outings', zhP.token, { mode: 'pair', item_ids: [] });
    const oC = await ok(s2, 'POST', '/api/outings', enP.token, { mode: 'pair', item_ids: [], lang: 'en' });
    const oB = await ok(s2, 'POST', '/api/outings', zhP2.token, { mode: 'pair', item_ids: [] });
    s2.app.db.run(`UPDATE outings SET started_at = ?, pool_entered_at = ? WHERE outing_id = ?`, now - 15 * MIN, now - 15 * MIN, oA.outing_id);
    s2.app.db.run(`UPDATE outings SET started_at = ?, pool_entered_at = ? WHERE outing_id = ?`, now - 10 * MIN, now - 10 * MIN, oC.outing_id);
    s2.app.db.run(`UPDATE outings SET started_at = ?, pool_entered_at = ? WHERE outing_id = ?`, now - 1 * MIN, now - 1 * MIN, oB.outing_id);

    const bWorker = await mockWorker(s2, zhP2.token);
    const bWRow = s2.app.db.get<{ worker_id: string; owner_uid: string; kind: string }>(`SELECT worker_id, owner_uid, kind FROM workers WHERE worker_id = ?`, bWorker.worker_id)!;
    const crossJob = s2.app.engine.claim(bWRow, now);
    assert.ok(crossJob, '同语伙伴受限时应促成已过跨语窗的跨语结伴');
    assert.equal(crossJob.context.encounter.kind, 'pair');
    assert.equal(crossJob.context.encounter.pet_a.pet_id, zhP.petId, '应保持先入池的 zhP 为 pet_a');
    assert.equal(crossJob.context.encounter.pet_b?.pet_id, enP.petId);
  } finally {
    await s2.close();
  }
});

test('结伴共生线索三段推进：双方同源线索同步消费推进，第 3 场不倒流且即使模型误给 sequel_clue 仍彻底收口', async () => {
  const s = await start({
    allowSelfWork: false,
    workerIndependence: 'off',
    outlineCandidates: 1,
    sequelTriggerRate: 1,
  });
  try {
    const alice = await player(s, '年糕', { items: 0 });
    const bob = await player(s, '芋圆', { items: 0 });
    await befriend(s, alice, bob);
    for (const u of [alice, bob]) addGrains(s.app.db, u.uid, 1200, 'test_topup', null, Date.now());
    const w = await workerToken(s, '续篇写手');

    // 第 1 场：Alice 与 Bob 随缘结伴，双方各拿一条同源 arc_step=1 线索
    await ok(s, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: [] });
    await ok(s, 'POST', '/api/outings', bob.token, { mode: 'pair', item_ids: [] });
    await finishAll(s, [w.workerToken], async () =>
      (await ok(s, 'GET', '/api/room', alice.token)).outing === null
      && (await ok(s, 'GET', '/api/room', bob.token)).outing === null);

    const enc1Id = (await ok(s, 'GET', '/api/encounters', alice.token)).mine[0].encounter_id as string;
    const aHook1 = s.app.db.get<{ hook_id: string; arc_step: number; source_encounter_id: string }>(
      `SELECT hook_id, arc_step, source_encounter_id FROM pet_sequel_hooks WHERE pet_id = ? AND status = 'active'`, alice.petId,
    )!;
    const bHook1 = s.app.db.get<{ hook_id: string; arc_step: number; source_encounter_id: string }>(
      `SELECT hook_id, arc_step, source_encounter_id FROM pet_sequel_hooks WHERE pet_id = ? AND status = 'active'`, bob.petId,
    )!;
    assert.equal(aHook1.source_encounter_id, enc1Id);
    assert.equal(bHook1.source_encounter_id, enc1Id);
    assert.equal(aHook1.arc_step, 1);
    assert.equal(bHook1.arc_step, 1);

    // 第 2 场：Alice 再约 Bob 续上 → 双方第 1 场的旧线索都应消费，双方同步拿到指向 enc2 的 arc_step=2 新线索
    const inv2 = await ok(s, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: [], target_uid: bob.uid, target_mode: 'invite' });
    await ok(s, 'POST', '/api/outings', bob.token, { mode: 'pair', item_ids: [], invite_id: inv2.invite_id });
    await finishAll(s, [w.workerToken], async () =>
      (await ok(s, 'GET', '/api/room', alice.token)).outing === null
      && (await ok(s, 'GET', '/api/room', bob.token)).outing === null);

    const enc2Id = (await ok(s, 'GET', '/api/encounters', alice.token)).mine[0].encounter_id as string;
    assert.equal(
      s.app.db.get<{ status: string }>(`SELECT status FROM pet_sequel_hooks WHERE hook_id = ?`, aHook1.hook_id)!.status,
      'consumed',
    );
    assert.equal(
      s.app.db.get<{ status: string }>(`SELECT status FROM pet_sequel_hooks WHERE hook_id = ?`, bHook1.hook_id)!.status,
      'consumed',
      '双方同源成对线索必须同步消费，防止 Bob 残留旧线索',
    );

    const aHook2 = s.app.db.get<{ hook_id: string; arc_step: number; source_encounter_id: string }>(
      `SELECT hook_id, arc_step, source_encounter_id FROM pet_sequel_hooks WHERE pet_id = ? AND status = 'active'`, alice.petId,
    )!;
    const bHook2 = s.app.db.get<{ hook_id: string; arc_step: number; source_encounter_id: string }>(
      `SELECT hook_id, arc_step, source_encounter_id FROM pet_sequel_hooks WHERE pet_id = ? AND status = 'active'`, bob.petId,
    )!;
    assert.equal(aHook2.source_encounter_id, enc2Id);
    assert.equal(bHook2.source_encounter_id, enc2Id);
    assert.equal(aHook2.arc_step, 2);
    assert.equal(bHook2.arc_step, 2);
    assert.ok((await ok(s, 'GET', `/api/encounters/${enc2Id}`, bob.token)).sequel_offer?.active);

    // 第 3 场：换成 Bob 主动约 Alice 收口，且故意让 memory 阶段违规吐出非空 sequel_clue
    const inv3 = await ok(s, 'POST', '/api/outings', bob.token, { mode: 'pair', item_ids: [], target_uid: alice.uid, target_mode: 'invite' });
    await ok(s, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: [], invite_id: inv3.invite_id });
    let thirdSourceEncId: string | null = null;
    await finishAll(
      s,
      [w.workerToken],
      async () =>
        (await ok(s, 'GET', '/api/room', alice.token)).outing === null
        && (await ok(s, 'GET', '/api/room', bob.token)).outing === null,
      (job) => {
        if (job.stage === 'outline') thirdSourceEncId = job.context.encounter.sequel_hook?.source_encounter_id ?? null;
        const out = mockOutput(job) as Record<string, unknown>;
        if (job.stage === 'memory') {
          return { ...out, sequel_clue: { key_detail: '模型硬塞的多余第四集线索', next_hint: '不应入库', friend_cue: '不应再续' } };
        }
        return out;
      },
    );

    assert.equal(thirdSourceEncId, enc2Id, '第 3 场必须接续第 2 场，不得倒流回第 1 场');
    assert.equal(
      s.app.db.get(`SELECT 1 FROM pet_sequel_hooks WHERE pet_id IN (?, ?) AND status = 'active'`, alice.petId, bob.petId),
      undefined,
      '第 3 场收口后双方均不得残留活跃线索',
    );
  } finally {
    await s.close();
  }
});
