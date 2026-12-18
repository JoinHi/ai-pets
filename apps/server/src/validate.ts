// 提交校验：先过结构（zod），再过双语内容规则。格式对但内容敷衍、命中明显 AI 腔、越权或写错 id 的提交都会被打回。

import {
  BANNED_PHRASES_BY_LANG, STAGE_SCHEMAS, charLen, isMostlyLatin, similarity, wordCount,
  type DiaryOutput, type Lang, type LoreOutput, type MemoryOutput, type OutlineOutput, type OutlinePickOutput,
  type PolishOutput, type ReviewOutput, type SceneOutput, type SecretOutput, type Stage, type StageContext,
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

function bannedIn(text: string, lang: Lang): string | null {
  const list = BANNED_PHRASES_BY_LANG[lang];
  if (lang === 'en') {
    const lower = text.toLowerCase();
    return list.find((p) => lower.includes(p)) ?? null;
  }
  return list.find((p) => text.includes(p)) ?? null;
}

const EN_STOP_WORDS = new Set(['the', 'of', 'at', 'in', 'on', 'to', 'and', 'for', 'old', 'mr', 'ms', 'dr', 'sir']);

/** 检查文本是否提到了角色名：英文按词大小写不敏感匹配，中文按连续两字滑窗匹配。 */
function mentions(text: string, name: string, lang: Lang): boolean {
  const trimmed = name.trim();
  if (!trimmed) return true;
  const lowerText = text.toLowerCase();
  const lowerName = trimmed.toLowerCase();
  if (lowerText.includes(lowerName)) return true;

  if (lang === 'en' || isMostlyLatin(trimmed)) {
    const words = lowerName.match(/[a-z0-9]+/g)?.filter((w) => w.length >= 2 && !EN_STOP_WORDS.has(w)) ?? [];
    if (words.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(text))) return true;
    if (words.some((w) => w.length >= 3 && lowerText.includes(w))) return true;
    return false;
  }

  const chars = [...trimmed];
  if (chars.length <= 2) return text.includes(trimmed);
  for (let i = 0; i < chars.length - 1; i++) {
    if (text.includes(chars[i]! + chars[i + 1]!)) return true;
  }
  return false;
}

function errMsg(lang: Lang, zh: string, en: string): string {
  return lang === 'en' ? en : zh;
}

