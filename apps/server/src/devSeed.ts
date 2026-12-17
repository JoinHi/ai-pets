// 演示数据：通过 HTTP 接口给正在运行的服务器塞两户邻居和一个写手。
//   npm run seed:demo
// 之后在浏览器里注册、捏宠物、做两件礼物、结伴出门，就会和邻居家的宠物配对；
// 再用脚本打印出的命令启动一个 mock Worker，整场奇遇就会被写出来。

const server = process.env.PETS_SERVER ?? 'http://127.0.0.1:8787';

async function call<T = any>(method: string, path: string, token: string | null, body?: unknown): Promise<T> {
  const res = await fetch(server + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(data)}`);
  return data as T;
}

async function neighbor(nickname: string, pet: Record<string, string>, items: [string, string, string][], secret: string, goOut: boolean) {
  const { token } = await call<{ token: string }>('POST', '/api/auth/register', null, { nickname });
  await call('POST', '/api/pets', token, pet);
  const ids: string[] = [];
  for (const [name, description, wish] of items) {
    ids.push((await call<{ item_id: string }>('POST', '/api/items', token, { name, description, wish_text: wish })).item_id);
  }
  const { secret_id } = await call<{ secret_id: string }>('POST', '/api/secrets', token, { text: secret });
  if (goOut) await call('POST', '/api/outings', token, { mode: 'pair', item_ids: ids.slice(0, 2), secret_id, tip: '见到圆的东西别犹豫' });
  return token;
}

const owlToken = await neighbor(
  '猫头鹰家',
  { name: '星星眼', personality: '严重失眠的猫头鹰，表面高冷，其实很怕黑', catchphrase: '按星图来说', hidden_obsession: '坚信所有圆形的东西都能帮它睡个好觉' },
  [
    ['缺口的茶杯', '杯沿缺了一个口，据说是被月亮咬的', '想装一次真正的星光'],
    ['发霉的粉笔', '在楼道里捡的，画过一个没画完的阵法', '想被一只会飞的宠物收留'],
    ['旧闹钟', '永远停在三点十七分，不走也不响', '想再响一次'],
  ],
  '我家主人每天半夜偷吃冰箱里的布丁，还以为我不知道',
  true,
);

const hedgehogToken = await neighbor(
  '刺猬家',
  { name: '小卷', personality: '迷路专家，社交恐惧但爱打听八卦', catchphrase: '你认识收件人吗', hidden_obsession: '想把一封寄出四年的信送到' },
  [
    ['皱巴巴的信封', '收件人地址被雨水泡糊了，只剩一个“柒”字', '想被送到'],
    ['半块橡皮', '擦过很多错别字，自己也被擦得很瘦', '想认识一支新铅笔'],
  ],
  '我家主人在阳台偷偷练习跳舞，还对着晾衣杆鞠躬',
  false,
);

const { token: writerUser } = await call<{ token: string }>('POST', '/api/auth/register', null, { nickname: '热心写手' });
const { token: workerToken } = await call<{ token: string }>('POST', '/api/workers', writerUser, { name: '演示写手的电脑' });

console.log(`
演示数据已就绪（服务器 ${server}）：
  - “猫头鹰家”的星星眼已经结伴出门，在流浪池里等偶遇
  - “刺猬家”的小卷在家

接下来：
  1. 在浏览器里注册，捏一只宠物，做两件礼物，选“结伴奇遇”出门
  2. 启动一个 mock 写手，把奇遇写出来：

     node apps/worker/src/main.ts --server ${server} --token ${workerToken} --mock

想用邻居的身份登录看看，可以在欢迎页粘贴令牌：
  猫头鹰家：${owlToken}
  刺猬家：  ${hedgehogToken}
  热心写手：${writerUser}
`);
