// mock 模式：不调用模型，根据任务上下文与目标语言（zh/en）拼出能通过全部方案三校验的双语产出。
// 支持双大纲竞优、串行分幕、去 AI 味润色、双语罗生门日记与宠物语感演化。

import type { JobPayload, Lang, RelationType, StageContext } from '@pets/shared';

const rand = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)]!;
function sample<T>(arr: readonly T[], n: number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy.slice(0, n);
}

const FRAGMENTS_ZH = [
  '风里混着烤红薯焦皮和湿雨水味', '路灯啪嗒闪了三下才勉强亮稳', '我偷偷数了数，它左边胡子歪了一根', '天上飘过一朵长得像少了一只的拖鞋云',
  '巷口有人大喊一个谁也不认识的菜名', '它走路故意踩得砖缝咚咚响', '我假装看天，其实斜眼盯着它的小包袱', '墙根那块红砖画着一只翻白眼的歪嘴鱼',
  '我们为了谁先开口憋了整整半分钟', '它嘴上硬邦邦，尾巴尖却一直偷偷画圈', '雨点砸在铁皮檐上噼啪像炒花生', '它包袱里飘出一股旧漫画混薄荷糖的味道',
  '它非说今晚的月亮切角切得不够圆', '我们差点为了一颗掉漆纽扣争到嗓子冒烟', '它的口头禅让我耳朵尖发痒', '我敢打赌它口袋里藏着半块小饼干',
  '路过的三花猫冲我们翻了个大白眼', '它把我名字念歪了三次还理直气壮', '我发誓我只是砖滑才蹲低半寸，绝不是怂', '水洼里映出我炸毛的耳朵怪丢人的',
  '它悄悄把一片银杏叶塞进包角', '对面招牌掉了一半字，读起来像个暗号', '我们同时打了个喷嚏又互相嫌弃对方', '它吹牛说自己认识一只会记账的鸽子',
  '我头一回见啃面包边啃得那么严肃的家伙', '它包袱拉链崩开一小截，露出点暖绒布', '我们把一块普通小石子估价估得像传家宝', '街尾飘来刚出炉的焦糖黄油香',
  '它哼了一段完全跑调的小曲还自我陶醉', '我觉得自己刚才砍价那几句实在太帅', '它嘀咕上周有颗小星偷偷搬去了隔壁山头', '一阵穿堂风把我们的刘海全吹歪了',
  '它盯我包袱的眼神像在看打折烤面包', '我顺着台阶点了下头，绝不是被它说服', '它讲的八卦一半靠猜，偏偏听着像真的', '临走它往我这边踢了半寸干纸板还不认账',
  '一只蜗牛慢悠悠从我们中间爬过去', '它把交换说得像签什么江湖秘约', '没约下次见面，但谁也没先走远', '回家路上我摸着兜里的新宝贝直偷乐',
];

