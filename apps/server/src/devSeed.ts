// 演示数据：通过 HTTP 接口给正在运行的服务器塞一户中文邻居、一户英文邻居和一个写手。
//   npm run seed:demo
// 注意：邻居宠物名字已与世界 NPC（老白、小卷等）错开，避免撞名。

const server = process.env.PETS_SERVER ?? 'http://127.0.0.1:8787';

async function call<T = any>(
  method: string,
  path: string,
  token: string | null,
  body?: unknown,
  lang: 'zh' | 'en' = 'zh',
): Promise<T> {
  const res = await fetch(server + path, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-lang': lang,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(data)}`);
  return data as T;
}

async function neighbor(
  nickname: string,
  pet: Record<string, string>,
  items: [string, string, string][],
  secret: string,
  tip: string,
  goOut: boolean,
  lang: 'zh' | 'en',
) {
  const { token } = await call<{ token: string }>('POST', '/api/auth/register', null, { nickname }, lang);
  await call('POST', '/api/pets', token, pet, lang);
  const ids: string[] = [];
  for (const [name, description, wish] of items) {
    ids.push((await call<{ item_id: string }>('POST', '/api/items', token, { name, description, wish_text: wish }, lang)).item_id);
  }
  const { secret_id } = await call<{ secret_id: string }>('POST', '/api/secrets', token, { text: secret }, lang);
  if (goOut) await call('POST', '/api/outings', token, { mode: 'pair', item_ids: ids.slice(0, 2), secret_id, tip, lang }, lang);
  return token;
}

const zhToken = await neighbor(
  '团子家',
  {
    name: '麻薯',
    personality: '爱面子的失眠小猫，嘴上嫌弃一切花里胡哨的东西，其实偷偷怕黑，心软得一塌糊涂',
    catchphrase: '这可不太体面',
    hidden_obsession: '死活坚信只要找到一颗足够圆的东西压在枕头底下，今晚就能一觉睡到天亮',
  },
  [
    ['缺口白瓷杯', '杯沿磕掉一个小月牙，麻薯坚称是月亮半夜下来咬了一口', '想装一次真正的星光'],
    ['半截旧粉笔', '在楼道角落捡回来的，沾着一点薄荷糖味，画过半个歪歪扭扭的圈', '想去有风的屋顶晒晒太阳'],
    ['停摆小闹钟', '指针永远卡在凌晨三点十七分，摇一摇会发出像打呼噜一样的咔哒声', '想重新当一次有用的闹钟'],
  ],
  '我家主人每天半夜蹑手蹑脚偷吃冰箱里的焦糖布丁，吃完还把勺子冲干净以为我没看见',
  '看到圆滚滚的东西别急着冲上去，先淡定砍两句价',
  true,
  'zh',
);

const enToken = await neighbor(
  'Waffle House',
  {
    name: 'Mochi',
    personality: 'A proud, easily-startled shiba who acts like a seasoned street detective, secretly melts at a single compliment, and gets lost in hallways he has walked a hundred times',
    catchphrase: 'statistically speaking',
    hidden_obsession: 'Convinced every squeaky or shiny object is a clue to who stole his favorite sock last winter',
  },
  [
    ['Crumpled Postcard', 'Smells faintly of rain and buttered toast; the address smudged into a shape that looks like a duck', 'Wants to travel farther than the corner store'],
    ['Tiny Brass Bell', 'Only rings when you are trying very hard to be sneaky', 'Wants to make someone laugh by accident'],
  ],
  'My human practices dramatic acceptance speeches in the bathroom mirror while holding a hairbrush',
  'Do not trade away the brass bell unless the other guy looks really trustworthy',
  true,
  'en',
);

const { token: writerUser } = await call<{ token: string }>('POST', '/api/auth/register', null, { nickname: '热心写手' });
const { token: workerToken } = await call<{ token: string }>('POST', '/api/workers', writerUser, { name: '演示写手' });

console.log(`
演示数据已就绪（服务器 ${server}）：
  - 中文邻居「麻薯」已结伴出门，在街角等偶遇
  - 英文邻居「Mochi」已结伴出门，在街角等偶遇（可测试同语优先或跨语双语罗生门）

把演示写手的接单地址添加到 MCP 客户端后，输入「开始助力」：
  ${server}/mcp/${workerToken}

邻居登录令牌：
  中文邻居（麻薯）：${zhToken}
  英文邻居（Mochi）：${enToken}
  热心写手：        ${writerUser}
`);
