// 双语世界骨架目录：润色过的 NPC、地点与场景卡。
// 数据库仅存规范 ID 与默认文案，实际组 Prompt 和前端展示按玩家/任务语言读取对应母语版。

import type { Lang } from '@pets/shared';

export interface WorldNpcDef {
  npc_id: string;
  name: Record<Lang, string>;
  persona: Record<Lang, string>;
}

export interface WorldLocationDef {
  location_id: string;
  background: string;
  name: Record<Lang, string>;
  description: Record<Lang, string>;
}

export const WORLD_NPCS: readonly WorldNpcDef[] = [
  {
    npc_id: 'npc_lostfound',
    name: { zh: '失物亭老顾', en: 'Old Gus' },
    persona: {
      zh: '在失物亭守了三十年的老爷子，总把老花镜架在额头上满屋找眼镜。抽屉里塞满单只袜子、半截铅笔和一颗他坚称会慢慢变重的鹅卵石；嘴上天天嫌破烂占地方，真有人来认领反倒舍不得撒手。',
      en: 'Has run the Lost & Found kiosk for thirty years and still hunts for the reading glasses perched on his own forehead. His drawers overflow with single socks, pencil stubs, and a pebble he swears is getting heavier; he grumbles about clutter all day, then gets misty-eyed whenever someone actually claims something.',
    },
  },
  {
    npc_id: 'npc_editor',
    name: { zh: '阿咕主编', en: 'Scoop the Pigeon' },
    persona: {
      zh: '一只戴着碎角单片眼镜的鸽子，翅膀底下永远夹着半截铅笔和皱巴巴的采访本。听见谁家丢根大葱都要追问“有没有隐情”，专把芝麻大的事写成头版头条，却老漏掉自己脚边的大新闻。',
      en: 'A pigeon newspaper editor wearing a cracked monocle with a pencil stub tucked under one wing. Hear about one missing scallion and he demands "Who is behind it?"—turns tiny alley drama into front-page headlines while completely missing the giant story happening right under his feet.',
    },
  },
  {
    npc_id: 'npc_merchant',
    name: { zh: '阿驮掌柜', en: 'Tote the Camel' },
    persona: {
      zh: '背着比自己还高半头的帆布行囊的骆驼，走路叮当响，破铜烂铁和稀奇宝贝一概照收。砍起价来像在打劫，可只要有人真心夸一句他那只掉漆铁水壶，他能一边聊沙漠里烤干粮的旧事一边顺手白塞一把花生。',
      en: 'A wandering peddler hauling a canvas pack twice his size that clinks with every step. He bargains like a highway bandit, yet if you genuinely compliment his chipped tin kettle, he rambles fondly about roasting flatbread in the dunes and slips a free handful of peanuts into your pocket.',
    },
  },
  {
    npc_id: 'npc_tavern',
    name: { zh: '蜜糖姨', en: 'Auntie Honey' },
    persona: {
      zh: '月亮小馆里动作慢半拍的大棕熊老板娘。招牌叫酒馆，其实只卖烤棉花糖热牛奶和黄油厚吐司。整条街的烦心事她心里门清，但非得等客人嘴唇沾上一圈白奶沫、安安静静喝到第三杯，才肯压低声音漏一句真话。',
      en: 'The unhurried brown bear who runs the Moon Tavern—except the "tavern" only serves toasted-marshmallow warm milk and buttered toast. She knows everyone\'s worries on the block, but will not drop a single hint until you have a milk mustache and are halfway through your third mug.',
    },
  },
  {
    npc_id: 'npc_postman',
    name: { zh: '邮差小卷', en: 'Pip the Postman' },
    persona: {
      zh: '总把地图拿反的刺猬邮差，一紧张背上的刺就噗地炸成小毛球。帆布包最底层压着一封寄了四年还没送到的皱信封，逢人先局促鞠一躬，再小声问：“打扰一下……你认不认识这个收件人？”',
      en: 'A hedgehog courier who perpetually holds his map upside down and puffs into a tiny spiky ball whenever he gets flustered. At the bottom of his satchel sits a four-year-old crumpled letter; he bows politely to everyone he meets and whispers, "Excuse me... you wouldn\'t happen to know this name, would you?"',
    },
  },
  {
    npc_id: 'npc_astronomer',
    name: { zh: '猫头鹰老白', en: 'Barnaby the Owl' },
    persona: {
      zh: '山顶天文台的失眠守夜人，黑眼圈深得像画上去的。每晚拿根木棍点着数星星，死活坚信大熊座旁边有一颗小星上周偷偷搬了家；一激动就蹦出一串没人听得懂的星图编号，其实是怕黑才整夜不睡。',
      en: 'The insomniac night watchman at the hilltop observatory with dark circles that look painted on. He counts stars with a wooden pointer every night, dead certain one tiny star packed up and moved last Tuesday; he spouts unreadable star-chart codes mostly because he is secretly scared of the dark.',
    },
  },
  {
    npc_id: 'npc_gardener',
    name: { zh: '花匠芽芽', en: 'Sprout the Snail' },
    persona: {
      zh: '住在老楼屋顶菜畦的慢条斯理蜗牛，壳上贴着一小块防雨创可贴。坚信西红柿和葱苗会偷听聊天，每天对着最大那颗番茄唠叨整条街的八卦，还一本正经地说“吐槽越起劲，果子越甜”。',
      en: 'A leisurely rooftop gardener with a tiny waterproof bandage stuck to her shell. Convinced that tomatoes eavesdrop on neighborhood drama, she spills all the block\'s gossip to the plumpest vine every morning, swearing the juicier the rumor, the sweeter the fruit.',
    },
  },
  {
    npc_id: 'npc_fortune',
    name: { zh: '三花半仙', en: 'Mittens the Oracle' },
    persona: {
      zh: '趴在巷口快递纸箱上的三花猫，摊前摆着三枚生锈硬币。算卦全靠看今天哪片云像小鱼干来现编，偏偏十次有七次瞎猫碰上死耗子全蒙中；从不收钱，只收一个够新鲜的小八卦，或者半块小饼干。',
      en: 'A calico cat holding court atop an alley cardboard box with three rusty coins. Her prophecies are 100% improvised from whichever cloud looks most like dried fish—yet somehow she nails it seven times out of ten. No cash accepted; payment is one fresh rumor or half a biscuit.',
    },
  },
  {
    npc_id: 'npc_guard',
    name: { zh: '铁皮队长', en: 'Captain Clank' },
    persona: {
      zh: '走路关节嘎吱响的老锡皮机器人，左脚掌贴着块褪色创可贴。每天风雨无阻在旧铁桥下巡逻，连吹进桥洞的一张糖纸都要工工整整登记进快写满的红皮本里，却总偷偷在干爽角落给淋雨的小家伙留一块厚纸板。',
      en: 'A creaky vintage tin robot with a faded bandage on his left foot. Rain or shine, he patrols under the old iron bridge, logging every stray candy wrapper in a nearly full red notebook—while quietly keeping a dry stack of cardboard tucked in the corner for rain-soaked strays.',
    },
  },
  {
    npc_id: 'npc_baker',
    name: { zh: '面包师小麦', en: 'Crumb the Baker' },
    persona: {
      zh: '只在凌晨三点到五点亮起暖黄灯的仓鼠师傅，围裙兜里永远鼓着两颗核桃。他烤出的面包从没有正经形状，有时像歪脖子鹅、有时像少了一只的拖鞋，他一本正经地说那是照着街坊昨夜做的梦捏的。',
      en: 'A hamster baker whose warm yellow lamp only glows from 3 to 5 a.m., apron pockets permanently bulging with two walnuts. None of his loaves come out normal—some look like crooked geese, others like lonely slippers—and he insists he shapes each one after whatever the neighborhood dreamed last night.',
    },
  },
];

