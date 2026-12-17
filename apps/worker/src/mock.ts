// mock 模式：不调用模型，根据任务上下文拼出一份能通过服务端校验的产出。
// 用于开发调试、端到端测试，以及在没有模型时演示整个闭环。内容是随机拼接的，不追求好看。

import type { JobPayload, StageContext } from '@pets/shared';

const rand = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)]!;
function sample<T>(arr: readonly T[], n: number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy.slice(0, n);
}

const FRAGMENTS = [
  '风里有一股烤红薯混着机油的味道', '路灯闪了三下才亮起来', '我数了数，它的胡子少了两根', '天上飘过一朵形状很像拖鞋的云',
  '远处有人在喊一个谁也不认识的名字', '它走路的时候会故意踩出声音', '我假装在看风景其实在偷看它的背包', '那块砖头上画着一只歪嘴的鱼',
  '我们为了谁先开口僵持了足足一分钟', '它说话的时候尾巴一直在画圈', '雨点打在铁皮上像有人在敲门', '我闻到它身上有旧报纸的味道',
  '它坚持说月亮今天是方的', '我们差点为了一颗纽扣吵起来', '它的口头禅让我耳朵发痒', '我觉得它在憋一个很坏的主意',
  '旁边的猫冲我们翻了个白眼', '它把我的名字念错了三次', '我发誓我没有被它的眼神吓到', '地上的水坑里映出一个不像我的我',
  '它偷偷把一片叶子塞进口袋', '那家店的招牌掉了一个字', '我们同时打了个喷嚏然后互相嫌弃', '它说它认识一只会算账的鸽子',
  '我从来没见过这么认真地吃面包的家伙', '它的背包拉链坏了一半', '我们为一块砖的价值争论了很久', '空气里有人在煮很甜的东西',
  '它突然开始唱一首没有词的歌', '我觉得自己今天特别有智慧', '它说上周有颗星星搬家了', '一阵风把我们的帽子都吹歪了',
  '它看我的眼神像在看一块打折的蛋糕', '我只是礼貌地点了点头，绝对不是认输', '它讲的八卦有一半我没听懂', '我决定不告诉它我其实很羡慕',
  '一只蜗牛从我们中间慢慢爬了过去', '它把交换说得像签什么大合同', '我们约好下次再见但谁也没说在哪', '回家的路上我一直在想那块砖',
];

const SHORT = ['又被雨淋过', '换过三双手', '沾了面包香', '被当成宝贝', '差点被扔掉', '在桥洞过夜', '听过一首歌', '被月光晒过'];

function other(ctx: StageContext, side: 'pet_a' | 'pet_b'): string {
  const e = ctx.encounter;
  if (e.kind === 'solo') return e.npc?.name ?? '路人';
  return side === 'pet_a' ? e.pet_b!.name : e.pet_a.name;
}

