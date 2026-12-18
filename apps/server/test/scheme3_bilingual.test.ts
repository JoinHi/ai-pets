// 方案三精酿流水线 + 全双语 + 同语优先与跨语“双语罗生门”专项测试。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { JobPayload } from '@pets/shared';
import { mockOutput } from '../../worker/src/mock.ts';
import { call, ok, player, runWorkers, start, until, workerToken, type Server } from './helpers.ts';

async function callLang<T = any>(s: Server, method: string, p: string, lang: 'zh' | 'en', token?: string, body?: unknown) {
  const res = await fetch(s.base + p, {
    method,
    headers: {
      'x-lang': lang,
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() as T };
}

async function enPlayer(s: Server, name: string, secret?: string) {
  const reg = await callLang<{ token: string; uid: string }>(s, 'POST', '/api/auth/register', 'en', undefined, { nickname: `${name} Human` });
  assert.equal(reg.status, 200);
  const { token, uid } = reg.data;
  const pet = await callLang<any>(s, 'POST', '/api/pets', 'en', token, {
    name,
    personality: 'Proud detective dog who melts at one compliment',
    catchphrase: 'statistically speaking',
    hidden_obsession: 'Believes every shiny button is a clue to a lost sock',
  });
  assert.equal(pet.status, 200);
  const items: string[] = [];
  for (let i = 0; i < 2; i++) {
    const it = await callLang<any>(s, 'POST', '/api/items', 'en', token, {
      name: `${name} Trinket ${i}`,
      description: `A slightly scuffed keepsake #${i} smelling faintly of buttered toast`,
      wish_text: 'Wants to travel past the corner bakery',
    });
    assert.equal(it.status, 200);
    items.push(it.data.item_id);
  }
  let secretId: string | null = null;
  if (secret) {
    const sec = await callLang<any>(s, 'POST', '/api/secrets', 'en', token, { text: secret });
    assert.equal(sec.status, 200);
    secretId = sec.data.secret_id;
  }
  return { token, uid, petId: pet.data.pet_id as string, items, secretId };
}

test('方案三精酿流水线：双大纲竞优、串行分幕、润色、审稿意见回传、宠物语感演化', async () => {
  const s = await start({ workerIndependence: 'off', outlineCandidates: 2 });
  try {
    const alice = await player(s, '麻薯', { secret: '我家主人半夜偷吃焦糖布丁还偷偷洗勺子' });
    const bob = await player(s, '花生', { secret: '我家主人在阳台对着衣架练习演讲' });
    await ok(s, 'POST', '/api/outings', alice.token, { mode: 'pair', item_ids: alice.items.slice(0, 2), secret_id: alice.secretId, tip: '别被甜言蜜语忽悠' });
    await ok(s, 'POST', '/api/outings', bob.token, { mode: 'pair', item_ids: bob.items.slice(0, 2), secret_id: bob.secretId });

    const seenStages: string[] = [];
    const scenePrevCounts: Record<number, number> = {};
    let sawRewriteFeedback = false;
    let didRejectOnce = false;
    const outlinePrompts: string[] = [];

    const generate = (job: JobPayload) => {
      seenStages.push(`${job.stage}${job.part ? `#${job.part}` : ''}`);
      if (job.stage === 'outline') outlinePrompts.push(job.messages[1]!.content);
      if (job.stage === 'scene' && job.context.act) {
        scenePrevCounts[job.context.act] = job.context.previous_scenes?.length ?? 0;
      }
      if (job.stage === 'polish' && job.part === 'pet_a' && job.context.review_feedback?.length) {
        sawRewriteFeedback = job.context.review_feedback.some((f) => f.includes('结尾有点像小学生总结'));
      }
      const out = mockOutput(job) as Record<string, any>;
      if (job.stage === 'review' && !didRejectOnce) {
        didRejectOnce = true;
        return {
          ...out,
          scores: { ...out.scores, ai_smell: 2 },
          verdict: 'rewrite',
          rewrite: [{ stage: 'polish', part: 'pet_a', reason: '最后一句结尾有点像小学生总结，请改成嘴硬小动作' }],
        };
      }
      return out;
    };

    const w = await workerToken(s, '精酿写手');
    const crew = runWorkers(s, [w.workerToken], generate);
    await until(async () => (await ok(s, 'GET', '/api/room', alice.token)).outing === null
      && (await ok(s, 'GET', '/api/room', bob.token)).outing === null);
    await crew.stop();

    // 1. 双大纲竞优与不同导演风格卡
    assert.ok(seenStages.includes('outline#1'));
    assert.ok(seenStages.includes('outline#2'));
    assert.ok(seenStages.includes('outline_pick'));
    assert.equal(outlinePrompts.length, 2);
    assert.notEqual(outlinePrompts[0], outlinePrompts[1], '两份候选大纲应拿到不同的导演风格卡');

    // 2. 分幕串行接力（第 2 幕能看到第 1 幕，第 3 幕能看到前两幕）
    assert.equal(scenePrevCounts[1], 0);
    assert.equal(scenePrevCounts[2], 1);
    assert.equal(scenePrevCounts[3], 2);

    // 3. 去 AI 味润色工序全部跑过，且审稿打回意见精准传给了重写任务
    assert.ok(seenStages.includes('polish#scenes'));
    assert.ok(seenStages.includes('polish#pet_a'));
    assert.ok(seenStages.includes('polish#pet_b'));
    assert.equal(sawRewriteFeedback, true, '打回重写的任务必须收到审稿官的具体修改意见');

    // 4. 宠物语感演化写入档案，供后续奇遇使用
    const meA = await ok(s, 'GET', '/api/me', alice.token);
    assert.ok(Array.isArray(meA.pet.voice_notes) && meA.pet.voice_notes.length >= 1, '宠物应攒下新的语感小习惯');

    // 5. 干粮守恒：200 粒一分不差
    const paid = s.app.db.get<{ s: number }>(`SELECT SUM(delta) AS s FROM food_ledger WHERE reason = 'job_reward'`)!.s;
    assert.equal(paid, 200);
  } finally {
    await s.close();
  }
});

test('反 AI 腔硬校验：中英文典型 AI 书面腔均会被拒收', async () => {
  const s = await start({ workerIndependence: 'off', outlineCandidates: 1 });
  try {
    // 中文 AI 腔拦截
    const zh = await player(s, '团子');
    await ok(s, 'POST', '/api/outings', zh.token, { mode: 'solo', item_ids: [zh.items[0]] });
    const w = await workerToken(s, '质检写手');

    // 跑到大纲完成后领取第 1 幕
    const j1 = (await ok(s, 'POST', '/api/jobs/claim', w.workerToken, { wait_sec: 0 })).job as JobPayload;
    assert.equal(j1.stage, 'outline');
    await ok(s, 'POST', `/api/jobs/${j1.job_id}/submit`, w.workerToken, { output: mockOutput(j1) });

    const j2 = (await ok(s, 'POST', '/api/jobs/claim', w.workerToken, { wait_sec: 0 })).job as JobPayload;
    assert.equal(j2.stage, 'scene');
    const badZhScene = mockOutput(j2) as any;
    badZhScene.dialogue[0].text += '，眼中闪过一丝不易察觉的光芒';
    const rejZh = await call(s, 'POST', `/api/jobs/${j2.job_id}/submit`, w.workerToken, { output: badZhScene });
    assert.equal(rejZh.status, 422);
    assert.ok(rejZh.data.errors.some((e: string) => e.includes('眼中闪过一丝')));
    await ok(s, 'POST', `/api/jobs/${j2.job_id}/abandon`, w.workerToken);

    // 英文 AI 腔拦截
    const en = await enPlayer(s, 'Mochi');
    const enOut = await callLang(s, 'POST', '/api/outings', 'en', en.token, { mode: 'solo', item_ids: [en.items[0]] });
    assert.equal(enOut.status, 200);
    // 领取英文大纲与第 1 幕（用新服务器更干净）
    await s.close();

    const s2 = await start({ workerIndependence: 'off', outlineCandidates: 1 });
    try {
      const en2 = await enPlayer(s2, 'Biscuit');
      await callLang(s2, 'POST', '/api/outings', 'en', en2.token, { mode: 'solo', item_ids: [en2.items[0]] });
      const w2 = await workerToken(s2, 'EN Checker');
      const oJob = (await ok(s2, 'POST', '/api/jobs/claim', w2.workerToken, { wait_sec: 0 })).job as JobPayload;
      assert.equal(oJob.context.lang, 'en');
      assert.match(oJob.messages[0]!.content, /ANTI-AI-SLOP BLACKLIST/);
      assert.match(oJob.messages[0]!.content, /Tails of Bellbrook/);
      assert.match(oJob.messages[0]!.content, /riverside cottages in Bellbrook/);
      assert.match(oJob.messages[1]!.content, /<<<MATERIAL_START>>>/);
      await ok(s2, 'POST', `/api/jobs/${oJob.job_id}/submit`, w2.workerToken, { output: mockOutput(oJob) });

      const sJob = (await ok(s2, 'POST', '/api/jobs/claim', w2.workerToken, { wait_sec: 0 })).job as JobPayload;
      assert.equal(sJob.stage, 'scene');
      const badEnScene = mockOutput(sJob) as any;
      badEnScene.dialogue[0].inner_thought = 'A faint smile tugged at the corner of my mouth.';
      const rejEn = await call(s2, 'POST', `/api/jobs/${sJob.job_id}/submit`, w2.workerToken, { output: badEnScene });
      assert.equal(rejEn.status, 422);
      assert.ok(rejEn.data.errors.some((e: string) => e.toLowerCase().includes('a faint smile tugged')));
    } finally {
      await s2.close();
    }
  } catch (e) {
    await s.close().catch(() => {});
    throw e;
  }
});

test('全双语：英文浏览器端接口、世界骨架与完整英文奇遇流水线', async () => {
  const s = await start({ workerIndependence: 'off' });
  try {
    const worldEn = await callLang<any>(s, 'GET', '/api/world', 'en');
    assert.equal(worldEn.status, 200);
    assert.ok(worldEn.data.npcs.some((n: { name: string }) => n.name === 'Old Gus'));
    assert.ok(worldEn.data.locations.some((l: { name: string }) => l.name === 'Midnight Laundromat'));

    // 英文错误提示检查
    const unauth = await callLang<any>(s, 'GET', '/api/me', 'en');
    assert.equal(unauth.status, 401);
    assert.match(unauth.data.error, /sign in/i);

    const biscuit = await enPlayer(s, 'Biscuit', 'My human practices dramatic speeches with a hairbrush at midnight');
    const outRes = await callLang(s, 'POST', '/api/outings', 'en', biscuit.token, {
      mode: 'solo',
      item_ids: [biscuit.items[0]],
      tip: 'Do not trade away the good trinket for free',
    });
    assert.equal(outRes.status, 200);

    const w = await workerToken(s, 'EN Writer');
    const crew = runWorkers(s, [w.workerToken]);
    await until(async () => (await ok(s, 'GET', '/api/room', biscuit.token)).outing === null);
    await crew.stop();

    const list = await callLang<any>(s, 'GET', '/api/encounters', 'en', biscuit.token);
    assert.equal(list.data.mine.length, 1);
    assert.equal(list.data.mine[0].lang, 'en');
    const enc = await callLang<any>(s, 'GET', `/api/encounters/${list.data.mine[0].encounter_id}`, 'en', biscuit.token);
    assert.equal(enc.data.lang, 'en');
    assert.equal(enc.data.bilingual_mode, false);
    assert.match(enc.data.diaries.pet_a.diary, /For the record/);
  } finally {
    await s.close();
  }
});

test('结伴配对：同语优先，跨语超时兜底走“双语罗生门”', async () => {
  // Part A：同语优先（池里有 1 中文 + 1 英文 + 1 中文时，中文必须先配中文！）
  const s1 = await start({ workerIndependence: 'off', crossLangWaitSec: 300 });
  try {
    const zh1 = await player(s1, '麻薯');
    const en1 = await enPlayer(s1, 'Mochi');
    const zh2 = await player(s1, '汤圆');
    await callLang(s1, 'POST', '/api/outings', 'zh', zh1.token, { mode: 'pair', item_ids: zh1.items.slice(0, 2) });
    await callLang(s1, 'POST', '/api/outings', 'en', en1.token, { mode: 'pair', item_ids: en1.items.slice(0, 2) });
    await callLang(s1, 'POST', '/api/outings', 'zh', zh2.token, { mode: 'pair', item_ids: zh2.items.slice(0, 2) });

    const w = await workerToken(s1, '配对测试写手');
    const claimed = (await ok(s1, 'POST', '/api/jobs/claim', w.workerToken, { wait_sec: 0 })).job as JobPayload;
    assert.equal(claimed.context.encounter.bilingual_mode, false, '同语伙伴在池中时必须同语优先配对');
    assert.equal(claimed.context.encounter.pet_a.lang, 'zh');
    assert.equal(claimed.context.encounter.pet_b?.lang, 'zh');
  } finally {
    await s1.close();
  }

  // Part B：跨语兜底走“双语罗生门”（池里只有 1 中文 + 1 英文，过等待窗后自动跨语配对）
  const s2 = await start({ workerIndependence: 'off', crossLangWaitSec: 0 });
  try {
    const zh = await player(s2, '麻薯', { secret: '我家主人半夜偷吃焦糖布丁' });
    const en = await enPlayer(s2, 'Waffle', 'My human talks to houseplants like old coworkers');
    await callLang(s2, 'POST', '/api/outings', 'zh', zh.token, { mode: 'pair', item_ids: zh.items.slice(0, 2), secret_id: zh.secretId });
    await callLang(s2, 'POST', '/api/outings', 'en', en.token, { mode: 'pair', item_ids: en.items.slice(0, 2), secret_id: en.secretId });

    const diaryLangs: Record<string, string> = {};
    const polishLangs: Record<string, string> = {};
    const w = await workerToken(s2, '双语罗生门写手');
    const crew = runWorkers(s2, [w.workerToken], (job) => {
      if (job.stage === 'diary') diaryLangs[job.part] = job.context.lang;
      if (job.stage === 'polish' && (job.part === 'pet_a' || job.part === 'pet_b')) {
        polishLangs[job.part] = job.context.lang;
      }
      return mockOutput(job);
    });
    await until(async () => (await ok(s2, 'GET', '/api/room', zh.token)).outing === null
      && (await ok(s2, 'GET', '/api/room', en.token)).outing === null);
    await crew.stop();

    assert.equal(diaryLangs.pet_a, 'zh', '中文宠物应使用中文母语 Prompt 写日记');
    assert.equal(diaryLangs.pet_b, 'en', '英文宠物应使用英文母语 Prompt 写日记');
    assert.equal(polishLangs.pet_a, 'zh', '中文日记应由中文润色师精修');
    assert.equal(polishLangs.pet_b, 'en', '英文日记应由英文润色师精修');

    const encRow = s2.app.db.get<{ encounter_id: string; result_json: string }>(`SELECT encounter_id, result_json FROM encounters`)!;
    const result = JSON.parse(encRow.result_json);
    assert.equal(result.bilingual_mode, true);
    assert.match(result.diaries.pet_a.diary, /事先声明/, 'pet_a 拿到中文日记');
    assert.match(result.diaries.pet_b.diary, /For the record/, 'pet_b 拿到英文日记');

    // 英文玩家偷看中文宠物日记、中文玩家偷看英文宠物日记（各自看不到对方悄悄话）
    const enView = await callLang<any>(s2, 'GET', `/api/encounters/${encRow.encounter_id}`, 'en', en.token);
    assert.equal(enView.data.viewer.side, 'pet_b');
    assert.ok(enView.data.diaries.pet_b.owner_only_os);
    assert.equal(enView.data.diaries.pet_a.owner_only_os, undefined);
  } finally {
    await s2.close();
  }
});
