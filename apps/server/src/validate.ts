// 提交校验：先过结构（zod），再过内容规则。格式对但内容敷衍、越权或写错 id 的提交都会被打回。

import {
  BANNED_PHRASES, STAGE_SCHEMAS, charLen, similarity,
  type DiaryOutput, type LoreOutput, type MemoryOutput, type OutlineOutput, type ReviewOutput,
  type SceneOutput, type SecretOutput, type Stage, type StageContext,
} from '@pets/shared';
import { secretSources } from './context.ts';
import { hasInvisible, MATERIAL_MARKERS } from './safety.ts';

export type ValidationResult =
  | { ok: true; output: unknown }
  | { ok: false; errors: string[] };

export interface ValidateDeps {
  findBlocked(value: unknown): string | null;
  /** 最近的历史日记，用来识别模板化输出。 */
  recentDiaries(): string[];
  dedupeThreshold: number;
}

function bannedIn(text: string): string | null {
  return BANNED_PHRASES.find((p) => text.includes(p)) ?? null;
}

/** 名字里任意连续两个字出现在文本里，就算提到了（“失物招领处的老顾”可以被叫作“老顾”）。 */
function mentions(text: string, name: string): boolean {
  const chars = [...name];
  if (chars.length <= 2) return text.includes(name);
  for (let i = 0; i < chars.length - 1; i++) if (text.includes(chars[i]! + chars[i + 1]!)) return true;
  return false;
}

function checkOutline(o: OutlineOutput, ctx: StageContext, errors: string[]): OutlineOutput {
  const e = ctx.encounter;
  if (!e.location_options.some((l) => l.location_id === o.location_id)) {
    errors.push(`location_id "${o.location_id}" 不在可选地点里`);
  }
  o.acts = o.acts.map((a, i) => ({ ...a, act: i + 1 }));
  if (e.kind === 'pair') {
    delete o.find;
    if (!o.trade) {
      errors.push('结伴奇遇必须给出 trade（不交换就填 happened=false）');
    } else if (o.trade.happened) {
      const aIds = e.pet_a.items.map((i) => i.item_id);
      const bIds = e.pet_b!.items.map((i) => i.item_id);
      if (!o.trade.a_gives_item_id || !aIds.includes(o.trade.a_gives_item_id)) errors.push('a_gives_item_id 必须是 pet_a 随身物品的 id');
      if (!o.trade.b_gives_item_id || !bIds.includes(o.trade.b_gives_item_id)) errors.push('b_gives_item_id 必须是 pet_b 随身物品的 id');
    } else {
      o.trade.a_gives_item_id = null;
      o.trade.b_gives_item_id = null;
    }
    const aIds = new Set(e.pet_a.items.map((i) => i.item_id));
    const bIds = new Set(e.pet_b!.items.map((i) => i.item_id));
    o.sightings = o.sightings.filter((s) => (s.pet === 'pet_a' ? bIds : aIds).has(s.item_id)).slice(0, 2);
  } else {
    delete o.trade;
    o.sightings = [];
    const f = o.find ?? { item_id: null, wild_item: null, reason: '' };
    f.item_id ??= null;
    f.wild_item ??= null;
    if (f.item_id && !e.finds.some((i) => i.item_id === f.item_id)) errors.push('find.item_id 必须是“路边能捡到的物品”里的 id');
    if (f.wild_item && !e.wild_item_allowed) errors.push('今天不能再送野生物品');
    if (f.item_id && f.wild_item) errors.push('find.item_id 和 wild_item 只能二选一');
    if (f.wild_item && charLen(f.wild_item.description) < 20) errors.push('野生物品的 description 太短（至少 20 字）');
    o.find = f;
  }
  for (const a of o.acts) if (charLen(a.beat) < 20) errors.push(`第 ${a.act} 幕的 beat 太短（至少 20 字）`);
  return o;
}

