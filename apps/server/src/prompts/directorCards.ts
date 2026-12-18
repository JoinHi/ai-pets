// 动态导演风格轮盘：每场奇遇随机抽取两套截然不同的喜剧/反转/温馨/日记文体组合，
// 供两份候选大纲各自发挥，从根源上消除“玩几次就看穿套路”的模板感。

import type { DirectorCards, Lang } from '@pets/shared';

const COMEDY_ENGINES: Record<Lang, readonly string[]> = {
  zh: [
    '鸡同鸭讲各说各话：双方明明聊的不是同一件事，却因为各自执念完美接上了茬，聊到一半还互相觉得对方深藏不露。',
    '穷讲究装行家：一方其实完全不懂行，为了面子硬装成老江湖胡乱点评，另一方居然越听越信，甚至反过来虚心请教。',
    '两个社恐硬撑大佬气场：双方都紧张得爪心冒汗，却都在拼命端着“我见过大世面”的架子，结果一个比一个客气又一个比一个拧巴。',
    '一本正经的歪理谈判：围绕一件普通破烂展开堪比签跨国条约的严肃拉锯战，报价标准完全按气味、圆润度或能不能压泡面盖来算。',
    '本能突然背叛体面：角色前一秒还在发表高冷宣言，下一秒被烤红薯香、滚过的弹珠或一声喷嚏彻底破功，还得强行圆回来。',
    '过度解读主人锦囊：把主人随口一句叮嘱当成绝密情报，层层脑补出离谱阴谋论，连对方眨两下眼都觉得是在发暗号。',
    '小气鬼被迫演大方：本来打定主意一毛不拔，结果被对方一句随口夸奖架上了高台，为了保住人设含泪加码。',
    '倒霉物理连锁反应：一个微不足道的小动作（踩滑、打喷嚏、背包拉链蹦开）像多米诺骨牌一样连续引发三件乌龙，把原本的计划彻底打乱。',
    '互相以为对方是隐藏高手：因为一个纯属巧合的笨拙失误，双方都误以为对方在用失传已久的绝招试探自己。',
    '抓错重点的较真：眼看大事就在眼前，两只小家伙却卡在一个极其离谱的细枝末节上争得面红耳赤（比如这朵云到底像拖鞋还是像煎蛋）。',
  ],
  en: [
    'Cross-Wired Confidence: Both sides are talking about completely different things, yet their quirks line up so eerily well that each thinks the other is a mysterious genius.',
    'Bluffing Like an Expert: One side has zero clue what an item is and invents absurd "collector trivia" to save face—and the other buys every word and starts taking notes.',
    'Two Nervous Wrecks Acting Tough: Both are secretly panicking and trying so hard to look street-smart that they end up aggressively over-polite and hilariously stiff.',
    'Dead-Serious Junk Negotiation: Treating a crusty trinket like a high-stakes heist deal, appraising value by smell, roundness, or whether it can hold down a napkin.',
    'Instinct Betrays Dignity: Mid-speech about being sophisticated and unbothered, a whiff of buttered toast or a rolling marble totally derails one of them—and they try to play it off.',
    'Over-Analyzing the Parting Tip: Treating one casual sentence from their human like a coded spy briefing, reading wild conspiracies into a random sneeze or blink.',
    'Stingy Pet Trapped by Flattery: Swore not to give up a single pebble, then got hit with one sincere compliment and felt honor-bound to double down with tears in their eyes.',
    'Tiny Slapstick Dominoes: One minuscule mishap (a loose zipper, a puddle splash, a dropped crumb) triggers three escalating misunderstandings that wreck everyone\'s dignity.',
    'Accidental Grandmaster: A clumsy stumble looks so weirdly deliberate that the other side becomes convinced they are facing a legendary street strategist.',
    'Hyper-Focused on the Wrong Detail: While the real plot happens right behind them, both lock horns over something wildly trivial—like whether a cloud looks more like a slipper or a dumpling.',
  ],
};