function checkOutline(o: OutlineOutput, ctx: StageContext, errors: string[]): OutlineOutput {
  const e = ctx.encounter;
  const lang = ctx.lang;
  if (!e.location_options.some((l) => l.location_id === o.location_id)) {
    errors.push(errMsg(lang, `location_id "${o.location_id}" 不在可选地点里`, `location_id "${o.location_id}" is not in location_options`));
  }
  o.acts = o.acts.map((a, i) => ({ ...a, act: i + 1 }));
  if (!o.twist) {
    errors.push(errMsg(lang, '缺少导演圣经的 twist（伏笔/误导/神转折/温馨落点）结构', 'Missing required twist object (setup, misdirection, payoff, warm_beat)'));
  }
  if (o.live_hook) {
    const hookHit = bannedIn(o.live_hook, lang);
    if (hookHit) errors.push(errMsg(lang, `live_hook 里出现了禁用 AI 腔“${hookHit}”`, `live_hook contains banned AI cliché "${hookHit}"`));
  }
  if (e.kind === 'pair') {
    delete o.find;
    if (!o.trade) {
      errors.push(errMsg(lang, '结伴奇遇必须给出 trade（不交换就填 happened=false）', 'Pair encounter must include trade (set happened=false if no swap)'));
    } else if (o.trade.happened) {
      const aIds = e.pet_a.items.map((i) => i.item_id);
      const bIds = e.pet_b!.items.map((i) => i.item_id);
      if (e.guest_mode || aIds.length === 0 || bIds.length === 0) {
        errors.push(errMsg(
          lang,
          '本场至少有一方空手出门（或为好友敲门客串兜风），不能交换随身物品，请将 trade.happened 设为 false',
          'Cannot swap carried items when a pet is empty-handed or on a guest hangout; set trade.happened to false',
        ));
      } else {
        if (!o.trade.a_gives_item_id || !aIds.includes(o.trade.a_gives_item_id)) {
          errors.push(errMsg(lang, 'a_gives_item_id 必须是 pet_a 随身物品的 id', 'a_gives_item_id must match one of pet_a carried items'));
        }
        if (!o.trade.b_gives_item_id || !bIds.includes(o.trade.b_gives_item_id)) {
          errors.push(errMsg(lang, 'b_gives_item_id 必须是 pet_b 随身物品的 id', 'b_gives_item_id must match one of pet_b carried items'));
        }
      }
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
    if (f.item_id && !e.finds.some((i) => i.item_id === f.item_id)) {
      errors.push(errMsg(lang, 'find.item_id 必须是“路边能捡到的物品”里的 id', 'find.item_id must match one of the roadside finds'));
    }
    if (f.wild_item && !e.wild_item_allowed) {
      errors.push(errMsg(lang, '今天不能再送野生物品', 'Wild item quota is exhausted for today'));
    }
    if (f.item_id && f.wild_item) {
      errors.push(errMsg(lang, 'find.item_id 和 wild_item 只能二选一', 'Choose at most one of find.item_id or wild_item'));
    }
    if (f.wild_item) {
      const tooShort = lang === 'en' ? wordCount(f.wild_item.description) < 8 : charLen(f.wild_item.description) < 20;
      if (tooShort) {
        errors.push(errMsg(lang, '野生物品的 description 太短（至少 20 字）', 'wild_item.description is too short (at least 8 words)'));
      }
    }
    o.find = f;
  }
  for (const a of o.acts) {
    const tooShort = lang === 'en' ? wordCount(a.beat) < 12 : charLen(a.beat) < 20;
    if (tooShort) {
      errors.push(errMsg(lang, `第 ${a.act} 幕的 beat 太短（至少 20 字）`, `Act ${a.act} beat is too short (at least 12 words)`));
    }
  }
  return o;
}

function checkOutlinePick(p: OutlinePickOutput, ctx: StageContext, errors: string[]): OutlinePickOutput {
  const candidates = ctx.outline_candidates ?? [];
  if (!candidates.some((c) => c.candidate === p.chosen_candidate)) {
    errors.push(errMsg(ctx.lang, `候选编号 ${p.chosen_candidate} 不存在`, `Candidate #${p.chosen_candidate} does not exist`));
  }
  return p;
}

function checkSceneBody(s: SceneOutput, ctx: StageContext, expectedAct: number, errors: string[]) {
  const e = ctx.encounter;
  const lang = ctx.lang;
  if (s.act !== expectedAct) {
    errors.push(errMsg(lang, `这个任务要写第 ${expectedAct} 幕，提交的是第 ${s.act} 幕`, `Expected act ${expectedAct}, got act ${s.act}`));
  }
  const second = e.kind === 'pair' ? 'pet_b' : 'npc';
  const allowed = new Set(['pet_a', second]);
  const bad = s.dialogue.filter((d) => !allowed.has(d.speaker));
  if (bad.length) errors.push(errMsg(lang, `speaker 只能是 pet_a 或 ${second}`, `speaker must be pet_a or ${second}`));
  for (const who of allowed) {
    if (s.dialogue.filter((d) => d.speaker === who).length < 2) {
      errors.push(errMsg(lang, `${who} 至少要说 2 句`, `${who} must have at least 2 dialogue lines`));
    }
  }
  if (lang === 'en') {
    const totalWords = s.dialogue.reduce((n, d) => n + wordCount(d.text), 0);
    if (totalWords < 65) errors.push(`Act ${expectedAct} dialogue is too short (${totalWords} words, need at least 65)`);
    if (wordCount(s.setting) < 18) errors.push(`Act ${expectedAct} setting is too short (need at least 18 words)`);
  } else {
    const total = s.dialogue.reduce((n, d) => n + charLen(d.text), 0);
    if (total < 150) errors.push(`第 ${expectedAct} 幕对话太少（台词总共 ${total} 字，至少 150 字）`);
    if (charLen(s.setting) < 40) errors.push(`第 ${expectedAct} 幕 setting 太短（至少 40 字）`);
  }
  const settingHit = bannedIn(s.setting, lang);
  if (settingHit) errors.push(errMsg(lang, `环境描写里出现了禁用 AI 腔“${settingHit}”`, `Setting contains banned AI cliché "${settingHit}"`));
  for (const d of s.dialogue) {
    const hit = bannedIn(d.text, lang) ?? (d.inner_thought ? bannedIn(d.inner_thought, lang) : null);
    if (hit) errors.push(errMsg(lang, `台词或内心 OS 里出现了禁用 AI 腔“${hit}”`, `Dialogue/thought contains banned AI cliché "${hit}"`));
  }
}

function checkScene(s: SceneOutput, ctx: StageContext, part: string, errors: string[]): SceneOutput {
  checkSceneBody(s, ctx, Number(part), errors);
  return s;
}

function checkDiaryBody(d: DiaryOutput, ctx: StageContext, side: 'pet_a' | 'pet_b', deps: ValidateDeps, errors: string[]) {
  const e = ctx.encounter;
  const lang = ctx.lang;
  if (d.pet !== side) {
    errors.push(errMsg(lang, `这个任务要写 ${side} 的日记，提交的是 ${d.pet}`, `Expected diary for ${side}, got ${d.pet}`));
  }
  if (lang === 'en') {
    const words = wordCount(d.diary);
    if (words < 130) errors.push(`Diary is too short (${words} words, need at least 130 words)`);
    if (charLen(d.hook) > 130) errors.push('hook is too long (max 130 characters)');
  } else {
    const len = charLen(d.diary);
    if (len < 300) errors.push(`日记太短（${len} 字，至少 300 字）`);
    if (charLen(d.hook) > 48) errors.push('hook 太长（不超过 48 字）');
  }
  const other = e.kind === 'pair' ? (side === 'pet_a' ? e.pet_b!.name : e.pet_a.name) : (e.npc?.name ?? '');
  if (other && !mentions(d.diary, other, lang)) {
    errors.push(errMsg(lang, `日记里没有提到 ${other}`, `Diary must mention ${other}`));
  }
  const hit = bannedIn(d.diary, lang) ?? bannedIn(d.owner_only_os, lang) ?? bannedIn(d.hook, lang);
  if (hit) errors.push(errMsg(lang, `日记里出现了禁用 AI 腔“${hit}”`, `Diary contains banned AI cliché "${hit}"`));
  for (const old of deps.recentDiaries()) {
    if (similarity(old, d.diary) > deps.dedupeThreshold) {
      errors.push(errMsg(lang, '日记和历史日记过于相似，疑似模板化输出', 'Diary is too similar to a previous diary'));
      break;
    }
  }
}

function checkDiary(d: DiaryOutput, ctx: StageContext, part: string, deps: ValidateDeps, errors: string[]): DiaryOutput {
  checkDiaryBody(d, ctx, part as 'pet_a' | 'pet_b', deps, errors);
  return d;
}

function checkPolish(p: PolishOutput, ctx: StageContext, part: string, deps: ValidateDeps, errors: string[]): PolishOutput {
  const lang = ctx.lang;
  if (part === 'scenes') {
    if (p.target !== 'scenes') {
      errors.push(errMsg(lang, '本单润色目标为 scenes，target 必须填 "scenes"', 'Expected target="scenes"'));
      return p;
    }
    const expectedCount = ctx.draft_scenes?.length ?? ctx.outline?.acts.length ?? 0;
    if (expectedCount && p.scenes.length !== expectedCount) {
      errors.push(errMsg(lang, `润色后的幕数（${p.scenes.length}）必须和初稿（${expectedCount}）一致`, `Expected ${expectedCount} polished scenes, got ${p.scenes.length}`));
    }
    p.scenes.sort((a, b) => a.act - b.act);
    p.scenes.forEach((s, i) => checkSceneBody(s, ctx, i + 1, errors));
    return p;
  }
  if (p.target !== 'diary') {
    errors.push(errMsg(lang, '本单润色目标为日记，target 必须填 "diary"', 'Expected target="diary"'));
    return p;
  }
  checkDiaryBody(p.diary, ctx, part as 'pet_a' | 'pet_b', deps, errors);
  return p;
}

function checkSecret(s: SecretOutput, ctx: StageContext, errors: string[]): SecretOutput {
  const e = ctx.encounter;
  const src = secretSources(e);
  for (const key of ['for_pet_a', 'for_pet_b'] as const) {
    const source = src[key];
    const got = s[key];
    if (!source) { s[key] = null; continue; }
    const targetLang: Lang = key === 'for_pet_a' ? e.pet_a.lang : (e.pet_b?.lang ?? e.lang);
    if (!got) { errors.push(errMsg(targetLang, `缺少 ${key}`, `Missing ${key}`)); continue; }
    if (got.source_secret_id !== source.secret_id) {
      errors.push(errMsg(targetLang, `${key}.source_secret_id 应为 ${source.secret_id}`, `${key}.source_secret_id must be ${source.secret_id}`));
    }
    if (got.text.trim().toLowerCase() === source.text.trim().toLowerCase()) {
      errors.push(errMsg(targetLang, `${key} 照搬了原句，必须变异`, `${key} copied the source verbatim; must mutate`));
    } else if (similarity(got.text, source.text) > 0.85) {
      errors.push(errMsg(targetLang, `${key} 和原句太像了，改动不够`, `${key} is too close to the original rumor`));
    }
    const crossScript = isMostlyLatin(source.text) !== (targetLang === 'en');
    const inSource = targetLang === 'en'
      ? source.text.toLowerCase().includes(got.clue_word.toLowerCase())
      : source.text.includes(got.clue_word);
    const inMutated = targetLang === 'en'
      ? got.text.toLowerCase().includes(got.clue_word.toLowerCase())
      : got.text.includes(got.clue_word);
    if (!crossScript && !inSource) {
      errors.push(errMsg(targetLang, `${key}.clue_word “${got.clue_word}” 必须是原句里的词`, `${key}.clue_word "${got.clue_word}" must appear in the source rumor`));
    }
    if (!inMutated) {
      errors.push(errMsg(targetLang, `${key} 变异后的句子里必须保留线索词“${got.clue_word}”`, `${key} mutated text must contain clue_word "${got.clue_word}"`));
    }
    const maxLen = targetLang === 'en' ? 260 : 120;
    if (charLen(got.text) > maxLen) {
      errors.push(errMsg(targetLang, `${key} 太长（不超过 ${maxLen} 字）`, `${key} is too long (max ${maxLen} chars)`));
    }
  }
  return s;
}

function checkLore(l: LoreOutput, ctx: StageContext, errors: string[]): LoreOutput {
  const e = ctx.encounter;
  const o = ctx.outline!;
  const lang = ctx.lang;
  const expected = new Set<string>();
  if (e.kind === 'pair' && o.trade?.happened) {
    if (o.trade.a_gives_item_id) expected.add(o.trade.a_gives_item_id);
    if (o.trade.b_gives_item_id) expected.add(o.trade.b_gives_item_id);
  }
  if (e.kind === 'solo' && o.find?.item_id) expected.add(o.find.item_id);
  if (e.kind === 'solo' && o.find?.wild_item) expected.add('wild');
  const got = new Set(l.item_lore.map((x) => x.item_id));
  for (const id of expected) if (!got.has(id)) errors.push(errMsg(lang, `缺少物品 ${id} 的传说`, `Missing item_lore for ${id}`));
  for (const id of got) if (!expected.has(id)) errors.push(errMsg(lang, `物品 ${id} 这次没有易手，不需要写传说`, `Item ${id} did not change hands`));
  const maxLoreLen = lang === 'en' ? 75 : 24;
  for (const x of l.item_lore) {
    if (charLen(x.new_lore) > maxLoreLen) {
      errors.push(errMsg(lang, `${x.item_id} 的 new_lore 太长（不超过 ${maxLoreLen} 字）`, `${x.item_id} new_lore too long (max ${maxLoreLen} chars)`));
    }
    const hit = bannedIn(x.item_voice, lang);
    if (hit) errors.push(errMsg(lang, `物品自述出现了禁用 AI 腔“${hit}”`, `item_voice contains banned AI cliché "${hit}"`));
  }

  const second = e.kind === 'pair' ? 'pet_b' : 'npc';
  const actors = new Set<string>([
    'pet_a', second, 'wild',
    ...e.pet_a.items.map((i) => i.item_id),
    ...(e.pet_b?.items ?? []).map((i) => i.item_id),
    ...e.finds.map((i) => i.item_id),
  ]);
  const badActors = new Set<string>();
  for (const s of l.playback.steps) {
    if (!actors.has(s.actor)) badActors.add(s.actor);
    if (s.t > l.playback.duration_sec) errors.push(errMsg(lang, `播放脚本第 ${s.t} 秒超出了总时长`, `Playback step at t=${s.t} exceeds duration_sec`));
    if (s.do === 'say' && !s.text) errors.push(errMsg(lang, 'say 步骤必须有 text', 'say step requires text'));
    if (s.do === 'emote' && !s.emote) errors.push(errMsg(lang, 'emote 步骤必须有 emote', 'emote step requires emote'));
  }
  if (badActors.size) errors.push(errMsg(lang, `播放脚本里有不存在的角色：${[...badActors].join('、')}`, `Unknown actors in playback: ${[...badActors].join(', ')}`));
  l.playback.steps.sort((a, b) => a.t - b.t);
  return l;
}

function checkReview(r: ReviewOutput, ctx: StageContext, errors: string[]): ReviewOutput {
  const lang = ctx.lang;
  if (r.verdict === 'pass') { r.rewrite = []; return r; }
  if (r.rewrite.length === 0) errors.push(errMsg(lang, 'verdict 为 rewrite 时必须列出要打回的稿件', 'verdict="rewrite" requires at least one rewrite item'));
  const subs = ctx.submissions ?? [];
  const actCount = ctx.outline?.acts.length ?? 0;
  const validSides = ctx.encounter.kind === 'pair' ? new Set(['pet_a', 'pet_b']) : new Set(['pet_a']);
  for (const t of r.rewrite) {
    const direct = subs.some((s) => s.stage === t.stage && (!t.part || s.part === t.part));
    const validScene = t.stage === 'scene' && (!t.part || (Number(t.part) >= 1 && Number(t.part) <= actCount));
    const validDiary = t.stage === 'diary' && (!t.part || validSides.has(t.part));
    if (!direct && !validScene && !validDiary) {
      errors.push(errMsg(lang, `没有可以打回的稿件 ${t.stage}${t.part ? `#${t.part}` : ''}`, `No submission matches ${t.stage}${t.part ? `#${t.part}` : ''}`));
    }
  }
  return r;
}

function checkMemory(m: MemoryOutput, ctx: StageContext, errors: string[]): MemoryOutput {
  const e = ctx.encounter;
  const lang = ctx.lang;
  if (e.kind === 'pair') {
    if (!m.memories.pet_b) errors.push(errMsg(lang, '结伴奇遇需要 pet_b 的记忆', 'Pair encounter requires memories.pet_b'));
    if (!m.relationship_suggestion) errors.push(errMsg(lang, '结伴奇遇需要 relationship_suggestion', 'Pair encounter requires relationship_suggestion'));
  } else {
    delete m.memories.pet_b;
    delete m.relationship_suggestion;
  }
  for (const [side, list] of [['pet_a', m.memories.pet_a], ['pet_b', m.memories.pet_b ?? []]] as const) {
    const petLang = side === 'pet_a' ? e.pet_a.lang : (e.pet_b?.lang ?? lang);
    const maxLen = petLang === 'en' ? 220 : 95;
    for (const mem of list) {
      if (charLen(mem.text) > maxLen) {
        errors.push(errMsg(lang, `${side} 的单条记忆太长（不超过 ${maxLen} 字）`, `${side} memory too long (max ${maxLen} chars)`));
      }
    }
  }
  if (e.sequel_hook && e.sequel_hook.arc_step >= 2) {
    m.sequel_clue = null;
    delete m.sequel_clue_b;
  } else if (e.kind === 'solo' || e.guest_mode) {
    if (m.sequel_clue) m.sequel_clue.friend_cue = null;
    delete m.sequel_clue_b;
  } else if (!e.bilingual_mode) {
    delete m.sequel_clue_b;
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
      errors: parsed.error.issues.slice(0, 10).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
    };
  }
  const errors: string[] = [];
  let output: unknown;
  switch (stage) {
    case 'outline': output = checkOutline(parsed.data as OutlineOutput, ctx, errors); break;
    case 'outline_pick': output = checkOutlinePick(parsed.data as OutlinePickOutput, ctx, errors); break;
    case 'scene': output = checkScene(parsed.data as SceneOutput, ctx, part, errors); break;
    case 'diary': output = checkDiary(parsed.data as DiaryOutput, ctx, part, deps, errors); break;
    case 'polish': output = checkPolish(parsed.data as PolishOutput, ctx, part, deps, errors); break;
    case 'secret': output = checkSecret(parsed.data as SecretOutput, ctx, errors); break;
    case 'lore': output = checkLore(parsed.data as LoreOutput, ctx, errors); break;
    case 'review': output = checkReview(parsed.data as ReviewOutput, ctx, errors); break;
    case 'memory': output = checkMemory(parsed.data as MemoryOutput, ctx, errors); break;
  }
  const blocked = deps.findBlocked(output);
  if (blocked) errors.push(errMsg(ctx.lang, '内容命中了过滤词', 'Content matched a blocked word'));
  // 稿子会被写进后续工序的 Prompt，不能夹带伪造的素材分隔标记或不可见字符
  const texts = allStrings(output);
  if (texts.some((t) => MATERIAL_MARKERS.some((m) => t.includes(m)))) {
    errors.push(errMsg(ctx.lang, '不要在稿子里写【素材开始】【素材结束】这类分隔标记', 'Do not include material boundary markers in output'));
  }
  if (texts.some(hasInvisible)) {
    errors.push(errMsg(ctx.lang, '稿子里有零宽字符或控制字符，请去掉', 'Output contains invisible or control characters'));
  }
  return errors.length ? { ok: false, errors } : { ok: true, output };
}
