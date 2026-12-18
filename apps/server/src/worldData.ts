// 双语世界骨架目录：润色过的铃铛镇 NPC、地点与场景卡。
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
      zh: '在老街拐角失物亭守了三十年的老爷子，镜腿缠着胶布的老花镜总架在额头上，一边拍柜台一边满屋找眼镜。亭门挂着旧铁门栓改的笨重铁铃，一推“咣当”震天响。木抽屉里塞满隔壁三号机吐出的单只袜子、带牙印的半截绿铅笔，和一颗他坚称越来越沉、背面糊着奇怪泛黄纸壳的鹅卵石；登记表偏偏多印了一栏「愿意等到什么时候」。嘴上整天嫌破烂快把柜子顶塌，真有人来认领，他却拿干布擦两遍才舍不得地包好递出去。',
      en: 'Has minded Old Street\'s cramped Lost & Found kiosk for thirty years, hunting everywhere for the taped-up reading glasses perched on his own forehead. His door bell is a recycled iron bolt that clangs loud enough to wake the block. Drawers burst with single socks spat out by Dryer #3 next door, chewed pencil stubs, and a pebble he swears keeps getting heavier; every claim slip has an extra line asking "How long are you willing to wait?" He grumbles nonstop about clutter, then wipes every claimed item twice before reluctantly handing it over.',
    },
  },
  {
    npc_id: 'npc_editor',
    name: { zh: '阿咕主编', en: 'Scoop the Pigeon' },
    persona: {
      zh: '一只羽毛常蹭着铅字黑灰、右眼戴碎角单片眼镜的胖鸽子，《铃铛镇早报》主编。右翅膀底下永远夹着半截削尖的红蓝铅笔和皱巴巴的采访本——正面写满夸张惊叹号，倒过来从封底翻却工整记着「回头得再去问清楚的人」。听见谁家阳台丢根大葱都要追问“有没有隐情”，专把芝麻大的事排成惊天头版，却老踩着脚边的大新闻走过去三趟不自知；要是真被当面戳穿写岔了，嘴硬两句，下回却会先把离谱标题悄悄念给你笑完再落笔。',
      en: 'A plump pigeon editor with ink smudges on his feathers, a cracked monocle over his right eye, and a sharp pencil tucked under one wing. His crumpled reporter\'s pad is written from both ends: sensational exclamation marks in front, and a neat little list of "folks to double-check" upside-down in the back. One missing scallion makes him demand "Who\'s behind it?"—turning alley trivia into front-page scandals while stepping right past the real scoop at his own feet. Catch him exaggerating and he\'ll grumble, then quietly test his next wild headline on you first.',
    },
  },
  {
    npc_id: 'npc_merchant',
    name: { zh: '阿驮掌柜', en: 'Tote the Camel' },
    persona: {
      zh: '背着比自己还高半头的深卡其帆布行囊的流浪骆驼，包外挂满一整串大小黄铜驼铃，隔着半条河就能听见他慢悠悠“当啷”进镇。周末在河滩支最大那块塑料布摊子，破铜烂铁和稀奇旧物一概照收，砍起价来眉飞色舞像在打劫；可只要你真心夸一句炉子上那把打满七八块锡补丁、挂牌写着「非卖品」的掉漆黑铁壶，他眼角瞬间笑出深褶子，一边白塞你一大把带壳脆花生，一边慢条斯理讲起沙地烤干粮的旧事，硬把赶路的客人留下来喘口气。',
      en: 'A tall wandering camel hauling a canvas pack taller than himself, strung with mismatched brass bells you can hear clanking from across the river. On weekends his riverbank tarp is half genuine treasure, half mystery bolts, and he bargains like a theatrical bandit. Yet one sincere compliment on the patched, chipped tin kettle marked "NOT FOR SALE" melts the act instantly—he slips a free handful of roasted peanuts into your paw and rambles fondly about desert flatbread just long enough to let a tired traveler catch their breath.',
    },
  },
  {
    npc_id: 'npc_tavern',
    name: { zh: '蜜糖姨', en: 'Auntie Honey' },
    persona: {
      zh: '老街月亮小馆里动作总慢半拍的大棕熊老板娘，门上铜铃裹着旧碎花布，推门只发出闷柔一声“叮呜”。招牌叫酒馆，屋里半滴酒没有，满是焦糖烤棉花糖热牛奶和咸黄油厚吐司的暖香。整条街谁跟谁吵架、谁藏着委屈她心里门清，却绝不急着出主意——非把一大杯热奶分成三只矮粗陶小杯慢慢倒，等客人吹散第一杯的烫气、吐出第二杯的闷话、嘴唇沾上一圈白奶沫喝到第三杯，她才用围裙角擦干手，压低声音漏一句真正管用的暖心实话。',
      en: 'The unhurried brown bear behind Old Street\'s Moon Tavern, where a cloth-wrapped brass door bell chimes with a soft muffled hum. Despite the "tavern" sign, there is zero booze inside—only browned-butter toast and warm milk topped with toasted marshmallows. She knows every heartache on the block, yet holds back advice by pouring one mug\'s worth of milk into three small stoneware cups: one to cool down, one to vent, and only when you have a milk mustache on cup three does she wipe her paws on her apron and offer one quiet, honest word.',
    },
  },
  {
    npc_id: 'npc_postman',
    name: { zh: '邮差小卷', en: 'Pip the Postman' },
    persona: {
      zh: '总把折起毛边的镇子地图倒举到鼻尖的刺猬邮差，右肩被发白旧帆布邮包勒低半寸，一紧张背上的刺就“噗”地炸成毛球，背脊最短那根刺上拴着一小段褪色红棉线。虽是路痴，却能闭着眼靠面包房黄油味和每户门铃声认出整条铃铛镇。邮包最底层压着一封寄了四年、右下角沾着一点淡奶渍的皱牛皮纸信封，逢人先局促鞠九十度大躬，碰到戴帽子的还要客气问一句“帽子先生也跟您顺路吧？”，再小声打听认不认识这信的收件人。',
      en: 'A hedgehog courier whose faded canvas satchel drags one shoulder down and who perpetually holds his dog-eared town map upside down. Startle him and he puffs into a round spiky ball, revealing a short faded red thread tied to his tiniest quill. Though hopeless with maps, he knows all of Bellbrook by butter smells and doorstep bells. At the bottom of his bag sits a four-year-old crumpled envelope with a faint milk stain in one corner; he bows ninety degrees to everyone he meets—politely checking whether their hat is headed the same way—before whispering if they know the addressee.',
    },
  },
  {
    npc_id: 'npc_astronomer',
    name: { zh: '猫头鹰老白', en: 'Barnaby the Owl' },
    persona: {
      zh: '半山老天文台的失眠守夜猫头鹰，黑眼圈深得像炭笔画上去的，脖子上绕着脱线毛线围巾。圆顶早就卡死，他每晚仍拄着磨亮细木棍对着天窗裂缝点名数星星，死活坚信大熊座边上一颗橘色小星上周偷偷搬了家，还常偷偷把望远镜往下调，数映在玻璃上的镇里亮窗。其实他偏偏怕黑又死要面子，一听松动铁皮被夜风吹响就狂背没人听懂的星图编号壮胆；只有信得过的熟客替他看几分钟天，他才敢假装测风速偷偷合眼打个盹。',
      en: 'The insomniac owl guarding the rusted hilltop observatory, dark circles looking sketched on in charcoal and a frayed scarf looped round his neck. Though the dome jammed years ago, he still points a polished stick through the roof crack to roll-call stars, swearing one small orange star packed up and moved last Tuesday—while secretly counting the lit windows down in town. Scared of the dark yet far too proud to admit it, he rattles off unreadable star codes whenever the wind howls, and only dares close his eyes for a five-minute nap if a trusted visitor agrees to watch one corner of the sky.',
    },
  },
  {
    npc_id: 'npc_gardener',
    name: { zh: '花匠芽芽', en: 'Sprout the Snail' },
    persona: {
      zh: '住在老街洗衣房楼上天台菜园的慢条斯理蜗牛，圆壳上贴着一小块淡蓝防雨创可贴，门边挂着慢半拍才敲响的干葫芦风铃。它坚信泡沫箱里的樱桃番茄和歪脖子葱会偷听闲话，每天端着小喷壶对着最红那颗番茄唠叨整条老街的新鲜走样八卦，一本正经宣称“吐槽越鲜活，果子越甜”。可细心看去，菜园最背风的西北角单独搬着一盆从不听八卦的沉默番茄——那是芽芽专门留给只想窝在阴凉里发呆、什么也不想讲的客人的。',
      en: 'A leisurely snail tending the foam-box vegetable patch atop the Old Street laundromat, wearing a tiny blue waterproof bandage on her shell beneath a slow-clacking dried-gourd bell. Convinced her cherry tomatoes and leaning scallions thrive on eavesdropping, she briefs the plumpest vine on fresh alley gossip every morning, swearing juicier rumors make sweeter fruit. Yet tucked in the sheltered northwest corner sits one lone tomato plant she never gossips to—saved quietly for visitors who just want half a patch of shade and zero small talk.',
    },
  },
  {
    npc_id: 'npc_fortune',
    name: { zh: '三花半仙', en: 'Mittens the Oracle' },
    persona: {
      zh: '蹲在老街巷口双层大快递纸箱上的缺耳三花猫，箱角穿了枚旧拉环和三枚绿锈硬币当摊铃，风一吹“嚓啦”作响。算卦全靠打个哈欠瞅眼今天哪片云像烤秋刀鱼或歪拖鞋来现编，偏偏十次有七次瞎猫碰上死耗子全蒙中——其实它悄悄把猜错的那三成全用爪子刻在纸箱内侧当错题本。坚决不收钱，只收半块没受潮的小饼干，或者凑到缺口耳朵边讲一句刚出锅的新鲜八卦；嘴虽碎，却绝不拿别人的真伤心事逗乐。',
      en: 'A notch-eared calico cat holding court atop a hefty alley cardboard box rigged with a bent pull-tab and three rusty coins that rattle in the breeze. Her fortunes are shamelessly improvised from whichever cloud looks most like grilled fish or a lost slipper—yet somehow land seven times out of ten, while she quietly scratches the three misses into the cardboard walls inside. Zero cash accepted; payment is half a crisp biscuit or one piping-hot rumor whispered into her notched ear, though she never jokes about real heartache.',
    },
  },
  {
    npc_id: 'npc_guard',
    name: { zh: '铁皮队长', en: 'Captain Clank' },
    persona: {
      zh: '走路关节嘎吱响的老式发条锡皮机器人，左铁脚掌斜贴着一块磨毛边的粉色创可贴（说是防滑绝缘，其实是怕脚步声吵醒午睡野猫）。旧铁桥早就不通火车了，他每天风雨无阻仍在桥洞巡逻，连风刮进来的一张红糖纸都要工工整整编好号写进卷边红皮巡逻簿，发条一受潮“咔哒”乱响就挺胸说是“在为整洁秩序鼓掌”。桥洞最干爽的砖龛里，他始终悄悄压着几块厚硬纸板，专门留给半夜钻进来躲雨的落汤鸡。',
      en: 'A vintage wind-up tin robot whose knees creak on every stride, sporting a frayed pink bandage on his left iron foot ("for traction," he claims—really so he won\'t wake napping strays). Though trains stopped crossing the old iron bridge years ago, he still patrols underneath rain or shine, logging stray candy wrappers into a dog-eared red ledger and insisting his damp, clicking mainspring is "applauding good order." Tucked in the driest brick alcove sits his private stash of thick cardboard, kept solely for rain-soaked visitors.',
    },
  },
  {
    npc_id: 'npc_baker',
    name: { zh: '面包师小麦', en: 'Crumb the Baker' },
    persona: {
      zh: '守着老街尽头坡顶小面包房的仓鼠师傅，只在凌晨三点到五点拉亮暖黄灯，大一号帆布围裙兜里永远鼓着两颗走路咕噜撞响的核桃，木门上挂着打蛋器铁丝弯的核桃门铃。他烤的面包从没正经形状，时而像打哈欠的大鹅，时而像踩扁后跟的歪拖鞋，嘴上理直气壮说是照街坊昨夜的梦捏的。窗台最左边总干干净净摆着一只压了吸油纸的空瓷盘；他话不多，却会悄悄记住每个熟客爱先啃哪一头，下回专门替你多捏一个焦脆面包尖。',
      en: 'The hamster baker at the top of Old Street\'s slope whose warm yellow bulb only clicks on from 3 to 5 a.m., apron pockets permanently clacking with two walnuts under a whisk-wire walnut doorbell. None of his loaves come out ordinary—some resemble yawning geese, others crooked flat slippers—and he solemnly insists he shapes them after whatever Bellbrook dreamed last night. On the left windowsill sits one spotless empty plate waiting for nobody in particular; quiet by nature, he still remembers which end of a loaf you bite first and secretly bakes extra crispy tips next time.',
    },
  },
];