export const WORLD_LOCATIONS: readonly WorldLocationDef[] = [
  {
    location_id: 'loc_rain_shelter',
    background: 'rain',
    name: { zh: '老街铁皮雨棚', en: 'Tin-Roof Street Corner' },
    description: {
      zh: '拐角搭出来的旧铁皮雨棚，一下雨就噼啪响得像在炒豆子。墙上歪歪斜斜贴满被雨泡卷边的寻物启事，躲雨的路人和小动物挤在一起，空气里混着湿泥土、烤红薯和没拧干雨伞的味道。',
      en: 'A corrugated tin awning that crackles like popping corn whenever it rains. Damp lost-and-found flyers curl off the brick wall while strangers and pets huddle together, smelling of wet pavement, roasted sweet potatoes, and unshaken umbrellas.',
    },
  },
  {
    location_id: 'loc_observatory',
    background: 'night',
    name: { zh: '半山老天文台', en: 'Hilltop Old Observatory' },
    description: {
      zh: '城郊山坡上的旧圆顶天文台，生锈的望远镜早就转不动了，但圆顶那道裂缝刚好漏进一小条亮得发蓝的银河。夜风从松动的铁皮缝里钻进来呜呜吹口哨，地上滚着几颗没人捡的玻璃弹珠。',
      en: 'A rusted-shut dome perched above town. The telescope has not budged in years, yet a crack in the roof frames one ridiculously crisp ribbon of stars. Night wind whistles through loose bolts while stray glass marbles roll across the stone floor.',
    },
  },
  {
    location_id: 'loc_flea_market',
    background: 'market',
    name: { zh: '河滩跳蚤集市', en: 'Riverside Flea Market' },
    description: {
      zh: '周末才支起来的河边露天摊子，塑料布上摆的东西一半是宝贝、一半是破烂，摊主自己都分不清。空气里飘着烤玉米、旧书纸页味和此起彼伏的瞎砍价声，偶尔能翻出带着前任主人小纸条的怪玩意。',
      en: 'A weekend patchwork of tarps along the riverbank where half the goods are treasure and half are pure junk—and nobody, not even the sellers, can tell which is which. Smells of grilled corn, old paperbacks, and wildly dramatic haggling.',
    },
  },
  {
    location_id: 'loc_laundromat',
    background: 'indoor',
    name: { zh: '深夜自助洗衣房', en: 'Midnight Laundromat' },
    description: {
      zh: '二十四小时亮着暖白灯的街角洗衣房，烘干机咕噜咕噜转着散发柔顺剂和烤棉花似的暖香。靠墙的长椅微微发烫，三号机偶尔会“哐当”吐出一只谁也不认领的奇怪单只袜子。',
      en: 'A 24-hour glow of humming dryers smelling like warm cotton and lavender soap. The wall bench vibrates gently, and Machine #3 has a habit of clunking out mysterious single socks that nobody on earth seems to own.',
    },
  },
  {
    location_id: 'loc_rooftop',
    background: 'day',
    name: { zh: '老楼屋顶菜园', en: 'Old Rooftop Garden' },
    description: {
      zh: '旧居民楼的天台，泡沫箱里挤满红彤彤的小番茄和歪脖子葱。晾衣绳上挂着各家花花绿绿的床单，风一吹哗啦啦翻起浪来，钻进去躲猫猫连大太阳都找不到你。',
      en: 'An apartment roof packed with foam planters of cherry tomatoes and leaning scallions. Bed sheets snap like ship sails on the clotheslines, turning the whole roof into a sunlit maze perfect for hiding or eavesdropping.',
    },
  },
  {
    location_id: 'loc_bridge',
    background: 'dusk',
    name: { zh: '旧铁桥桥洞', en: 'Echoing Iron Bridge' },
    description: {
      zh: '早就不通火车的大铁桥底下，回声大得连打个喷嚏都要被重复三遍。红砖墙上画满粉笔涂鸦和歪歪扭扭的约定，傍晚的橘色夕阳斜斜切进来，能把小影子拉成威风凛凛的巨人。',
      en: 'Underneath an old retired railway bridge where even a tiny sneeze bounces back three times. Chalk doodles and crooked promises cover the brick arches, and late-afternoon sun stretches small shadows into dramatic giants.',
    },
  },
  {
    location_id: 'loc_bakery',
    background: 'night',
    name: { zh: '凌晨三点面包房', en: '3 A.M. Corner Bakery' },
    description: {
      zh: '整条街都睡熟时才悄悄开门的小面包房，玻璃窗蒙着一层温热白雾，门口总排着失眠的夜猫子和刚下夜班的街坊。推门那一瞬间，黄油和焦糖红糖的香气能把所有委屈冲走一半。',
      en: 'A tiny bakery that only unlocks its latch when the rest of the street is asleep. Its steamy window draws night owls and late-shift folks alike; one whiff of browned butter and warm crust melts half a bad day on the spot.',
    },
  },
  {
    location_id: 'loc_station',
    background: 'dusk',
    name: { zh: '末班车小站台', en: 'Last-Bus Little Stop' },
    description: {
      zh: '长着狗尾巴草的安静小站台，站牌上的时刻表早就褪色不准了，绿色木长椅上总有人落下围巾、车票或半本漫画。风吹过铁轨时会叮当轻响，像在替没人等到的车报站。',
      en: 'A quiet, weed-tufted bench stop whose timetable faded into pure guesswork years ago. People keep leaving behind mittens, ticket stubs, and half-read comics on the green wooden bench while the wind hums softly along the rails.',
    },
  },
];