function checkScene(s: SceneOutput, ctx: StageContext, part: string, errors: string[]): SceneOutput {
  const e = ctx.encounter;
  if (s.act !== Number(part)) errors.push(`这个任务要写第 ${part} 幕，提交的是第 ${s.act} 幕`);
  const second = e.kind === 'pair' ? 'pet_b' : 'npc';
  const allowed = new Set(['pet_a', second]);
  const bad = s.dialogue.filter((d) => !allowed.has(d.speaker));
  if (bad.length) errors.push(`speaker 只能是 pet_a 或 ${second}`);
  for (const who of allowed) {
    if (s.dialogue.filter((d) => d.speaker === who).length < 2) errors.push(`${who} 至少要说 2 句`);
  }
  const total = s.dialogue.reduce((n, d) => n + charLen(d.text), 0);
  if (total < 150) errors.push(`对话太少（台词总共 ${total} 字，至少 150 字）`);
  if (charLen(s.setting) < 40) errors.push('setting 太短（至少 40 字）');
  for (const d of s.dialogue) {
    const hit = bannedIn(d.text);
    if (hit) errors.push(`台词里出现了禁用的客套话“${hit}”`);
  }
  return s;
}

function checkDiary(d: DiaryOutput, ctx: StageContext, part: string, deps: ValidateDeps, errors: string[]): DiaryOutput {
  const e = ctx.encounter;
  if (d.pet !== part) errors.push(`这个任务要写 ${part} 的日记，提交的是 ${d.pet}`);
  const len = charLen(d.diary);
  if (len < 300) errors.push(`日记太短（${len} 字，至少 300 字）`);
  if (charLen(d.hook) > 40) errors.push('hook 太长（不超过 40 字）');
  const other = e.kind === 'pair' ? (part === 'pet_a' ? e.pet_b!.name : e.pet_a.name) : (e.npc?.name ?? '');
  if (other && !mentions(d.diary, other)) errors.push(`日记里没有提到 ${other}`);
  const hit = bannedIn(d.diary);
  if (hit) errors.push(`日记里出现了禁用的客套话“${hit}”`);
  for (const old of deps.recentDiaries()) {
    if (similarity(old, d.diary) > deps.dedupeThreshold) {
      errors.push('日记和历史日记过于相似，疑似模板化输出');
      break;
    }
  }
  return d;
}

function checkSecret(s: SecretOutput, ctx: StageContext, errors: string[]): SecretOutput {
  const src = secretSources(ctx.encounter);
  for (const key of ['for_pet_a', 'for_pet_b'] as const) {
    const source = src[key];
    const got = s[key];
    if (!source) { s[key] = null; continue; }
    if (!got) { errors.push(`缺少 ${key}`); continue; }
    if (got.source_secret_id !== source.secret_id) errors.push(`${key}.source_secret_id 应为 ${source.secret_id}`);
    if (got.text.trim() === source.text.trim()) errors.push(`${key} 照搬了原句，必须变异`);
    else if (similarity(got.text, source.text) > 0.85) errors.push(`${key} 和原句太像了，改动不够`);
    if (!source.text.includes(got.clue_word)) errors.push(`${key}.clue_word “${got.clue_word}” 必须是原句里的词`);
    if (!got.text.includes(got.clue_word)) errors.push(`${key} 变异后的句子里必须保留线索词“${got.clue_word}”`);
    if (charLen(got.text) > 120) errors.push(`${key} 太长（不超过 120 字）`);
  }
  return s;
}