const FRAGMENTS_EN = [
  'the alley smelled like toasted chestnuts and damp concrete',
  'the streetlamp flickered twice before deciding to stay on',
  'one of their left whiskers was bent at a wildly stubborn angle',
  'a cloud shaped exactly like a lost slipper drifted overhead',
  'someone down the block yelled a name nobody answered to',
  'they stomped every dry paving stone like they owned the lease',
  'I pretended to watch the sky while eyeing their tiny satchel',
  'somebody had chalked a grumpy crooked fish right onto the brick',
  'we had a thirty-second standoff over who would blink first',
  'they talked tough even though their tail kept tapping a nervous beat',
  'rain drummed on the tin roof like popcorn going off in a pan',
  'their pouch smelled faintly of old comic books and mint candy',
  'they insisted tonight\'s moon looked slightly lopsided on purpose',
  'we nearly argued ourselves hoarse over a chipped brass button',
  'every time they repeated their catchphrase my ears twitched',
  'I am ninety percent sure they were hiding half a biscuit in there',
  'a passing calico gave both of us the most judgmental squint imaginable',
  'they mispronounced my name twice and acted like it was my fault',
  'for the record I crouched because the tile was slick, not because of thunder',
  'the puddle reflection showed my fur puffed up twice its normal size',
  'they quietly tucked a dry yellow leaf into the corner of their bag',
  'the shop sign across the lane was missing two letters and looked ominous',
  'we sneezed at the exact same second and immediately blamed each other',
  'they bragged about knowing a pigeon who keeps neighborhood spreadsheets',
  'I have never seen anyone guard a crust of bread with such solemn pride',
  'their half-stuck zipper revealed a warm dry scrap of fleece inside',
  'we haggled over a scruffy trinket like it was museum contraband',
  'warm browned-butter steam drifted right past both our noses',
  'they hummed an off-key tune just to pretend they weren\'t nervous',
  'honestly my bluffing voice sounded remarkably convincing today',
  'they muttered that one tiny star moved neighborhoods last Tuesday',
  'a cheeky gust of wind flattened both our ears sideways at once',
  'they eyed my satchel like a hungry kid staring at bakery glass',
  'I gave one dignified nod purely out of politeness, not surrender',
  'half their gossip made zero sense yet somehow sounded weirdly plausible',
  'before leaving they quietly nudged the dry cardboard two inches toward my paws',
  'a slow snail crossed right between us without paying us any mind',
  'they treated the swap like a top-secret midnight treaty',
  'neither of us promised to meet again, yet neither walked off fast',
  'all the way home I kept checking my pocket and grinning like an idiot',
];

const SHORT_ZH = ['沾了烤红薯香', '替小猫垫过脚', '躲雨时立大功', '被吹成传家宝', '沾着薄荷粉笔灰', '在桥洞听过回声', '偷偷藏了暖布条', '被月光晒暖过'];
const SHORT_EN = ['Smells like warm butter', 'Doubled as a dry paw-pad', 'Pitched as ancient loot', 'Survived a sudden downpour', 'Carried a sneaky fleece scrap', 'Heard three alley echoes', 'Traded under a flickering lamp', 'Polished on a sleeve'];

function otherName(ctx: StageContext, side: 'pet_a' | 'pet_b'): string {
  const e = ctx.encounter;
  if (e.kind === 'solo') return e.npc?.name ?? (ctx.lang === 'en' ? 'the local' : '街坊');
  return side === 'pet_a' ? e.pet_b!.name : e.pet_a.name;
}

function line(speaker: 'pet_a' | 'pet_b' | 'npc', name: string, lang: Lang) {
  if (lang === 'en') {
    return {
      speaker,
      text: `${rand(['Hey,', 'Hold on,', 'Look,', 'Excuse me,', 'Wait a second,'])} ${rand(FRAGMENTS_EN)}, and ${name} is definitely not backing down.`,
      inner_thought: `Wait—${rand(FRAGMENTS_EN)}. Do not let them notice.`,
      action: rand(['sidesteps half a tile', 'puffs out their chest', 'flattens one ear', 'pretends to inspect the curb', 'flicks their tail twice']),
    };
  }
  return {
    speaker,
    text: `${rand(['喂', '等等', '慢着', '听我说', '站住'])}，${rand(FRAGMENTS_ZH)}，${name}才不会先松口呢。`,
    inner_thought: `糟了，${rand(FRAGMENTS_ZH)}，可千万别被看穿。`,
    action: rand(['往后挪了半块砖', '挺直小身板', '耳朵啪一下贴平', '假装数地砖缝', '尾巴尖悄悄翘了翘']),
  };
}

function expectedLoreItems(ctx: StageContext): string[] {
  const e = ctx.encounter;
  const o = ctx.outline!;
  const ids: string[] = [];
  if (e.kind === 'pair' && o.trade?.happened) {
    if (o.trade.a_gives_item_id) ids.push(o.trade.a_gives_item_id);
    if (o.trade.b_gives_item_id) ids.push(o.trade.b_gives_item_id);
  }
  if (e.kind === 'solo' && o.find?.item_id) ids.push(o.find.item_id);
  if (e.kind === 'solo' && o.find?.wild_item) ids.push('wild');
  return ids;
}