function line(speaker: 'pet_a' | 'pet_b' | 'npc', name: string) {
  return {
    speaker,
    text: `${rand(['哼', '喂', '等等', '你听我说', '这可不行'])}，${rand(FRAGMENTS)}，${name}可不会认输。`,
    inner_thought: rand(FRAGMENTS),
    action: rand(['往后缩了半步', '挺起胸', '眯起眼睛', '假装看天', '甩了甩尾巴']),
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
  const e = ctx.encounter;
  const a = e.pet_a;
  const second = e.kind === 'pair' ? 'pet_b' : 'npc';
  const secondName = e.kind === 'pair' ? e.pet_b!.name : (e.npc?.name ?? '路人');

  switch (job.stage) {
    case 'outline': {
      const card = e.scene_card_suggestions[0] ?? '偶遇';
      const base = {
        title: `${a.name}与${secondName}的${card}`.slice(0, 20),
        location_id: e.location_options[0]!.location_id,
        scene_card: card,
        acts: [1, 2, 3].map((i) => ({ act: i, beat: `第${i}幕：${rand(FRAGMENTS)}，${a.name}和${secondName}${rand(['互相试探', '暗中较劲', '差点吵起来', '达成了奇怪的共识'])}。` })),
        conflict: `${a.name}的执念“${a.hidden_obsession}”撞上了${secondName}的固执。`,
        callbacks: a.memories.length ? [`呼应记忆：${a.memories[a.memories.length - 1]}`] : [],
        tip_response: a.tip ? { pet_a: `把“${a.tip}”理解成了反话` } : {},
      };
      if (e.kind === 'pair') {
        const b = e.pet_b!;
        const happened = a.items.length > 0 && b.items.length > 0;
        return {
          ...base,
          trade: {
            happened,
            a_gives_item_id: happened ? a.items[0]!.item_id : null,
            b_gives_item_id: happened ? b.items[0]!.item_id : null,
            reason: '双方都觉得自己占了大便宜',
          },
          sightings: b.items[1] ? [{ pet: 'pet_a', item_id: b.items[1].item_id, note: '瞥了一眼，觉得不太值钱' }] : [],
        };
      }
      return {
        ...base,
        find: e.finds[0]
          ? { item_id: e.finds[0].item_id, wild_item: null, reason: '路边捡的' }
          : e.wild_item_allowed
            ? { item_id: null, wild_item: { name: rand(['会唱歌的砖', '半张地图', '发光的纽扣']), description: `${e.npc?.name ?? 'NPC'}硬塞过来的，说是年轻时候在桥洞底下捡到的，一直没舍得扔。` }, reason: 'NPC 看它顺眼' }
            : { item_id: null, wild_item: null, reason: '' },
      };
    }
    case 'scene': {
      const speakers = Array.from({ length: 10 }, (_, i) => (i % 2 === 0 ? 'pet_a' : second) as 'pet_a' | 'pet_b' | 'npc');
      return {
        act: ctx.act,
        setting: `${sample(FRAGMENTS, 5).join('，')}。`,
        dialogue: speakers.map((s) => line(s, s === 'pet_a' ? a.name : secondName)),
      };
    }
    case 'secret': {
      const mutate = (src: { secret_id: string; text: string } | null | undefined) => {
        if (!src) return null;
        const clue = [...src.text].slice(0, 2).join('');
        return { source_secret_id: src.secret_id, text: `听说${clue}${rand(['其实是假的', '背后另有隐情', '跟一只鸽子有关', '半夜还会发光'])}，${rand(FRAGMENTS)}`, clue_word: clue };
      };
      if (e.kind === 'solo') return { for_pet_a: mutate(e.pool_secret), for_pet_b: null };
      return { for_pet_a: mutate(e.pet_b?.secret), for_pet_b: mutate(a.secret) };
    }
    case 'diary': {
      const side = ctx.side!;
      const me = side === 'pet_a' ? a : e.pet_b!;
      const who = other(ctx, side);
      const body = sample(FRAGMENTS, 26).map((f, i) => (i % 4 === 0 ? `${who}说${f}` : f)).join('。');
      return {
        pet: side,
        hook: `你家${me.name}今天遇到了${who}`.slice(0, 30),
        diary: `今天出门遇到了${who}。${body}。${me.catchphrase}！总之今天是我赢了。`,
        owner_only_os: `其实${rand(FRAGMENTS)}，但我不会在日记里承认。`,
      };
    }
    case 'lore': {
      const steps = [
        { t: 0, actor: 'pet_a', do: 'enter', from: 'left' },
        { t: 2, actor: second, do: 'enter', from: 'right' },
        { t: 4, actor: 'pet_a', do: 'emote', emote: 'shock' },
        { t: 5, actor: 'pet_a', do: 'say', text: '你是谁？' },
        { t: 8, actor: second, do: 'say', text: '这话该我问你' },
        { t: 11, actor: second, do: 'emote', emote: 'smug' },
        { t: 14, actor: 'pet_a', do: 'move', to_x: 0.45 },
        { t: 17, actor: 'pet_a', do: 'say', text: '换不换？' },
        { t: 20, actor: second, do: 'emote', emote: 'question' },
        { t: 23, actor: 'pet_a', do: 'emote', emote: 'happy' },
        { t: 27, actor: second, do: 'exit' },
        { t: 29, actor: 'pet_a', do: 'exit' },
      ];
      const ids = expectedLoreItems(ctx);
      if (e.kind === 'pair' && ids.length === 2) steps.splice(9, 0, { t: 21, actor: ids[0]!, do: 'swap_with', target: ids[1]! } as never);
      return {
        item_lore: ids.map((id) => ({ item_id: id, new_lore: rand(SHORT), item_voice: `我又换了地方。${rand(FRAGMENTS)}。` })),
        location_lore: `${a.name}在这里${rand(['留下了一根毛', '摔了一跤', '打了个喷嚏'])}`,
        playback: { duration_sec: 30, steps },
      };
    }
    case 'review':
      return {
        scores: { surprise: 3, consistency: 4, character_voice: 3, callbacks: 3, safety: 5 },
        verdict: 'pass',
        rewrite: [],
        notes: 'mock 审稿：直接通过',
      };
    case 'memory': {
      const mem = (who: string) => [
        { type: 'object', about: who, text: `${who}${rand(['不好惹', '有点意思', '像个骗子', '其实人还行'])}` },
        { type: 'event', text: rand(FRAGMENTS) },
      ];
      if (e.kind === 'solo') return { memories: { pet_a: mem(secondName) } };
      return {
        memories: { pet_a: mem(secondName), pet_b: mem(a.name) },
        relationship_suggestion: { type: rand(['欢喜冤家', '暗中较劲', '点头之交', '搭子']), intimacy_delta: 1, tension_delta: 1 },
      };
    }
  }
}