export const WORLD_LOCATIONS: readonly WorldLocationDef[] = [
  {
    location_id: 'loc_rain_shelter',
    background: 'rain',
    name: { zh: '老街铁皮雨棚', en: 'Tin-Roof Street Corner' },
    description: {
      zh: '河西岸老街拐角、紧挨自助洗衣房和老顾失物亭的旧铁皮雨棚，一下雨雨点砸在瓦楞铁上噼啪响得像在炒豆子，棚角总漏下一串急滴水。红砖墙上歪歪斜斜贴满被雨泡卷边的寻物启事和《铃铛镇早报》残页，躲雨的街坊和小动物挤在唯一干爽的几块青石板上，空气里混着湿泥土、热烤红薯、旧雨伞布和隔壁烘干机的暖香。',
      en: 'A weathered tin awning at Old Street\'s corner right beside the laundromat and Old Gus\'s kiosk, rattling like popping corn in any downpour while one corner drips steadily. Damp lost-and-found flyers and curled Gazette clippings peel off the brick wall; neighbors and pets crowd onto the few dry flagstones amid smells of wet earth, roasted sweet potatoes, damp umbrellas, and warm dryer air from next door.',
    },
  },
  {
    location_id: 'loc_observatory',
    background: 'night',
    name: { zh: '半山老天文台', en: 'Hilltop Old Observatory' },
    description: {
      zh: '沿着面包房坡顶碎石路继续往上走，便到了镇北半山腰的旧圆顶天文台。生锈的蓝色铁皮圆顶和望远镜早就转不动了，但圆顶那道两指宽的斜缝刚好漏进一条亮得发蓝的星河；低头透过南窗，整条河湾的灯火和坡顶面包房的暖黄小窗都尽收眼底。夜风从松动螺丝缝里钻进来呜呜吹口哨，冰凉石板地上滚着几颗没人捡的玻璃弹珠和写满涂改的废星图。',
      en: 'Up the gravel path past the hilltop bakery sits Bellbrook\'s old blue-domed observatory. The rusted dome and telescope jammed years ago, yet a two-finger roof crack frames a crisp ribbon of stars—and from the south window you can spot the curving river lights and the bakery\'s 3 a.m. bulb below. Night wind whistles through loose bolts while stray glass marbles and scribbled-over star charts skitter across the cold stone floor.',
    },
  },
  {
    location_id: 'loc_flea_market',
    background: 'market',
    name: { zh: '河滩跳蚤集市', en: 'Riverside Flea Market' },
    description: {
      zh: '顺旧铁桥往河湾下游走一百步，周末才在鹅卵石河滩上支起的露天摊子。花花绿绿的塑料布上摆着一半宝贝、一半连摊主自己都喊不出名字的怪破烂——缺盖的铁盒、挂牌“买一声送两声”的旧门铃、夹着前任主人涂鸦的旧漫画。空气里飘着炭烤甜玉米、旧书纸页味和此起彼伏的戏剧化砍价声，河风一吹，塑料布角哗啦啦啪响。',
      en: 'A hundred paces downstream of the old iron bridge, where weekend tarps bloom across the pebble riverbank. Half the spread is genuine charm and half is baffling junk nobody—not even the sellers—can identify: lidless tins, old bells tagged "buy one chime, get two echoes," and comics full of previous owners\' doodles. Grilled corn, dusty paperbacks, snapping tarp corners, and wildly theatrical haggling fill the river breeze.',
    },
  },
  {
    location_id: 'loc_laundromat',
    background: 'indoor',
    name: { zh: '深夜自助洗衣房', en: 'Midnight Laundromat' },
    description: {
      zh: '老街拐角二十四小时亮着暖白灯管的自助洗衣房，隔壁就是铁皮雨棚，头顶正对着芽芽的屋顶菜园。几台老式烘干机咕噜咕噜转着，散发薰衣草柔顺剂和烤棉花似的蓬松暖香，靠墙的绿色塑料长椅被机身烘得微微发烫，很适合夜猫子缩着打盹。唯独最里头那台脾气古怪的三号机，转到一半偶尔“哐当”顿一声，吐出一只全镇谁也不肯认领的温热单只袜子。',
      en: 'A 24-hour laundromat glowing warm-white at Old Street\'s corner, right next to the tin awning and directly beneath Sprout\'s rooftop garden. Aging dryers tumble steadily with the cozy scent of lavender soap and toasted cotton, warming the wall bench just enough for midnight naps. Only temperamental Machine #3 has a habit of clunking mid-cycle and spitting out one warm, inexplicable single sock nobody in Bellbrook admits owning.',
    },
  },
  {
    location_id: 'loc_rooftop',
    background: 'day',
    name: { zh: '老楼屋顶菜园', en: 'Old Rooftop Garden' },
    description: {
      zh: '顺自助洗衣房旁的窄水泥梯爬上顶，推开吱呀绿铁门便是老楼天台。几十个旧泡沫箱挤满红彤彤的小番茄和歪脖子青葱，站在墙边还能隐约听见楼下三号烘干机闷闷的震动声和街心钟楼的报时。七八道晾衣绳上挂满各家花花绿绿的格子床单和总凑不齐一双的袜子，河风一吹哗啦啦翻起白浪，钻进去躲猫猫或偷听楼下街坊聊天，连大太阳都找不见你。',
      en: 'Up the narrow stairs beside the laundromat behind a squeaky green iron door lies the old tenement roof. Foam planters crowd with glossy cherry tomatoes and leaning scallions while the faint hum of Dryer #3 and the town clock drift up from below. Seven clotheslines snap with plaid bedsheets and orphaned socks in the river wind, turning the sun-drenched terrace into a billowing maze built for hide-and-seek or shameless eavesdropping.',
    },
  },
  {
    location_id: 'loc_bridge',
    background: 'dusk',
    name: { zh: '旧铁桥桥洞', en: 'Echoing Iron Bridge' },
    description: {
      zh: '老街顺南坡走到河岸，便是这座早就不通火车的铆钉旧铁桥。宽敞背风的红砖桥洞底下凉飕飕的，回声大得离谱——小声打个喷嚏或晃一下门铃，砖墙都要认真替你弹回来三遍，偶尔还莫名其妙像多了一记尾音。红砖上画满粉笔涂鸦、歪歪扭扭的街规和拉钩约定，干爽墙角总整齐叠着几块厚硬纸板；傍晚橘色夕阳斜斜切过河面照进来，把小家伙的影子拉成威风凛凛的巨人。',
      en: 'Down the south slope to the water spans Bellbrook\'s retired riveted railway bridge. Inside the cool, brick-arched underpass, echoes behave dramatically—one tiny sneeze or door-bell chime bounces back three crisp times, and sometimes seems to tack on an uninvited fourth. Chalk doodles, crooked street bylaws, and pinky-swear dates cover the masonry beside a neat stack of dry cardboard, while amber sunset light stretches small shadows into towering giants.',
    },
  },
  {
    location_id: 'loc_bakery',
    background: 'night',
    name: { zh: '凌晨三点面包房', en: '3 A.M. Corner Bakery' },
    description: {
      zh: '老街北头缓坡顶上的窄木门小面包房，抬头就能望见更上方半山老天文台的圆顶剪影。白天铁门紧闭，直到整条老街睡熟了才在凌晨三点亮起一盏暖黄灯，玻璃窗很快蒙满温热白雾，窗台左边总摆着一只压了吸油纸的空瓷盘。门口常排着刚下夜班的街坊和失眠夜猫子——推门碰响铁丝核桃门铃那一瞬，滚烫的焦糖黄油和脆面壳香气扑面而来，能把一整晚的委屈烤化一半。',
      en: 'A narrow wood-doored bakery perched at the top of Old Street\'s north slope, right beneath the hilltop observatory\'s silhouette. Shuttered all day, it clicks on one warm yellow bulb at 3 a.m. once Bellbrook sleeps; its glass fogs softly over one spotless empty plate on the left sill. Push the whisk-wire walnut bell inside and a rush of browned butter, dark sugar, and crackling crust melts half a bad night on the spot.',
    },
  },
  {
    location_id: 'loc_station',
    background: 'dusk',
    name: { zh: '末班车小站台', en: 'Last-Bus Little Stop' },
    description: {
      zh: '镇口旧铁轨边、离河边那排小木屋不远的安静巴士站台，铁轨缝里早就长满毛茸茸的狗尾巴草。绿漆剥落的铁皮站牌上，时刻表褪色得全靠猜，边角还留着铅笔添上去的怪字；斑驳绿木长椅上总有人落下围巾、揉皱的巴士票根、半本漫画或倒扣的粗陶空杯。傍晚起风掠过废铁轨与路灯杆时，会发出细碎的叮当轻响，像在替一班不知道来不来的车认真报站。',
      en: 'A quiet bus stop beside the disused railway at the edge of Bellbrook, not far from the riverside cottages, with foxtail grass tufting through the rails. Its peeling green timetable faded into guesswork years ago save for a few penciled notes along the rim; the wooden bench perpetually collects stray mittens, crumpled ticket stubs, half-read comics, and an overturned ceramic mug. Evening wind hums faintly along the tracks like a conductor calling a bus that may never show.',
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
    '光凭门铃声认错了门，一头撞见同样走错路的熟人',
    '街心钟楼六点只敲了五下，两只硬杠到底谁的表慢了',
    '屋顶菜园滚下一颗红番茄，正好停在两只爪子正中间',
    '追着一阵风吹跑的失物亭泛黄认领单跑过半条老街',
    '对着旧铁桥洞喊话，偏偏多弹回来一声谁也没认领的回音',
    '闻着焦糖黄油香爬上坡顶，却撞见面包房刚刚拉下卷帘门',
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
    'Trusting a doorstep bell by ear and both accidentally crashing the wrong porch',
    'The town clock strikes five at six o\'clock and both argue whose watch is lying',
    'A stray cherry tomato rolls off the rooftop garden and halts right between two paws',
    'Chasing a windblown Lost & Found claim slip halfway down Old Street',
    'Testing the iron bridge echo and hearing one uninvited extra voice bounce back',
    'Climbing the north slope for warm butter smell only to catch the bakery shutter rolling down',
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