const TWIST_ARCHETYPES: Record<Lang, readonly string[]> = {
  zh: [
    '反套路善意：前半段一直以为对方在设局坑自己、死命提防，结尾才猛然发现对方绕那么大弯子，其实是笨拙地想帮自己圆一个心愿或保住面子。',
    '破烂真显灵：全场被互相嫌弃、纯属拿来凑数或当借口的那件不起眼小东西，最后居然以极其荒谬又合理的方式阴差阳错解决了真正的大麻烦。',
    '回旋镖真相：第一幕随口提过的一个不起眼小细节（气味、划痕、某个怪字或旧习惯），在最后一幕突然和物品心愿/过往记忆严丝合缝地扣上，彻底翻盘。',
    '以为亏惨了其实赚翻了：双方分开时都暗自得意“哈哈它被我忽悠瘸了”，结果各自走出去十步才发现，对方偷偷多塞/留下的小细节才是最戳人的宝贝。',
    '八卦主角竟在身边：两人凑在一起热火朝天地分析一条走样八卦，分析到高潮突然通过某个小破绽发现——这事儿隐隐约约好像和眼前这位（或对方主人）脱不了干系，双方瞬间装傻岔开话题。',
    '误会歪打正着：整场交换完全建立在一个离谱的误解上，真相大白那一刻两个小家伙都尬住了，结果发现按错的逻辑换完反而比按对的更合适彼此。',
    '嘴硬背后的隐藏动机：一直显得最古怪、最不讲理的那一方，在最后一个小动作里不小心露了馅——原来它拼命护着/想要那件东西，是为了一个又傻又暖的理由。',
    '第三视角神补刀：两只小家伙自以为天衣无缝地完成了一场史诗对决，结果路过的一个小细节（或风/烘干机/路牌/物品自己掉出的纸条）啪地把两边的牛皮同时戳穿，只能互相干笑握手言和。',
  ],
  en: [
    'Ambush Kindness: Spend the whole encounter convinced the other side is running a shady scam—only for the final beat to reveal their weird scheme was a clumsy way to help or protect your pride.',
    'The Useless Trinket Saves the Day: The one scruffy object everyone dismissed as filler accidentally solves the real problem in a wildly absurd yet completely earned way.',
    'The Chekhov Boomerang: One throwaway sensory detail from Act 1 (a faint smell, a chipped corner, a strange doodle, an old memory) snaps into place in the finale and flips what the whole meeting meant.',
    'Double Reverse Heist: Both walk away smugly sure they outsmarted the other—until ten steps later they spot a tiny extra detail the other quietly tucked in, flipping a prank into something unexpectedly sweet.',
    'The Gossip Hits Close to Home: Both gleefully dissect a wild rumor until one tiny clue makes them realize it might actually be about one of their own humans—triggering frantic, hilarious topic-changing.',
    'Right Result, Completely Wrong Math: The trade happens for totally ridiculous, misread reasons; when the truth accidentally leaks, both freeze—then realize the wrong trade actually fits them better.',
    'The Soft Reason Behind the Stubbornness: Whoever seemed the pettiest and most unreasonable slips up with one small tell at the end, revealing an embarrassingly sweet motive for wanting that item.',
    'Reality Pops Both Balloons: After two acts of dramatic bluffing, one tiny real-world detail (a gust of wind, a dryer buzzer, a smudged note) blows both their covers at the exact same second, forcing an awkward truce.',
  ],
};

const WARM_ENDINGS: Record<Lang, readonly string[]> = {
  zh: [
    '嘴硬暗护：嘴上还在嫌弃对方“笨得要命”，临走却不动声色把最干爽的位置/最暖和的边角留给了对方，绝不回头看。',
    '突然想起主人：本来得意洋洋准备凯旋，闻到路边某股熟悉的味道，忽然想起自家主人一个有点笨但很让人安心的日常小习惯。',
    '替对方保住面子：明明已经看穿了对方吹破的牛皮，却故意顺着台阶配合演完最后一句，让对方昂着头体面离开。',
    '笨拙的小留念：交换完各自嘴硬说“勉强收下”，结果走远后都偷偷把新东西擦得干干净净，还小声嘀咕下次带更好的来。',
    '无声的同盟感：雨还没完全停/风还有点凉，两只刚才还在互相翻白眼的家伙默契地往彼此身边挪了半寸，谁也不提，但尾巴都没再炸毛。',
    '圆了小物的小心愿：原本只顾着自己较劲，收尾时却无意间发现，这场闹剧刚好帮那件流浪物品悄悄完成了一点点心愿，心里莫名踏实。',
  ],
  en: [
    'Grumpy Caretaking: Still muttering insults under their breath while quietly scooting over to leave the dry spot or the warmer corner for the other one, refusing to look back.',
    'Sudden Thought of Home: Marching home feeling victorious until one stray smell reminds them of a goofy, comforting habit their own human does every night.',
    'Saving Their Face: Clearly spotting the hole in the other pet\'s big bluff—and deliberately playing along for one last line so the other can walk away proud.',
    'Secretly Treasured: Acting like they barely tolerated the swap, then polishing the new trinket carefully once nobody is watching and plotting what to bring next time.',
    'Quiet Truce: The rain has not quite stopped; two rivals who were trading glares five minutes ago subtly scoot half an inch closer without acknowledging it, tails finally relaxed.',
    'Accidental Wish-Granting: Realizing at the very end that all their chaotic bickering somehow nudged a wandering item closer to its little wish, leaving an unexpectedly cozy feeling.',
  ],
};