function checkLore(l: LoreOutput, ctx: StageContext, errors: string[]): LoreOutput {
  const e = ctx.encounter;
  const o = ctx.outline!;
  const expected = new Set<string>();
  if (e.kind === 'pair' && o.trade?.happened) {
    if (o.trade.a_gives_item_id) expected.add(o.trade.a_gives_item_id);
    if (o.trade.b_gives_item_id) expected.add(o.trade.b_gives_item_id);
  }
  if (e.kind === 'solo' && o.find?.item_id) expected.add(o.find.item_id);
  if (e.kind === 'solo' && o.find?.wild_item) expected.add('wild');
  const got = new Set(l.item_lore.map((x) => x.item_id));
  for (const id of expected) if (!got.has(id)) errors.push(`缺少物品 ${id} 的传说`);
  for (const id of got) if (!expected.has(id)) errors.push(`物品 ${id} 这次没有易手，不需要写传说`);
  for (const x of l.item_lore) if (charLen(x.new_lore) > 20) errors.push(`${x.item_id} 的 new_lore 太长（不超过 15 字）`);

  const second = e.kind === 'pair' ? 'pet_b' : 'npc';
  const actors = new Set<string>(['pet_a', second, 'wild',
    ...e.pet_a.items.map((i) => i.item_id), ...(e.pet_b?.items ?? []).map((i) => i.item_id), ...e.finds.map((i) => i.item_id)]);
  const badActors = new Set<string>();
  for (const s of l.playback.steps) {
    if (!actors.has(s.actor)) badActors.add(s.actor);
    if (s.t > l.playback.duration_sec) errors.push(`播放脚本第 ${s.t} 秒超出了总时长`);
    if (s.do === 'say' && !s.text) errors.push('say 步骤必须有 text');
    if (s.do === 'emote' && !s.emote) errors.push('emote 步骤必须有 emote');
  }
  if (badActors.size) errors.push(`播放脚本里有不存在的角色：${[...badActors].join('、')}`);
  l.playback.steps.sort((a, b) => a.t - b.t);
  return l;
}

function checkReview(r: ReviewOutput, ctx: StageContext, errors: string[]): ReviewOutput {
  if (r.verdict === 'pass') { r.rewrite = []; return r; }
  if (r.rewrite.length === 0) errors.push('verdict 为 rewrite 时必须列出要打回的稿件');
  const subs = ctx.submissions ?? [];
  for (const t of r.rewrite) {
    const exists = subs.some((s) => s.stage === t.stage && (!t.part || s.part === t.part));
    if (!exists) errors.push(`没有可以打回的稿件 ${t.stage}${t.part ? `#${t.part}` : ''}`);
  }
  return r;
}

function checkMemory(m: MemoryOutput, ctx: StageContext, errors: string[]): MemoryOutput {
  if (ctx.encounter.kind === 'pair') {
    if (!m.memories.pet_b) errors.push('结伴奇遇需要 pet_b 的记忆');
    if (!m.relationship_suggestion) errors.push('结伴奇遇需要 relationship_suggestion');
  } else {
    delete m.memories.pet_b;
    delete m.relationship_suggestion;
  }
  for (const mem of [...m.memories.pet_a, ...(m.memories.pet_b ?? [])]) {
    if (charLen(mem.text) > 80) errors.push('单条记忆太长（不超过 60 字）');
  }
  return m;
}

function allStrings(v: unknown, out: string[] = []): string[] {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => allStrings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => allStrings(x, out));
  return out;
}

export function validateOutput(stage: Stage, raw: unknown, ctx: StageContext, part: string, deps: ValidateDeps): ValidationResult {
  const parsed = STAGE_SCHEMAS[stage].safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.slice(0, 10).map((i) => `${i.path.join('.') || '(根)'}: ${i.message}`),
    };
  }
  const errors: string[] = [];
  let output: unknown;
  switch (stage) {
    case 'outline': output = checkOutline(parsed.data as OutlineOutput, ctx, errors); break;
    case 'scene': output = checkScene(parsed.data as SceneOutput, ctx, part, errors); break;
    case 'diary': output = checkDiary(parsed.data as DiaryOutput, ctx, part, deps, errors); break;
    case 'secret': output = checkSecret(parsed.data as SecretOutput, ctx, errors); break;
    case 'lore': output = checkLore(parsed.data as LoreOutput, ctx, errors); break;
    case 'review': output = checkReview(parsed.data as ReviewOutput, ctx, errors); break;
    case 'memory': output = checkMemory(parsed.data as MemoryOutput, ctx, errors); break;
  }
  const blocked = deps.findBlocked(output);
  if (blocked) errors.push('内容命中了过滤词');
  // 稿子会被写进后续工序的 Prompt，不能夹带伪造的素材分隔标记或不可见字符
  const texts = allStrings(output);
  if (texts.some((t) => MATERIAL_MARKERS.some((m) => t.includes(m)))) errors.push('不要在稿子里写【素材开始】【素材结束】这类分隔标记');
  if (texts.some(hasInvisible)) errors.push('稿子里有零宽字符或控制字符，请去掉');
  return errors.length ? { ok: false, errors } : { ok: true, output };
}
