// 端到端测试：真实启动服务器（临时数据目录），用 mock Worker 跑完整的奇遇流水线。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { JobPayload } from '@pets/shared';
import { Db } from '../src/db.ts';
import { mockOutput } from '../../worker/src/mock.ts';
import { call, mockWorker, ok, player, runWorkers, start, until, workerToken } from './helpers.ts';

test('结伴奇遇：完整流水线、交换、八卦变异、记忆、奖励、权限', async () => {
  const s = await start({ allowSelfWork: false });
  try {
    const alice = await player(s, '煤球', { secret: '我家主人每天半夜偷吃冰箱里的布丁' });
    const bob = await player(s, '豆包', { secret: '隔壁主人熬夜炼丹导致严重脱发' });
    await ok(s, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: alice.items.slice(0, 2), secret_id: alice.secretId, tip: '别再被骗了' });
    await ok(s, 'POST', '/api/outings', bob.token, { mode: 'pair', item_ids: bob.items.slice(0, 2), secret_id: bob.secretId });

    // 主人自己的 Worker 不能给自家宠物干活：池里只有 alice 和 bob，任何配对都包含 alice 的宠物
    const aliceWorker = await mockWorker(s, alice.token);
    assert.equal((await ok(s, 'POST', '/api/jobs/claim', aliceWorker.token, { wait_sec: 0 })).job, null);

    // 宠物在外时不能再出门，干粮已扣
    assert.equal((await call(s, 'POST', '/api/outings', alice.token, { mode: 'solo', item_ids: [] })).status, 409);
    assert.equal(s.app.db.get<{ g: number }>(`SELECT food_grains AS g FROM users WHERE uid = ?`, alice.uid)!.g, 200);

    const writers = await Promise.all(Array.from({ length: 16 }, (_, i) => workerToken(s, `写手${i + 1}`)));
    const crew = runWorkers(s, writers.map((w) => w.workerToken));
    await until(async () => (await ok(s, 'GET', '/api/room', alice.token)).outing === null
      && (await ok(s, 'GET', '/api/room', bob.token)).outing === null);
    await crew.stop();

    const db = s.app.db;
    const enc = db.get<{ encounter_id: string; status: string; result_json: string; owner_a_uid: string }>(`SELECT * FROM encounters`)!;
    assert.equal(enc.status, 'done');
    const result = JSON.parse(enc.result_json);

    // 严格独立性：每个玩家最多 2 道工序；审稿人没写过本场的稿子
    const authors = db.all<{ stage: string; owner_uid: string }>(
      `SELECT j.stage, w.owner_uid FROM jobs j JOIN workers w ON w.worker_id = j.done_by_worker WHERE j.encounter_id = ?`, enc.encounter_id,
    );
    const per = new Map<string, number>();
    for (const a of authors) per.set(a.owner_uid, (per.get(a.owner_uid) ?? 0) + 1);
    assert.ok([...per.values()].every((n) => n <= 2), `每人最多 2 道工序：${JSON.stringify([...per])}`);
    const reviewer = authors.find((a) => a.stage === 'review')!.owner_uid;
    assert.ok(!authors.some((a) => a.owner_uid === reviewer && !['review', 'memory'].includes(a.stage)), '审稿人不能写过稿子');
    assert.ok(!authors.some((a) => a.owner_uid === alice.uid || a.owner_uid === bob.uid), '主人不能参与');

    // 交换：服务端按大纲原子过户
    assert.equal(result.trade.happened, true);
    const aSide = enc.owner_a_uid === alice.uid ? alice : bob;
    const bSide = aSide === alice ? bob : alice;
    const owner = (id: string) => db.get<{ owner_uid: string; trade_count: number; status: string }>(`SELECT owner_uid, trade_count, status FROM items WHERE item_id = ?`, id)!;
    assert.equal(owner(result.trade.a_gives_item_id).owner_uid, bSide.uid);
    assert.equal(owner(result.trade.b_gives_item_id).owner_uid, aSide.uid);
    assert.equal(owner(result.trade.a_gives_item_id).trade_count, 1);
    assert.equal(owner(result.trade.a_gives_item_id).status, 'room');
    const detail = await ok(s, 'GET', `/api/items/${result.trade.a_gives_item_id}`, alice.token);
    assert.equal(detail.transfers.length, 1);
    assert.ok(detail.transfers[0].new_lore);

    // 八卦变异：各自收到对方八卦的第 1 代，保留线索词
    const aliceSecrets = db.all<{ generation: number; parent_secret_id: string | null; current_text: string; clue_word: string | null }>(
      `SELECT * FROM secrets WHERE owner_uid = ? ORDER BY generation`, alice.uid,
    );
    const child = aliceSecrets.find((x) => x.generation === 1)!;
    assert.equal(child.parent_secret_id, bob.secretId);
    assert.ok(child.current_text.includes(child.clue_word!));

    // 记忆与关系
    assert.ok(db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM pet_memories WHERE pet_id = ?`, alice.petId)!.n >= 1);
    assert.equal(db.get<{ encounter_count: number }>(`SELECT encounter_count FROM relationships`)!.encounter_count, 1);

    // 奖励：两份出门花费（200 粒）全部分给写手，总量守恒
    const paid = db.get<{ s: number }>(`SELECT SUM(delta) AS s FROM food_ledger WHERE reason = 'job_reward'`)!.s;
    assert.equal(paid, 200);
    const balances = db.get<{ s: number }>(`SELECT SUM(food_grains) AS s FROM users WHERE is_system = 0`)!.s;
    const ledger = db.get<{ s: number }>(`SELECT SUM(delta) AS s FROM food_ledger`)!.s;
    // 互动奖励：两人的礼物各被换走一件，八卦各传出去一条
    for (const uid of [alice.uid, bob.uid]) {
      assert.deepEqual(
        db.all<{ reason: string; delta: number }>(`SELECT reason, delta FROM food_ledger WHERE uid = ? AND reason LIKE 'social_%' ORDER BY reason`, uid).map((r) => [r.reason, r.delta]),
        [['social_gift', 20], ['social_gossip', 20]],
      );
    }
    assert.equal(balances, ledger, '余额必须和流水对得上');

    // 主人视角：能看到自家宠物的悄悄话，看不到对方的
    const view = await ok(s, 'GET', `/api/encounters/${enc.encounter_id}`, alice.token);
    const mySide = view.viewer.side as 'pet_a' | 'pet_b';
    const otherSide = mySide === 'pet_a' ? 'pet_b' : 'pet_a';
    assert.equal(view.viewer.role, 'owner');
    assert.ok(view.diaries[mySide].owner_only_os);
    assert.equal(view.diaries[otherSide].owner_only_os, undefined);
    assert.ok(view.playback.steps.length >= 4);

    // 抢先围观：写手能看全文，但看不到任何悄悄话；路人看不到
    const previewer = (await Promise.all(writers.map(async (w) => ({ w, list: await ok(s, 'GET', '/api/encounters', w.userToken) }))))
      .find((x) => x.list.previews.length > 0)!;
    const pv = await ok(s, 'GET', `/api/encounters/${enc.encounter_id}`, previewer.w.userToken);
    assert.equal(pv.viewer.role, 'preview');
    assert.equal(pv.diaries.pet_a.owner_only_os, undefined);
    const stranger = await ok(s, 'POST', '/api/auth/register', undefined, { nickname: '路人' });
    assert.equal((await call(s, 'GET', `/api/encounters/${enc.encounter_id}`, stranger.token)).status, 403);

    // 评价只能一次，影响写手信誉
    assert.equal((await ok(s, 'POST', `/api/encounters/${enc.encounter_id}/rate`, alice.token, { value: 'great' })).grains, 20);
    assert.equal((await call(s, 'POST', `/api/encounters/${enc.encounter_id}/rate`, alice.token, { value: 'great' })).status, 409);

    // 通知：回家通知 + 写手的围观通知
    const notes = await ok(s, 'GET', '/api/notifications', alice.token);
    assert.ok(notes.some((n: { kind: string }) => n.kind === 'pet_returned'));
  } finally {
    await s.close();
  }
});

test('独行奇遇：从漂流瓶池捡到别人放生的物品，造物者收到通知', async () => {
  const s = await start();
  try {
    const carol = await player(s, '阿紫', { secret: '主人把袜子藏在花盆底下' });
    const dave = await player(s, '小卷', { items: 0 });
    await ok(s, 'POST', `/api/items/${carol.items[0]}/release`, carol.token);
    await ok(s, 'POST', '/api/outings', dave.token, { mode: 'solo', item_ids: [] });

    const writers = await Promise.all(Array.from({ length: 16 }, (_, i) => workerToken(s, `写手${i + 1}`)));
    const crew = runWorkers(s, writers.map((w) => w.workerToken));
    await until(async () => (await ok(s, 'GET', '/api/room', dave.token)).outing === null);
    await crew.stop();

    const room = await ok(s, 'GET', '/api/room', dave.token);
    assert.ok(room.items.some((i: { item_id: string }) => i.item_id === carol.items[0]), '小卷应该捡回了阿紫放生的物品');
    // 池中八卦被 NPC 转述给了小卷
    assert.ok(room.secrets.some((x: { generation: number }) => x.generation === 1));
    const notes = await ok(s, 'GET', '/api/notifications', carol.token);
    assert.ok(notes.some((n: { kind: string }) => n.kind === 'item_moved'));
    // 独行奇遇 100 粒全部分给写手
    assert.equal(s.app.db.get<{ s: number }>(`SELECT SUM(delta) AS s FROM food_ledger WHERE reason = 'job_reward'`)!.s, 100);
  } finally {
    await s.close();
  }
});

test('校验退回与审稿打回：坏提交回到队列，审稿打回后重写并最终完成', async () => {
  const s = await start({ workerIndependence: 'off' });
  try {
    const alice = await player(s, '煤球', { secret: '主人偷偷练习跳舞' });
    const bob = await player(s, '豆包', { secret: '主人把存钱罐藏在鞋盒里' });
    await ok(s, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: alice.items.slice(0, 2), secret_id: alice.secretId });
    await ok(s, 'POST', '/api/outings', bob.token, { mode: 'pair', item_ids: bob.items.slice(0, 2), secret_id: bob.secretId });

    let badOutline = true;
    let rewrite = true;
    const generate = (job: JobPayload) => {
      const out = mockOutput(job) as Record<string, any>;
      if (job.stage === 'outline' && badOutline) {
        badOutline = false;
        return { ...out, trade: { ...out.trade, a_gives_item_id: 'item_不存在' } };
      }
      if (job.stage === 'review' && rewrite) {
        rewrite = false;
        return { ...out, verdict: 'rewrite', rewrite: [{ stage: 'scene', part: '1', reason: '第一幕太敷衍' }] };
      }
      return out;
    };
    const w = await workerToken(s, '写手');
    const crew = runWorkers(s, [w.workerToken], generate);
    await until(async () => (await ok(s, 'GET', '/api/room', alice.token)).outing === null);
    await crew.stop();

    assert.ok(crew.logs.some((l) => l.includes('被退回') && l.includes('a_gives_item_id')), crew.logs.join('\n'));
    const db = s.app.db;
    const enc = db.get<{ review_rounds: number; status: string }>(`SELECT review_rounds, status FROM encounters`)!;
    assert.equal(enc.status, 'done');
    assert.equal(enc.review_rounds, 1);
    // 第一幕被打回后，依赖它的日记和传说也重写了
    const diaryResults = db.get<{ n: number }>(
      `SELECT COUNT(*) AS n FROM job_results r JOIN jobs j ON j.job_id = r.job_id WHERE j.stage = 'diary' AND r.accepted = 1`,
    )!.n;
    assert.equal(diaryResults, 4);
  } finally {
    await s.close();
  }
});

test('严格模式节点太少时，挂单超时后放宽独立性，不会卡死', async () => {
  const s = await start({ strictRelaxSec: 0.3 });
  try {
    const alice = await player(s, '煤球', { secret: '主人偷偷练习跳舞' });
    const bob = await player(s, '豆包', { secret: '主人把存钱罐藏在鞋盒里' });
    await ok(s, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: alice.items.slice(0, 2), secret_id: alice.secretId });
    await ok(s, 'POST', '/api/outings', bob.token, { mode: 'pair', item_ids: bob.items.slice(0, 2), secret_id: bob.secretId });
    const writers = await Promise.all([1, 2].map((i) => workerToken(s, `写手${i}`)));
    const crew = runWorkers(s, writers.map((w) => w.workerToken));
    await until(async () => (await ok(s, 'GET', '/api/room', alice.token)).outing === null);
    await crew.stop();
    assert.equal(s.app.db.get<{ status: string }>(`SELECT status FROM encounters`)!.status, 'done');
  } finally {
    await s.close();
  }
});

test('锁超时：任务被重新派发，原 Worker 不能再提交', async () => {
  const s = await start({ lockSec: 1, workerIndependence: 'off', outlineCandidates: 1 });
  try {
    const alice = await player(s, '煤球');
    await ok(s, 'POST', '/api/outings', alice.token, { mode: 'solo', item_ids: [] });
    const w1 = await workerToken(s, '慢吞吞');
    const w2 = await workerToken(s, '手快');
    const first = (await ok(s, 'POST', '/api/jobs/claim', w1.workerToken, { wait_sec: 0 })).job;
    assert.equal(first.stage, 'outline');
    assert.equal((await ok(s, 'POST', '/api/jobs/claim', w2.workerToken, { wait_sec: 0 })).job, null);
    await new Promise((r) => setTimeout(r, 1200));
    const second = (await ok(s, 'POST', '/api/jobs/claim', w2.workerToken, { wait_sec: 0 })).job;
    assert.equal(second.job_id, first.job_id);
    const late = await call(s, 'POST', `/api/jobs/${first.job_id}/submit`, w1.workerToken, { output: mockOutput(first) });
    assert.equal(late.status, 409);
  } finally {
    await s.close();
  }
});

test('测试模式：默认允许自己处理自家宠物的任务', async () => {
  const s = await start({ workerIndependence: 'off' });
  try {
    const alice = await player(s, '煤球');
    await ok(s, 'POST', '/api/outings', alice.token, { mode: 'solo', item_ids: [] });
    const aliceWorker = await mockWorker(s, alice.token);
    const crew = runWorkers(s, [aliceWorker.token]);
    await until(async () => (await ok(s, 'GET', '/api/room', alice.token)).outing === null);
    await crew.stop();
    assert.equal(s.app.db.get<{ status: string }>(`SELECT status FROM encounters`)!.status, 'done');
  } finally {
    await s.close();
  }
});

test('经济：干粮不够不能出门，口粮每天只发一份', async () => {
  const s = await start();
  try {
    const alice = await player(s, '煤球');
    s.app.db.run(`UPDATE users SET food_grains = 0 WHERE uid = ?`, alice.uid);
    s.app.db.run(`INSERT INTO food_ledger (uid, delta, reason, created_at) VALUES (?, -300, 'test', 0)`, alice.uid);
    // 先拿到补助（GET /api/me 触发），再花掉，再看第二次不补
    assert.equal((await ok(s, 'GET', '/api/me', alice.token)).food_grains, 100);
    await ok(s, 'POST', '/api/outings', alice.token, { mode: 'solo', item_ids: [] });
    assert.equal((await call(s, 'POST', '/api/outings', alice.token, { mode: 'solo', item_ids: [] })).status, 409);
    assert.equal((await ok(s, 'GET', '/api/me', alice.token)).food_grains, 0);
  } finally {
    await s.close();
  }
});

test('隐私与上传：八卦里的手机号被拦截，伪装成图片的文件被拒绝', async () => {
  const s = await start();
  try {
    const alice = await player(s, '煤球');
    const mockPhone = '138' + '0'.repeat(8);
    const r = await call(s, 'POST', '/api/secrets', alice.token, { text: `主人的电话是${mockPhone}` });
    assert.equal(r.status, 400);
    const fake = await fetch(`${s.base}/api/uploads?kind=detail`, {
      method: 'POST', headers: { authorization: `Bearer ${alice.token}`, 'content-type': 'image/png' }, body: Buffer.from('<?php echo 1; ?>'),
    });
    assert.equal(fake.status, 404);
  } finally {
    await s.close();
  }
});

test('摆件等比尺寸持久化、边缘限位、旧客户端兼容与非法尺寸拒绝',async t=>{
 const s=await start();
 t.after(()=>s.close());
 const u=await player(s,'树树');
 const put=(display_size?:number)=>call(s,'PUT','/api/room/placements',u.token,{placements:[{ref_kind:'item',ref_id:u.items[0],pos_x:470,pos_y:251,z_index:4,display_size}]});
 for(const n of [0,20,112])assert.equal((await put(n)).status,400);
 assert.equal((await put(96)).status,200);
 assert.equal((await put()).status,200);
 const {items}=await ok(s,'GET','/api/room',u.token);
 const tree=items.find((it:{item_id:string})=>it.item_id===u.items[0]);
 assert.deepEqual([tree.display_size,tree.pos_x,tree.pos_y],[96,384,144]);
});

test('房间加宽：旧摆放整体右移 80 且只执行一次，新库不受影响', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pets-room-'));
  const file = path.join(dir, 'pets.db');
  try {
    const place = (db: Db, id: string, x: number) =>
      db.run('INSERT INTO room_placements (ref_kind, ref_id, uid, pos_x, pos_y) VALUES (?, ?, ?, ?, ?)', 'item', id, 'u', x, 96);
    const xs = (db: Db) => db.all<{ pos_x: number }>('SELECT pos_x FROM room_placements ORDER BY ref_id').map((r) => r.pos_x);
    let db = new Db(file);
    place(db, 'a', 0);
    place(db, 'b', 288);
    db.raw.exec('PRAGMA user_version = 0'); // 模拟加宽前的旧库
    db.close();
    for (let i = 0; i < 2; i++) {
      db = new Db(file);
      assert.deepEqual(xs(db), [80, 368]);
      db.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
