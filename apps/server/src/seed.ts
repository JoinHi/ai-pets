// 世界骨架：首批 NPC、地点和场景卡（PRD“有限骨架 + 无限血肉”）。人工设定，数量有限。

import type { Db } from './db.ts';
import { hashToken } from './db.ts';

export const SYSTEM_UID_WORLD = 'u_world';
export const SYSTEM_UID_OFFICIAL = 'u_official';
export const OFFICIAL_WORKER_ID = 'w_official';

const NPCS = [
  ['npc_lostfound', '失物招领处的老顾', '在失物招领处坐了三十年的老头，记性极好又爱装糊涂，坚信每件丢失的东西都在等它真正的主人。说话慢，爱用“想当年”开头。'],
  ['npc_editor', '八卦报社主编咕咕', '一只戴单片眼镜的鸽子，永远在找头条。听到任何事都会追问“然后呢？”，喜欢把小事写成大新闻。'],
  ['npc_merchant', '流浪商人阿驮', '背着比自己大三倍的包袱的骆驼，什么都收、什么都卖，砍价时会突然讲起自己走过的沙漠。'],
  ['npc_tavern', '月亮酒馆老板娘蜜糖', '一只慢吞吞的熊，酒馆只卖热牛奶。她知道全城每个人的心事，但只在对方喝完第三杯时才说。'],
  ['npc_postman', '迷路邮差小卷', '永远在送信、永远在迷路的刺猬。包里有一封寄出四年还没送到的信，逢人就问认不认识收件人。'],
  ['npc_astronomer', '天文台守夜人星星眼', '一只失眠的猫头鹰，每晚数星星，坚信有一颗星星偷偷搬了家。说话夹杂没人听得懂的星图编号。'],
  ['npc_gardener', '屋顶花匠芽芽', '一只在屋顶种菜的蜗牛，相信植物会偷听人说话，所以对着番茄讲了很多秘密。'],
  ['npc_fortune', '巷口算命的三花', '一只三花猫，算命全靠瞎编，偏偏有时候编中了。收费是一个好故事。'],
  ['npc_guard', '桥洞巡逻队长铁皮', '一只锡皮机器人，坚持每天巡逻同一座桥，把所有路过的东西登记在一本快写满的册子里。'],
  ['npc_baker', '凌晨面包师小麦', '只在凌晨三点到五点营业的仓鼠，烤的面包形状每天都不一样，据说是照着顾客的梦烤的。'],
] as const;

const LOCATIONS = [
  ['loc_rain_shelter', '雨棚街角', '老街拐角的铁皮雨棚，下雨时挤满了躲雨的路人，墙上贴满褪色的寻物启事。', 'rain'],
  ['loc_observatory', '废弃天文台', '城郊山顶上的圆顶天文台，望远镜早就锈住了，但圆顶的裂缝刚好能看到一小片星空。', 'night'],
  ['loc_flea_market', '周末跳蚤市场', '河边空地上的露天集市，摊主们卖的东西一半是宝贝、一半是垃圾，没人分得清。', 'market'],
  ['loc_laundromat', '深夜自助洗衣房', '二十四小时亮着的洗衣房，烘干机咕噜咕噜转，偶尔会吐出不属于任何人的袜子。', 'indoor'],
  ['loc_rooftop', '屋顶菜园', '一栋老楼的屋顶，种着番茄和葱，晾衣绳上挂着各家的床单，风一吹像一片海。', 'day'],
  ['loc_bridge', '旧铁桥桥洞', '一座不再通车的铁桥，桥洞里回声很大，墙上有人用粉笔写满了留言。', 'dusk'],
  ['loc_bakery', '凌晨面包店', '只在凌晨开门的面包店，门口排着失眠的人和刚下夜班的人，空气里全是黄油味。', 'night'],
  ['loc_station', '末班车站台', '一个几乎没人等车的小站台，长椅上总有人忘记带走的东西，站牌上的时刻表早就不准了。', 'dusk'],
] as const;

export const SCENE_CARDS = [
  '暴雨躲雨', '街角地摊大甩卖', '停电的夜晚', '追同一只蝴蝶', '抢最后一个面包', '迷路时问到同一个路人',
  '捡到同一张寻物启事', '洗衣机吐出了奇怪的东西', '一起等一班永远不来的车', '被同一只狗追',
  '屋顶上看流星', '排队时被插队', '误拿了对方的包', '同时许了一个愿', '被困在电梯里',
  '一起偷听隔壁的八卦', '在算命摊前狭路相逢', '风把帽子吹走了', '找同一个失主', '半夜的面包香',
];

export function seedWorld(db: Db, officialWorkerToken: string | null) {
  const now = Date.now();
  db.tx(() => {
    for (const [uid, nickname] of [[SYSTEM_UID_WORLD, '世界'], [SYSTEM_UID_OFFICIAL, '官方保底']] as const) {
      db.run(
        `INSERT OR IGNORE INTO users (uid, nickname, is_system, created_at) VALUES (?, ?, 1, ?)`,
        uid, nickname, now,
      );
    }
    for (const [id, name, persona] of NPCS) {
      db.run(`INSERT OR IGNORE INTO npcs (npc_id, name, persona) VALUES (?, ?, ?)`, id, name, persona);
    }
    for (const [id, name, desc, bg] of LOCATIONS) {
      db.run(
        `INSERT OR IGNORE INTO locations (location_id, name, description, background) VALUES (?, ?, ?, ?)`,
        id, name, desc, bg,
      );
    }
    if (officialWorkerToken) {
      const hash = hashToken(officialWorkerToken);
      db.run(
        `INSERT INTO workers (worker_id, owner_uid, kind, name, token_hash, created_at)
         VALUES (?, ?, 'official', '官方保底 Worker', ?, ?)
         ON CONFLICT(worker_id) DO UPDATE SET token_hash = excluded.token_hash`,
        OFFICIAL_WORKER_ID, SYSTEM_UID_OFFICIAL, hash, now,
      );
    }
  });
}