const DIARY_STYLES: Record<Lang, readonly string[]> = {
  zh: [
    '【气鼓鼓复盘 + 结尾破防体】开头像写投诉信一样疯狂吐槽对方离谱，写着写着越想越不对劲，到最后两段突然反应过来对方其实挺够意思，赶紧草草收尾找补。',
    '【嘴硬找补 + 括弧狂魔体】正文拼命吹自己今天有多冷静、多有排面，但每隔几句就忍不住用括号小字或“好吧其实……”偷偷露馅，反差感拉满。',
    '【抓错重点碎碎念体】正经大事两句带过，却对某个极其离谱的小细节（比如对方少了一根胡子、路边红薯的焦香）念念不忘，边写边跑题再强行拉回正题。',
    '【老江湖装深沉体】明明自己也才出门没几次，非要用沧桑侦探或街头老炮的口吻分析局势，结果分析到一半被肚子饿或想主人彻底打断。',
    '【涂改删减 + P.S. 补记体】写到尴尬处假装划掉重说（比如“我绝对没有被吓到，只是战略性后退两步”），日记收尾后再冒出一条“补记：……”把最暖的真心话藏在最后。',
    '【现场直播回忆体】像刚进门顾不上擦爪子就拉着主人叭叭讲八卦，短句密集、带声音拟声词和活灵活现的模仿腔，画面感极强。',
  ],
  en: [
    '[Indignant Rant → Quiet Softening] Starts like an outraged yelp review of the other character, then halfway through realizes wait—that was actually kind of sweet—and abruptly wraps up to hide the embarrassment.',
    '[Big Bluff + Parenthetical Self-Snitching] Brags loudly about being totally cool and in control, while sneaky side-notes in parentheses or "okay fine..." keep blowing their own cover.',
    '[Wildly Sidetracked Ramble] Glides past major plot twists while obsessing over one absurd detail (a crooked whisker, a suspiciously tasty smell), wandering off-topic and yanking themselves back.',
    '[Hardboiled Tiny Detective] Writes like a grizzled noir investigator cracking a grand street case—until hunger, a shiny distraction, or missing their human completely breaks character.',
    '[Crossed-Out Edits + Sneaky P.S.] Self-corrects mid-sentence ("I did NOT flinch, that was a tactical hop") and hides the real soft-hearted truth in a casual "P.S." tacked onto the bottom.',
    '[Burst-Through-The-Door Debrief] Reads like they barely shook the rain off before spilling every ridiculous detail out loud—snappy fragments, sound effects, and petty impressions.',
  ],
};

function pickDistinct<T>(arr: readonly T[], count: number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy.slice(0, count);
}

/** 为同一场奇遇生成两套互斥的导演风格卡（候选 1 vs 候选 2），保证大纲竞优真正有差异化创意。 */
export function pickDirectorCards(
  outlineLang: Lang,
  petALang: Lang,
  petBLang: Lang | null,
  candidates = 2,
): DirectorCards[] {
  const n = Math.max(1, Math.min(2, candidates));
  const comedies = pickDistinct(COMEDY_ENGINES[outlineLang], n);
  const twists = pickDistinct(TWIST_ARCHETYPES[outlineLang], n);
  const warms = pickDistinct(WARM_ENDINGS[outlineLang], n);
  const stylesA = pickDistinct(DIARY_STYLES[petALang], n);
  const stylesB = petBLang ? pickDistinct(DIARY_STYLES[petBLang], n) : [];

  return Array.from({ length: n }, (_, idx) => ({
    candidate: idx + 1,
    comedy_engine: comedies[idx]!,
    twist_archetype: twists[idx]!,
    warm_ending: warms[idx]!,
    diary_style_a: stylesA[idx]!,
    ...(petBLang ? { diary_style_b: stylesB[idx]! } : {}),
  }));
}
