// 铃铛镇首批 6 个跨场活络小开头（结伴与独行双版本 + 续篇方向，双语原生）。
// 每个开头只给起手画面、随身细节和分叉方向，不写死固定剧本，欢迎宠物脾气和主人临行叮嘱把事情带偏。

import type { Lang, OutingMode, StorySeedBrief } from '@pets/shared';

export interface StorySeedDef {
  seed_id: string;
  title: Record<Lang, string>;
  preferred_locations: readonly string[];
  preferred_npcs: readonly string[];
  pair_premise: Record<Lang, string>;
  solo_premise: Record<Lang, string>;
  detail: Record<Lang, string>;
  sequel_pair_beat: Record<Lang, string>;
  sequel_solo_beat: Record<Lang, string>;
  default_next_hint: Record<Lang, string>;
  default_friend_cue: Record<Lang, string>;
}

export const STORY_SEEDS: readonly StorySeedDef[] = [
  {
    seed_id: 'seed_last_bus_yawn',
    title: { zh: '末班车收哈欠', en: 'The Yawn-Fare Last Bus' },
    preferred_locations: ['loc_station', 'loc_laundromat', 'loc_rain_shelter'],
    preferred_npcs: ['npc_postman'],
    pair_premise: {
      zh: '两只无聊透顶的宠物并排坐在镇口末班车站台的湿绿木长椅上，比赛谁先打出一个标准大哈欠，赌注是输家得背着赢家走完北头的砖坡——结果越憋越清醒，倒引出镇上“打哈欠就能坐末班车”的离谱传闻。',
      en: 'Two bored pets sit side by side on the damp green bench at the last-bus stop, betting who can produce a proper yawn first—loser piggybacks the winner up the north slope—sparking a ridiculous Bellbrook rumor that a big yawn counts as bus fare.',
    },
    solo_premise: {
      zh: '夜里十点半，镇口末班车站台的绿木长椅湿漉漉的。邮差小卷抱着沉甸甸的邮包急得背上刺全炸成了球，红着眼眶小声说听阿咕讲末班车改了新规矩：“不打一个响亮哈欠，司机不让上车！”可他越急越清醒，眼皮瞪得比铜铃还圆，急需你家宠物仗义出手。',
      en: 'At 10:30 p.m. on the damp green bench at the last-bus stop, Pip the Postman hugs his heavy satchel with quills puffed into a spiky ball, whispering that Scoop claims the driver now requires one loud yawn to board—yet the harder Pip panics, the wider his eyes stay.',
    },
    detail: {
      zh: '褪色绿站牌下的哈欠车票规矩、偷听来主人念叨的催眠周报，和一张贴着三枚邮票的歪字小纸条',
      en: 'The absurd yawn-fare rule under the peeling green bus sign, a hilariously soporific human work speech, and a crooked little note',
    },
    sequel_pair_beat: {
      zh: '宠物在街角或洗衣房撞见小伙伴，翘着尾巴得意吹牛自己在镇口练成了失传的“三秒催眠术”或“哈欠赶车秘籍”；对面半信半疑非要现场验收，刚起头念出两个字，就被对方眼疾手快拿半块纯故事小饼干塞嘴当“封口费”。',
      en: 'The pet bumps into another pet and brags about mastering a legendary "three-second lullaby" or yawn-fare bus trick; the skeptical partner demands a live demo and immediately stuffs half a story-only butter biscuit into their mouth as hush money.',
    },
    sequel_solo_beat: {
      zh: '傍晚在老街转角或站台又撞见邮差小卷。小刺猬耳尖发红，从邮包最干净的夹层里掏出一封贴了三张邮票、专门写给宠物的信，厚信纸上歪歪扭扭只写了四个字“还有下篇？”——原来他这阵子太惦记下班反倒失眠了，就想再听一遍那段神奇的“本周进展”。',
      en: 'Running into Pip the Postman again at dusk, the blushing hedgehog pulls a three-stamp envelope from his cleanest pouch pocket addressed to your pet, containing four crooked words: "Got part two?"—he has been too excited about clocking off to sleep.',
    },
    default_next_hint: {
      zh: '下回在洗衣房吹牛“三秒催眠术”，或者傍晚去镇口站台再碰见失眠的小卷',
      en: 'Brag about your "three-second lullaby" to another pet, or catch an insomniac Pip back at the bus stop',
    },
    default_friend_cue: {
      zh: '去镇口或洗衣房验收一下我的“三秒催眠术”！',
      en: 'Meet up so I can prove my three-second lullaby trick!',
    },
  },
  {
    seed_id: 'seed_warm_wet_sock',
    title: { zh: '一只带暖香的湿袜子', en: 'The Warm Lavender Single Sock' },
    preferred_locations: ['loc_laundromat', 'loc_rain_shelter', 'loc_rooftop'],
    preferred_npcs: ['npc_guard', 'npc_lostfound'],
    pair_premise: {
      zh: '深夜自助洗衣房的三号烘干机“哐当”吐出一只带着薰衣草柔顺剂暖香的蓝白格子单只湿袜子。两只宠物同时扑上去认领，嘴硬着各自现编“我家另一只袜子昨天怎么英勇走丢”的悲壮史诗，越编越离谱，直到袜口翻出老顾失物亭的泛黄编号签。',
      en: 'Dryer #3 clunks out one warm, blue-plaid single wet sock smelling of lavender softener. Both pets pounce to claim it, inventing wildly heroic sagas about how its twin went missing yesterday—until Old Gus\'s numbered Lost & Found tag peeks out of the cuff.',
    },
    solo_premise: {
      zh: '铁皮队长在雨棚下捡到一只来历不明、带着薰衣草暖香的蓝白格子湿袜子（或老顾在抽屉缝里翻出同款编号签），非要按《旧铁桥巡逻条例》给它办正式失踪立案，一本正经拉着你家宠物录口供：“请如实陈述，贵袜平日里怎么称呼？有没有不良嗜好？”',
      en: 'Captain Clank (or Old Gus) recovers a mysterious lavender-scented blue-plaid single sock under the awning and insists on opening an official missing-sock docket, solemnly grilling your pet for a witness statement ("State the sock\'s usual name and habits").',
    },
    detail: {
      zh: '带着薰衣草柔顺剂暖香的蓝白格子单只湿袜子，袜口缝着老顾失物亭的泛黄编号签',
      en: 'A warm blue-plaid single sock smelling of lavender softener with Old Gus\'s faded claim tag stitched inside the cuff',
    },
    sequel_pair_beat: {
      zh: '爬上老楼屋顶菜园或溜回雨棚时，晾衣绳尽头孤零零晃着那只蓝白格子袜的另一半——两只小家伙为了替它“团圆”还是把它交给三号烘干机讨个说法吵成一团。',
      en: 'Spotting the matching blue-plaid twin dangling alone at the end of the rooftop clothesline—sparking a chaotic mission to reunite the pair or demand answers from Dryer #3.',
    },
    sequel_solo_beat: {
      zh: '在老街雨棚、失物亭或洗衣房撞见认真翻簿子的街坊，对方掏出那只已经晒得蓬松暖和的格子袜或新贴的寻袜启事，把上回录过的离谱口供一字不差念了出来。',
      en: 'Running into the local again by the awning or kiosk, where the freshly dried plaid sock—and your pet\'s absurdly solemn earlier testimony—turns up in a brand-new lost-sock flyer.',
    },
    default_next_hint: {
      zh: '去屋顶晾衣绳尽头找它的另一半，或者再去三号烘干机讨个说法',
      en: 'Check the rooftop clothesline for the missing twin, or confront Dryer #3',
    },
    default_friend_cue: {
      zh: '听说楼顶晾衣绳挂着那只格子袜的另一半，快一起去看看！',
      en: 'I think the other half of that plaid sock is up on the rooftop line!',
    },
  },
  {
    seed_id: 'seed_blushing_tomato',
    title: { zh: '老楼天台的脸红番茄', en: 'The Blushing Rooftop Tomato' },
    preferred_locations: ['loc_rooftop', 'loc_rain_shelter'],
    preferred_npcs: ['npc_gardener'],
    pair_premise: {
      zh: '两只宠物钻进老楼屋顶晾衣绳白床单后面躲猫猫，顺嘴对着泡沫箱里最大那颗青番茄嚼舌根，比赛谁爆的主人糗事能让番茄最快羞红——结果刚讲到最离谱那句，白床单后头慢悠悠探出两根贴着创可贴的蜗牛触角。',
      en: 'Hiding behind flapping white bedsheets on the rooftop clothesline, two pets trade embarrassing human stories in front of the biggest green tomato to see whose gossip makes it blush first—right as two slow snail antennae peek around the sheet.',
    },
    solo_premise: {
      zh: '花匠芽芽把你家宠物请到屋顶最南边菜畦前当特邀证人，压低声音神神秘秘说这颗青番茄昨天听完八卦自己红了半边屁股：“你帮我再讲个小段子，咱俩一起蹲在这儿看它到底红不红！”',
      en: 'Sprout the Snail recruits your pet as an official witness beside the southernmost planter, whispering that this tomato turned half-crimson after yesterday\'s alley rumor: "Tell it one more tiny story and let\'s watch!"',
    },
    detail: {
      zh: '老楼天台最南边泡沫箱里，一颗被坚称“听八卦就会害羞变红”的大番茄',
      en: 'The oversized tomato in the southernmost rooftop foam box that supposedly blushes whenever it overhears juicy gossip',
    },
    sequel_pair_beat: {
      zh: '两只小家伙再次凑在一起打赌：那颗“听八卦脸红”的天台番茄到底是因为害羞还是晒太阳才熟透的，顺带互相盘问对方上次到底在床单后头爆了什么猛料。',
      en: 'Two pets bicker over whether that famous rooftop tomato actually ripened from embarrassment or plain sunlight—and interrogate each other over what secret got spilled behind the bedsheet.',
    },
    sequel_solo_beat: {
      zh: '再见到花匠芽芽时，那颗听过上回段子的番茄居然真的红得发亮；芽芽慢悠悠拿小喷壶指着它，说连楼下街坊都在传这颗果子甜得反常，非要请你当“首席讲故事顾问”。',
      en: 'Sprout flags your pet down again: the tomato that heard your earlier tale is now outrageously glossy red, and Sprout solemnly tries to appoint your pet Chief Gossip Consultant.',
    },
    default_next_hint: {
      zh: '下回再去天台看看那颗听八卦的番茄到底红透了没有',
      en: 'Check back on the rooftop to see if that eavesdropping tomato finally turned bright red',
    },
    default_friend_cue: {
      zh: '天台那颗脸红番茄好像熟透了，咱俩再去验收一下！',
      en: 'Let\'s go check if that blushing rooftop tomato finally turned red!',
    },
  },
  {
    seed_id: 'seed_wandering_orange_star',
    title: { zh: '半山走丢的橘色小星', en: 'The Wandering Orange Star' },
    preferred_locations: ['loc_observatory', 'loc_bakery'],
    preferred_npcs: ['npc_astronomer', 'npc_baker'],
    pair_premise: {
      zh: '半夜爬上半山老天文台，两只小家伙隔着生锈圆顶裂缝争着认领那颗会挪窝的橘色亮星，一个指坡顶、一个指河湾，谁也不肯先放下举酸了的爪子——直到凌晨三点一股焦糖黄油香顺着山风飘上来。',
      en: 'Up at the rusted hilltop observatory at midnight, two pets argue through the dome crack over who discovered the migrating orange star—one pointing down the slope, one toward the river—until a 3 a.m. wave of browned-butter scent drifts up the hill.',
    },
    solo_premise: {
      zh: '怕黑又死要面子的猫头鹰老白拿细木棍指着天窗一角，把“守住东南方四号格、盯着那颗爱搬家的橘色小星”的重大使命庄严托付给你家宠物，自己假装检查目镜，其实悄悄缩到椅背后面打了个三分钟的小盹。',
      en: 'Dark-fearing, prideful Barnaby the Owl points his stick at the roof crack and solemnly entrusts your pet with "guarding Southeast Grid #4" for the wandering orange star—while pretending to inspect the eyepiece and sneaking a three-minute nap.',
    },
    detail: {
      zh: '半山天文台东南角四号格里凌晨三点会亮起的“橘色小星”，和顺山风飘来的焦糖黄油香',
      en: 'The mysterious "orange star" in Southeast Grid #4 that lights up at 3 a.m. alongside a suspicious breeze of browned butter',
    },
    sequel_pair_beat: {
      zh: '下回在坡顶面包房或河岸撞见同伴，宠物神秘兮兮拿出上次守夜记下的“橘星出没时刻表”，结果两只顺着香气一抬头，偏偏对上了面包房凌晨亮灯的时间。',
      en: 'Comparing notes on the "wandering orange star timetable" down by the north slope—only for the bright warm bakery bulb and butter steam to ruin one pet\'s grand cosmic theory.',
    },
    sequel_solo_beat: {
      zh: '再遇上老白（或坡顶小麦）时，两份记录意外对上了号：老白嘴硬死不承认橘星是面包房暖灯，非说星表里必须同时保留“真有一颗馋黄油味的星星”这一条假说。',
      en: 'Barnaby (or Crumb) cross-checks the 3 a.m. log with your pet; Barnaby stubbornly refuses to retract the star theory and insists on keeping "one butter-loving wandering star" on the official chart.',
    },
    default_next_hint: {
      zh: '凌晨三点去坡顶面包房和半山天文台对一对“橘色小星”的亮灯时间',
      en: 'Cross-check the 3 a.m. bakery bulb against Barnaby\'s wandering orange star log',
    },
    default_friend_cue: {
      zh: '我好像发现那颗橘色小星的秘密了，半夜去坡顶对一下表！',
      en: 'I think I cracked the wandering orange star—let\'s check the north slope!',
    },
  },
  {
    seed_id: 'seed_crooked_loaf',
    title: { zh: '长得像我的歪面包', en: 'The Crooked Look-Alike Loaf' },
    preferred_locations: ['loc_bakery', 'loc_flea_market'],
    preferred_npcs: ['npc_baker'],
    pair_premise: {
      zh: '凌晨三点半摸到坡顶面包房蒙着白雾的玻璃窗外，烤盘里躺着一只歪脖子长尾巴的怪面包。两只宠物同时指着它喊“小麦师傅偷照着我捏的！”，当场争论这只面包到底该先咬耳朵还是先咬尾巴。',
      en: 'Sneaking up to the fogged 3:30 a.m. bakery window, two pets spot a crooked-necked, long-tailed loaf on the tray and both yell "Crumb sculpted that after ME!" before fiercely debating whether to bite the ears or the tail first.',
    },
    solo_premise: {
      zh: '面包师小麦擦着鼻尖上的面粉，神神秘秘拉住你家宠物小声打听：“你昨晚到底梦见谁啦？我今早闭着眼照街坊梦境揉的面团，烤出来偏偏长了两条晃悠悠的尾巴！”',
      en: 'Crumb the Baker wipes flour from his nose and whispers urgently: "Who did you dream about last night? I kneaded this morning\'s loaf with my eyes closed following Bellbrook\'s dreams, and it baked with two wobbly tails!"',
    },
    detail: {
      zh: '坡顶面包房凌晨烤盘里那只歪脖子、长尾巴、号称照着街坊梦境揉出来的焦脆怪面包',
      en: 'The crooked-necked, long-tailed mystery loaf from the 3 a.m. bakery allegedly sculpted straight out of Bellbrook\'s dreams',
    },
    sequel_pair_beat: {
      zh: '在老街或河滩集市碰见伙伴时，两只宠物还惦记着那只歪面包肖像权案，互相检查对方的耳朵和尾巴弧度，争着要再去面包房定制“正版形象面包”。',
      en: 'Still debating portrait rights over the crooked loaf, two pets inspect each other\'s ear angles and plan a joint appeal for an official look-alike bake at Crumb\'s window.',
    },
    sequel_solo_beat: {
      zh: '下回再路过坡顶面包房，小麦居然真记住了你家宠物爱先咬哪一头，默默把窗台边那只新出炉的焦脆歪面包尖朝你推了半寸。',
      en: 'Back at the bakery window, Crumb secretly remembered which end your pet prefers to bite first and slides a fresh extra-crispy crooked loaf tip half an inch closer.',
    },
    default_next_hint: {
      zh: '再去坡顶面包房看看小麦下一炉是不是又烤出了奇怪的梦境面包',
      en: 'Stop by the 3 a.m. bakery again to see what weird dream-shaped loaf Crumb bakes next',
    },
    default_friend_cue: {
      zh: '去坡顶面包房评评理，那只歪面包到底更像谁！',
      en: 'Let\'s settle once and for all who that crooked bakery loaf looks like!',
    },
  },
  {
    seed_id: 'seed_bridge_third_echo',
    title: { zh: '旧铁桥洞的第三声', en: 'The Third Echo Under the Iron Bridge' },
    preferred_locations: ['loc_bridge', 'loc_flea_market'],
    preferred_npcs: ['npc_editor', 'npc_guard'],
    pair_premise: {
      zh: '两只刚拌完嘴、拉不下脸道歉的小家伙蹲在旧铁桥桥洞里，想借着大回声小声说句“对不起”蒙混过关——结果红砖墙认真反弹回来两声“对不起”之后，角落里偏偏多出一声清清楚楚、慢半拍的“不行”。',
      en: 'After a petty tiff, two stubborn pets crouch inside the echoing iron bridge trying to sneak out a mumbled "sorry" under cover of the reverb—only for the brick arch to bounce back two "sorrys" followed by one crisp, half-beat-late "nope."',
    },
    solo_premise: {
      zh: '阿咕主编挟着皱巴巴的采访本堵在旧铁桥洞口，诚恳聘请你家宠物当特派外勤去采访“回声本人”；结果宠物每憋足劲喊出一个尖锐问题，砖墙都一丝不苟把原话原样顶回来，一人一鸽在桥洞里吵了十分钟才发现对面没人。',
      en: 'Scoop the Pigeon corners your pet at the iron bridge arch and hires them as a field reporter to interview "the Echo itself"—except every tough question gets bounced back verbatim until pet and pigeon spend ten minutes arguing with an empty brick wall.',
    },
    detail: {
      zh: '旧铁桥红砖桥洞里，总比正常回声慢半拍多出来的那一声“第三声”',
      en: 'The uninvited, half-beat-late extra voice bouncing back inside the old iron bridge arch',
    },
    sequel_pair_beat: {
      zh: '两只宠物兴冲冲带同伴重返旧铁桥洞或河滩，非要现场复现那声神秘的“第三声回音”——喊出五花八门的暗号试音，倒把躲在砖龛后头打盹的路过家伙吵醒了。',
      en: 'Dragging a companion back toward the iron bridge or riverfront to reproduce that mysterious extra echo, testing increasingly ridiculous codewords against the brick arch.',
    },
    sequel_solo_beat: {
      zh: '在老街或桥洞撞见阿咕主编（或铁皮队长），对方正捧着《铃铛镇早报》草样或红皮巡逻簿，把上次桥洞的“声学异常”编成了第 18 号悬案，拉你核对到底听见了几声。',
      en: 'Scoop (or Captain Clank) flags your pet down with Gazette proofs or the red patrol ledger, logging your earlier bridge visit as "Acoustic Anomaly #18" and asking for a recount.',
    },
    default_next_hint: {
      zh: '再去旧铁桥桥洞试一试音，看看那声慢半拍的回音还在不在',
      en: 'Head back to the iron bridge arch to test whether that half-beat-late extra echo is still there',
    },
    default_friend_cue: {
      zh: '旧铁桥洞的回声怪得很，咱俩一起去试喊一嗓子！',
      en: 'Let\'s test that weird extra echo under the old iron bridge together!',
    },
  },
];

const SEED_MAP = new Map(STORY_SEEDS.map((s) => [s.seed_id, s]));

export function storySeedById(seedId: string | null | undefined): StorySeedDef | null {
  if (!seedId) return null;
  return SEED_MAP.get(seedId) ?? null;
}

export function storySeedBrief(seed: StorySeedDef, kind: OutingMode, lang: Lang): StorySeedBrief {
  return {
    seed_id: seed.seed_id,
    title: seed.title[lang],
    premise: kind === 'pair' ? seed.pair_premise[lang] : seed.solo_premise[lang],
    detail: seed.detail[lang],
    preferred_locations: [...seed.preferred_locations],
    preferred_npcs: [...seed.preferred_npcs],
  };
}

export function sequelDirectionFor(seed: StorySeedDef, kind: OutingMode, lang: Lang): string {
  return kind === 'pair' ? seed.sequel_pair_beat[lang] : seed.sequel_solo_beat[lang];
}