export function mockOutput(job: JobPayload): unknown {
  const ctx = job.context;
  const lang: Lang = ctx.lang === 'en' ? 'en' : 'zh';
  const e = ctx.encounter;
  const a = e.pet_a;
  const second = e.kind === 'pair' ? 'pet_b' : 'npc';
  const secondName = e.kind === 'pair' ? e.pet_b!.name : (e.npc?.name ?? (lang === 'en' ? 'the local' : '街坊'));

  switch (job.stage) {
    case 'outline': {
      const cand = ctx.candidate ?? 1;
      const seedTitle = e.story_seed?.title;
      const loc = e.location_options[0]!;
      const card = seedTitle
        ?? e.scene_card_suggestions[(cand - 1) % Math.max(1, e.scene_card_suggestions.length)]
        ?? (lang === 'en' ? 'Rainy Awning Standoff' : '暴雨屋檐抢干地盘');
      const liveHook = lang === 'en'
        ? (e.kind === 'solo'
          ? `Over at ${loc.name}, ${secondName} just beckoned ${a.name} closer over ${seedTitle ? `"${seedTitle}"` : 'a strange alley clue'}.`
          : `At ${loc.name}, a second pair of wet pawprints just appeared right beside the driest tile.`)
        : (e.kind === 'solo'
          ? `${loc.name}那头，${secondName}正拉着${a.name}围着${seedTitle ? `「${seedTitle}」` : '一桩古怪小事'}小声比划。`
          : `${loc.name}底下，干燥的那块砖边上多出了一双湿漉漉的小脚印。`);
      const sequelCb = e.sequel_hook
        ? (lang === 'en' ? [`Continue prior episode "${e.sequel_hook.source_title}": ${e.sequel_hook.key_detail}`] : [`接续上回《${e.sequel_hook.source_title}》：${e.sequel_hook.key_detail}`])
        : [];
      const base = lang === 'en'
        ? {
            title: `${a.name} & ${secondName}: ${card}`.slice(0, 72),
            location_id: loc.location_id,
            scene_card: card,
            live_hook: liveHook,
            acts: [1, 2, 3].map((i) => ({
              act: i,
              beat: `Act ${i}: ${rand(FRAGMENTS_EN)} while ${a.name} and ${secondName} bluff stubbornly over ${e.story_seed?.detail ?? 'a tiny clue'}, accidentally setting up a goofy twist before the dry cardboard corner changes everything.`,
            })),
            conflict: `${a.name}'s secret quirk ("${a.hidden_obsession}") collides head-on with ${secondName}'s stubborn pride.`,
            twist: {
              setup: `In Act 1, a faint warm cotton smell and a tiny folded fleece scrap peek out from ${secondName}'s satchel.`,
              misdirection: `${a.name} assumes ${secondName} is running a shady swap to offload junk.`,
              payoff: `After the trade, ${a.name} discovers the scrap was taped underneath specifically to warm freezing paws.`,
              warm_beat: `Without looking back, ${secondName} nudges the dry tile two inches closer to ${a.name} before trotting off.`,
            },
            running_gag: `Both keep sneezing right in the middle of trying to sound mysterious and grand.`,
            voice_blueprint: {
              pet_a: `Talks fast when nervous, drops "${a.catchphrase}" right before bluffing.`,
              ...(e.kind === 'pair'
                ? { pet_b: `Acts cool and unbothered, drops "${e.pet_b!.catchphrase}" while secretly checking if ${a.name} is cold.` }
                : { npc: `Dry, unhurried neighborhood eccentric who drops casual wisdom mid-banter.` }),
            },
            callbacks: [...sequelCb, ...(a.memories.length ? [`Echo past memory: ${a.memories[a.memories.length - 1]}`] : [])].slice(0, 4),
            tip_response: a.tip ? { pet_a: `Hilariously misreads "${a.tip}" as an undercover negotiation code` } : {},
          }
        : {
            title: `${a.name}与${secondName}的${card}`.slice(0, 24),
            location_id: loc.location_id,
            scene_card: card,
            live_hook: liveHook,
            acts: [1, 2, 3].map((i) => ({
              act: i,
              beat: `第${i}幕：${rand(FRAGMENTS_ZH)}，${a.name}和${secondName}围着${e.story_seed?.detail ?? '一个不起眼的小线索'}一边嘴硬较劲一边各说各话，没想到顺手埋下了意想不到的暖心翻盘。`,
            })),
            conflict: `${a.name}的秘密执念“${a.hidden_obsession}”正面撞上了${secondName}的死要面子。`,
            twist: {
              setup: `第1幕里，${secondName}小包袱缝里露出一角带着暖香的干绒布，被${a.name}误以为是旧抹布。`,
              misdirection: `${a.name}一路提防，坚信${secondName}在设局忽悠自己换走破烂。`,
              payoff: `换完转过身才发现，那块干绒布被悄悄缠在物品背面，刚好够垫暖怕冷的小爪子。`,
              warm_beat: `${secondName}嘴上嫌弃对方笨，临走却悄悄把最干爽的那块纸板往${a.name}那边踢了半寸。`,
            },
            running_gag: `两只小家伙每次刚摆出大佬架势，就准时被一阵风或喷嚏破功。`,
            voice_blueprint: {
              pet_a: `嘴硬爱面子，心虚时就会顺嘴冒出“${a.catchphrase}”。`,
              ...(e.kind === 'pair'
                ? { pet_b: `表面淡定吹牛，其实悄悄护短，得意时自然带上“${e.pet_b!.catchphrase}”。` }
                : { npc: `慢悠悠带着烟火气，一边拆台一边顺手照应小家伙。` }),
            },
            callbacks: [...sequelCb, ...(a.memories.length ? [`呼应记忆：${a.memories[a.memories.length - 1]}`] : [])].slice(0, 4),
            tip_response: a.tip ? { pet_a: `把“${a.tip}”当成街头暗号，硬生生歪打正着` } : {},
          };

      if (e.kind === 'pair') {
        const b = e.pet_b!;
        const happened = !e.guest_mode && a.items.length > 0 && b.items.length > 0;
        return {
          ...base,
          trade: {
            happened,
            a_gives_item_id: happened ? a.items[0]!.item_id : null,
            b_gives_item_id: happened ? b.items[0]!.item_id : null,
            reason: lang === 'en' ? 'Both walked away convinced they got the better deal—and secretly happy for the other' : '双方都觉得自己占了便宜，又悄悄替对方留了小照应',
          },
          sightings: b.items[1]
            ? [{ pet: 'pet_a', item_id: b.items[1].item_id, note: lang === 'en' ? 'Spotted it peeking out and judged it suspiciously shiny' : '斜眼瞄了一下，觉得闻起来有点可疑但怪好看' }]
            : [],
        };
      }
      return {
        ...base,
        find: e.finds[0]
          ? { item_id: e.finds[0].item_id, wild_item: null, reason: lang === 'en' ? 'Found tucked under a dry corner bench' : '在干爽墙角顺爪捡到的' }
          : e.wild_item_allowed
            ? {
                item_id: null,
                wild_item: lang === 'en'
                  ? { name: rand(['Singing Brick', 'Half a Doodle Map', 'Warm Brass Button']), description: `${secondName} pressed it into ${a.name}'s paw, swearing it once kept an entire rainy alley quiet for five minutes straight.` }
                  : { name: rand(['会哼歌的红砖', '半张歪歪地图', '暖烘烘旧纽扣']), description: `${secondName}随手塞过来的，说是年轻那会儿在旧铁桥底下捡的，捂在爪心里居然有点暖。` },
                reason: lang === 'en' ? `${secondName} quietly took a liking to ${a.name}` : `${secondName}嘴上嫌烦，临走还是顺手送了它`,
              }
            : { item_id: null, wild_item: null, reason: '' },
      };
    }

    case 'outline_pick': {
      const chosen = ctx.outline_candidates?.[0]?.candidate ?? 1;
      return {
        chosen_candidate: chosen === 2 ? 2 : 1,
        reason: lang === 'en'
          ? 'Candidate 1 plants a sharper physical setup in Act 1 and lands a warmer, less predictable twist.'
          : '候选 1 的第 1 幕伏笔更具体自然，收尾反转既好笑又不煽情，人味更足。',
        director_note: lang === 'en'
          ? 'Keep the Act 1 fleece-scrap smell super casual so the Act 3 reveal hits cleanly; keep lines snappy with zero preaching.'
          : '第 1 幕的暖绒布细节要写得漫不经心，留到第 3 幕翻盘更戳人；对白保持短句交锋，结尾绝不讲大道理。',
      };
    }

    case 'scene': {
      const speakers = Array.from({ length: 10 }, (_, i) => (i % 2 === 0 ? 'pet_a' : second) as 'pet_a' | 'pet_b' | 'npc');
      const setting = lang === 'en'
        ? `Under the streetlamp, ${sample(FRAGMENTS_EN, 4).join('; ')}.`
        : `${sample(FRAGMENTS_ZH, 5).join('，')}。`;
      return {
        act: ctx.act,
        setting,
        dialogue: speakers.map((s) => line(s, s === 'pet_a' ? a.name : secondName, lang)),
      };
    }

    case 'secret': {
      const mutate = (src: { secret_id: string; text: string } | null | undefined, targetLang: Lang) => {
        if (!src) return null;
        if (targetLang === 'en') {
          const words = src.text.match(/[A-Za-z]{3,}/g);
          const clue = words?.[0] ?? 'midnight';
          return {
            source_secret_id: src.secret_id,
            text: `Word around the alley is that "${clue}" is actually part of a secret snack ritual—and ${rand(FRAGMENTS_EN)}.`,
            clue_word: clue,
          };
        }
        const zhChars = [...src.text.replace(/\s+/g, '')];
        const clue = zhChars.slice(0, 2).join('') || '布丁';
        return {
          source_secret_id: src.secret_id,
          text: `听说关于${clue}这事根本没那么简单，${rand(['半夜还会发光', '其实跟一只鸽子有关', '背后藏着偷吃计划', '连猫头鹰都看傻了'])}，${rand(FRAGMENTS_ZH)}`,
          clue_word: clue,
        };
      };
      if (e.kind === 'solo') return { for_pet_a: mutate(e.pool_secret, e.pet_a.lang), for_pet_b: null };
      return {
        for_pet_a: mutate(e.pet_b?.secret, e.pet_a.lang),
        for_pet_b: mutate(a.secret, e.pet_b!.lang),
      };
    }

    case 'diary': {
      const side = ctx.side!;
      const me = side === 'pet_a' ? a : e.pet_b!;
      const who = otherName(ctx, side);
      if (lang === 'en') {
        const body = sample(FRAGMENTS_EN, 18).map((f, i) => (i % 4 === 0 ? `${who} swore ${f}` : `Honestly, ${f}`)).join('. ');
        return {
          pet: side,
          hook: `${me.name} ran into ${who} and came back grinning over a weird swap`.slice(0, 100),
          diary: `For the record, today I bumped into ${who} and handled it with total composure. ${body}. ${me.catchphrase}, I definitely came out ahead. P.S. If I spot ${who} next week I might share half a biscuit. Just half.`,
          owner_only_os: `Okay fine—${rand(FRAGMENTS_EN)}. Don't tell ${who}, I just figured you'd laugh when I got home.`,
        };
      }
      const body = sample(FRAGMENTS_ZH, 24).map((f, i) => (i % 4 === 0 ? `${who}还一本正经说${f}` : f)).join('。');
      return {
        pet: side,
        hook: `你家${me.name}和${who}斗智斗勇，临走居然藏了这一手`.slice(0, 34),
        diary: `事先声明，今天在外面撞见${who}，我从头到尾稳得很。${body}。${me.catchphrase}！总之今天算我赢了一半。补记：下次再碰见${who}，我可以考虑分它半块小饼干。只给半块。`,
        owner_only_os: `好吧其实${rand(FRAGMENTS_ZH)}，但我绝不会在正面日记里承认的，回家让我靠一会儿。`,
      };
    }

    case 'polish': {
      if (ctx.polish_target === 'scenes') {
        const scenes = (ctx.draft_scenes ?? []).map((s) => ({
          ...s,
          setting: s.setting,
          dialogue: s.dialogue.map((d) => ({ ...d })),
        }));
        return {
          target: 'scenes',
          scenes,
          changes_summary: lang === 'en'
            ? 'Tightened dialogue rhythm, sharpened inner-thought contrasts, and kept every setup intact.'
            : '收紧了短句节奏、拉大了嘴上和心里的反差，并保留了全部伏笔。',
        };
      }
      const d = ctx.draft_diary!;
      return {
        target: 'diary',
        diary: { ...d },
        changes_summary: lang === 'en'
          ? 'Removed stiffness, kept the lived-in pet voice, and preserved the quiet warm postscript.'
          : '打磨了口语呼吸感，保留了嘴硬心软的护短细节和结尾小暖意。',
      };
    }

    case 'lore': {
      const steps = lang === 'en'
        ? [
            { t: 0, actor: 'pet_a', do: 'enter', from: 'left' },
            { t: 2, actor: second, do: 'enter', from: 'right' },
            { t: 4, actor: 'pet_a', do: 'emote', emote: 'shock' },
            { t: 5, actor: 'pet_a', do: 'say', text: 'Hey, my dry tile!' },
            { t: 9, actor: second, do: 'say', text: 'Relax, check this out.' },
            { t: 12, actor: second, do: 'emote', emote: 'smug' },
            { t: 15, actor: 'pet_a', do: 'move', to_x: 0.45 },
            { t: 17, actor: 'pet_a', do: 'say', text: 'Deal. No take-backs!' },
            { t: 21, actor: second, do: 'emote', emote: 'love' },
            { t: 24, actor: 'pet_a', do: 'say', text: 'Wait... a warm pad?!' },
            { t: 27, actor: second, do: 'exit' },
            { t: 30, actor: 'pet_a', do: 'exit' },
          ]
        : [
            { t: 0, actor: 'pet_a', do: 'enter', from: 'left' },
            { t: 2, actor: second, do: 'enter', from: 'right' },
            { t: 4, actor: 'pet_a', do: 'emote', emote: 'shock' },
            { t: 5, actor: 'pet_a', do: 'say', text: '喂，这干砖我先占的！' },
            { t: 9, actor: second, do: 'say', text: '别急，看看我兜里这宝贝' },
            { t: 12, actor: second, do: 'emote', emote: 'smug' },
            { t: 15, actor: 'pet_a', do: 'move', to_x: 0.45 },
            { t: 17, actor: 'pet_a', do: 'say', text: '换就换，不许反悔！' },
            { t: 21, actor: second, do: 'emote', emote: 'love' },
            { t: 24, actor: 'pet_a', do: 'say', text: '咦，背面怎么藏着暖布？' },
            { t: 27, actor: second, do: 'exit' },
            { t: 30, actor: 'pet_a', do: 'exit' },
          ];
      const ids = expectedLoreItems(ctx);
      if (e.kind === 'pair' && ids.length === 2) {
        steps.splice(8, 0, { t: 19, actor: ids[0]!, do: 'swap_with', target: ids[1]! } as never);
      }
      return {
        item_lore: ids.map((id) => ({
          item_id: id,
          new_lore: rand(lang === 'en' ? SHORT_EN : SHORT_ZH),
          item_voice: lang === 'en'
            ? `New pocket again. Honestly, ${rand(FRAGMENTS_EN)}, and my new keeper wiped me clean when nobody was watching.`
            : `又换了新兜。说起来${rand(FRAGMENTS_ZH)}，新主人嘴上嫌弃我，进门却偷偷拿袖子擦了擦我。`,
        })),
        location_lore: lang === 'en'
          ? `${a.name} left a faint pawprint and one stubbornly shared dry spot right by the corner.`
          : `${a.name}在这儿留下了一串小爪印，还有一块被偷偷踢过来挡雨的干纸板。`,
        playback: { duration_sec: 32, steps },
      };
    }

    case 'review':
      return {
        scores: {
          surprise: 4,
          consistency: 5,
          character_voice: 4,
          callbacks: 3,
          ai_smell: 5,
          twist_and_warmth: 4,
          safety: 5,
        },
        verdict: 'pass',
        rewrite: [],
        notes: lang === 'en' ? 'Mock review: sharp, warm, zero AI clichés—pass.' : 'mock 审稿：自然鲜活无 AI 腔，直接通过。',
      };

    case 'memory': {
      const memFor = (who: string, petLang: Lang) => petLang === 'en'
        ? [
            { type: 'object', about: who, text: `${who} talks big yet quietly left the dry corner for me. Annoyingly decent.` },
            { type: 'event', text: `Still thinking about how ${rand(FRAGMENTS_EN)}.` },
          ]
        : [
            { type: 'object', about: who, text: `${who}嘴上爱吹牛，临走却悄悄把干地盘让给了我，勉强算个好家伙。` },
            { type: 'event', text: `今天出门记得最清的是${rand(FRAGMENTS_ZH)}。` },
          ];
      const voiceFor = (petLang: Lang) => petLang === 'en'
        ? [`Now sniffs every dusty corner suspiciously for hidden warm snacks.`]
        : [`一闻到烤红薯味就会下意识回头看雨棚方向。`];

      const wrapUp = Boolean(e.sequel_hook && e.sequel_hook.arc_step >= 2);
      const clueFor = (clueLang: Lang) => {
        if (!e.story_seed || wrapUp) return null;
        const sameLang = clueLang === lang;
        if (clueLang === 'en') {
          return {
            key_detail: sameLang ? e.story_seed.detail.slice(0, 110) : 'A curious Bellbrook clue left half-solved by Old Street.',
            next_hint: sameLang
              ? `Could resurface on a future stroll around ${e.story_seed.title}`
              : 'Could resurface on a future stroll along Old Street.',
            ...(e.kind === 'pair' && !e.guest_mode
              ? { friend_cue: sameLang ? `Let's finish "${e.story_seed.title}" next time!` : `Let's pick up our Old Street mystery next time!` }
              : {}),
          };
        }
        return {
          key_detail: sameLang ? e.story_seed.detail.slice(0, 58) : '老街拐角留下的半截怪事线索。',
          next_hint: sameLang
            ? `下回逛老街说不定还会撞上「${e.story_seed.title}」的后续`
            : '下回逛老街说不定还会撞上这桩怪事的后续',
          ...(e.kind === 'pair' && !e.guest_mode
            ? { friend_cue: sameLang ? `下回一起去把「${e.story_seed.title}」续上！` : '下回一起去把老街那桩怪事续上！' }
            : {}),
        };
      };
      const sequelClue = clueFor(a.lang);

      if (e.kind === 'solo') {
        return {
          memories: { pet_a: memFor(secondName, a.lang) },
          voice_evolution: { pet_a: voiceFor(a.lang) },
          sequel_clue: sequelClue,
        };
      }
      const b = e.pet_b!;
      const sequelClueB = !e.guest_mode && e.bilingual_mode && b.lang !== a.lang ? clueFor(b.lang) : undefined;
      const rel: RelationType = rand(['frenemy', 'secret_rival', 'acquaintance', 'buddy']);
      return {
        memories: { pet_a: memFor(b.name, a.lang), pet_b: memFor(a.name, b.lang) },
        voice_evolution: { pet_a: voiceFor(a.lang), pet_b: voiceFor(b.lang) },
        relationship_suggestion: { type: rel, intimacy_delta: 1, tension_delta: 1 },
        sequel_clue: sequelClue,
        ...(sequelClueB !== undefined ? { sequel_clue_b: sequelClueB } : {}),
      };
    }
  }
}