export const SCENE_CARDS_BY_LANG: Record<Lang, readonly string[]> = {
  zh: [
    '暴雨屋檐抢干地盘',
    '跳蚤摊前把破烂当传家宝',
    '半夜停电全靠猜对方是谁',
    '同时扑向同一只不按套路飞的蝴蝶',
    '为了最后一个烤糊的边角面包对峙',
    '两个路痴一本正经互相指反路',
    '一起盯着墙上离谱的寻物启事犯嘀咕',
    '三号烘干机突然吐出一只神秘单只袜子',
    '并排干等一班早就停运的末班车',
    '被同一只大鹅追着满巷子抱头鼠窜',
    '天台等流星结果先等来一锅烤红薯香',
    '拿错了长得一模一样的小包袱',
    '卡在半层楼的旧电梯里被迫尬聊',
    '蹲在晾晒床单后面一起偷听隔壁八卦',
    '在算命纸箱摊前抽到互相矛盾的签',
    '大风把帽子吹挂上了够不着的招牌',
    '为了把一块掉地上的小饼干让给谁僵持不下',
    '凌晨三点同时闻着黄油味摸到面包房门口',
    '雨停后比赛谁能不踩水坑结果全湿了爪子',
    '各自以为对方是来抢自己秘密基地的',
    '捡到一张写着半句怪话的旧车票',
    '为了证明自己不怕黑双双硬撑',
    '同时看中地摊角落里最丑的那件摆件',
    '路灯突然一闪一闪像在发神秘暗号',
  ],
  en: [
    'Fighting over the one dry tile under a pouring awning',
    'Mistaking flea-market junk for priceless treasure',
    'A sudden blackout where nobody can see who they are talking to',
    'Pouncing on the exact same ridiculously zig-zagging butterfly',
    'Standoff over the last slightly-burnt heel of bread',
    'Two hopelessly lost pets confidently giving each other wrong directions',
    'Squinting together at a bizarre Lost & Found flyer',
    'Dryer #3 clunking out one suspiciously heroic stray sock',
    'Waiting side by side for a bus that stopped running three years ago',
    'Getting chased down the alley by the same furious neighborhood goose',
    'Waiting for shooting stars on the roof and getting ambushed by roasted sweet-potato smell',
    'Accidentally swapping nearly identical little satchels',
    'Stuck in a creaky elevator between floors with nothing to do but bluff',
    'Crouching behind flapping bedsheets to eavesdrop on juicy alley drama',
    'Pulling completely contradictory fortunes at a cardboard oracle booth',
    'A gust of wind launching a hat onto an unreachable shop sign',
    'Stubbornly insisting the other one should take the last crumb of biscuit',
    'Both following a 3 a.m. butter trail straight to the bakery door',
    'Betting who can dodge every puddle and both immediately splashing in',
    'Each convinced the other is trespassing on their top-secret hideout',
    'Finding an old bus ticket with half a cryptic note scribbled on the back',
    'Both pretending they are definitely not scared of the dark',
    'Both locking eyes on the ugliest trinket at the bottom of a bargain bin',
    'A flickering streetlight that both swear is flashing a secret code',
  ],
};

const NPC_MAP = new Map(WORLD_NPCS.map((n) => [n.npc_id, n]));
const LOC_MAP = new Map(WORLD_LOCATIONS.map((l) => [l.location_id, l]));

export function localizedNpc(npcId: string, lang: Lang, fallback?: { name: string; persona: string }) {
  const def = NPC_MAP.get(npcId);
  if (def) return { npc_id: npcId, name: def.name[lang], persona: def.persona[lang] };
  return { npc_id: npcId, name: fallback?.name ?? npcId, persona: fallback?.persona ?? '' };
}

export function localizedLocation(
  locationId: string,
  lang: Lang,
  fallback?: { name: string; description: string; background?: string },
) {
  const def = LOC_MAP.get(locationId);
  if (def) {
    return {
      location_id: locationId,
      name: def.name[lang],
      description: def.description[lang],
      background: def.background,
    };
  }
  return {
    location_id: locationId,
    name: fallback?.name ?? locationId,
    description: fallback?.description ?? '',
    background: fallback?.background ?? 'night',
  };
}
