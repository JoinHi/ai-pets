# 登录、放号和备份操作手册

## 首次接入

1. 按 [LINUX DO Connect 官方说明](https://wiki.linux.do/Community/LinuxDoConnect) 申请应用，登记完整回调 `https://game.luminthra.com/api/auth/linuxdo/callback`。其他部署把域名改成自己的站点。
2. 在生产机受限的环境文件中填写 `PUBLIC_ORIGIN=https://game.luminthra.com`、`LINUXDO_CLIENT_ID` 和 `LINUXDO_CLIENT_SECRET`。自行部署务必显式设置站点来源。应用密钥只放服务端。移除旧的 `INVITE_CODE`，共享码不再接受。
3. 可选启用 [Turnstile](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)。为游戏域名创建 Managed 组件，同时配置 `TURNSTILE_SITE_KEY` 和 `TURNSTILE_SECRET`。服务端要求 Siteverify 成功、域名匹配且 action 为 register。仅首次创建玩家需要验证。任意一对凭据只设置一项时服务会拒绝启动。
4. 配置改变后重启游戏。检查 `GET /api/auth/status` 的 `linuxdo`、`mode`、`reason` 和 `development`，生产必须为 `development=false`。默认开放注册，先用测试身份走通授权、免码注册、退出和再次登录。不要将测试库或真实凭据放入发布包。
5. 未配置 LINUX DO 时，生产使用昵称注册，登录钥匙只展示一次。每 IP 10 分钟最多尝试 15 次，每小时最多成功注册 3 人。配置 LINUX DO 后新玩家须先授权，已有钥匙仍可登录。开发环境使用 `npm run dev`，在浏览器访问 `http://localhost:5173`。切勿把开发服务反代到公网。

## 如何放号

在项目根目录以游戏服务用户运行，设置与服务一致的 `DATA_DIR` 和注册参数。命令只操作该数据库，无公网管理接口。第一次运行前先启动新版本完成迁移。服务器上可将下列命令中的 `node apps/server/src/admissions.ts` 替换为 `sudo -u bagua env DATA_DIR=/var/lib/bagua /opt/bagua/node/bin/node /opt/bagua/current/apps/server/src/admissions.ts`。

```sh
# 查看总名额、今日名额及当前占用
node apps/server/src/admissions.ts status
# 恢复默认开放注册，累计 1000 人，无每日限额，无等级或邀请码要求
node apps/server/src/admissions.ts set open 1000 0
# 查看已主动预约的身份
node apps/server/src/admissions.ts waitlist
```

以下命令仅供以后切换邀请制时参考。

```sh
node apps/server/src/admissions.ts set invite 1000 0
# 签发 5 个一次性码，有效期 7 天。输出为管理 ID 和邀请码，仅发给玩家第二列
node apps/server/src/admissions.ts issue 5 7
# 给指定 LINUX DO 数字 ID 发 1 个 7 天码
node apps/server/src/admissions.ts issue 1 7 12345
node apps/server/src/admissions.ts list
node apps/server/src/admissions.ts revoke inv_替换成管理ID
```

| 模式 | 新玩家规则 |
|---|---|
| closed | 暂停注册和预约 |
| waitlist | 只接受已授权身份预约，不创建游戏账号 |
| invite | 每个账号都需要有效邀请码 |
| limited | LINUX DO 默认 LV1 起可直接注册，低等级须有邀请码 |
| open | 昵称注册或已授权用户注册，取决于是否配置 LINUX DO |

- `set 模式 总上限 每日上限` 立即写入数据库，优先于环境变量。生产初始值为 open / 1000 / 0，0 表示对应上限无限制。每日按北京时间零点重置。查看状态时如果从未执行过 set，请确保命令行与游戏读取相同的环境变量。
- 全服上限包含旧用户，排除系统账号。发码不会预留名额。满额后只能预约，管理员扩大限额并切回可注册模式后再登录。预约不发送通知。旧玩家登录和绑定均不占新增名额。
- 只保存邀请码摘要。管理 ID 用于撤销，不能兑换。定向邀请要求认证身份相符。只有需要邀请时才核销邀请码。一次注册在一个 SQLite 写事务中核对名额、按需核销邀请、关联身份、发放 300 粒干粮并签发会话，失败时整体回滚。
- 每 IP 每分钟可发起 10 次授权，10 分钟内至多 10 次旧钥匙尝试，单个身份 10 分钟内最多尝试 5 次注册。频率计数保存在进程内，重启会重置。总名额、每日名额和邀请码持久化。共享出口较多时注意误限。
- 每个账号每天最多上传 20 MiB，上传按 UTC 日统计。MCP 各把钥匙共享每小时任务上限和每分钟 180 次请求上限。

## 迁移和安全

- 旧玩家先用原钥匙进入已有小屋，确认保存后通过菜单里的「小屋钥匙卡」绑定 LINUX DO。绑定成功立即废止原钥匙和其他设备会话。已绑定别人的身份不能抢绑，不按昵称或邮箱自动合并账号。请在新建账号前完成绑定。
- 登录使用服务端授权码交换、浏览器绑定的单次 state、S256 PKCE。授权和待注册状态有效期各 10 分钟，重启需重新授权。只保留提供方和稳定用户 ID 的关联。GitHub 已预留身份字段，尚未开放入口。生产会话用 Secure、HttpOnly、SameSite=Lax 的主机 Cookie，30 天过期，至多 10 台设备。退出撤销本机会话。浏览器写请求携带 X-Pets 头并检查 Origin。
- 默认 Node 进程直接请求固定 HTTPS 端点。受限的 systemd 部署保留主进程仅访问本机的规则，通过 `AUTH_SOCKET=/run/bagua-auth.sock` 连接独立的 bagua-auth.socket 和 bagua-auth.service。只允许 LINUX DO 换令牌、读取资料、Turnstile 验证三个固定端点，禁止重定向。先检查 socket 已启动，再做真实授权。
- 信任代理仅在本机反代覆盖 X-Forwarded-For 时开启。Nginx 按 [Cloudflare 公布的网段](https://www.cloudflare.com/ips/) 信任 CF-Connecting-IP，更新网段后重新验证。访问日志不记录路径、查询或 Referer。检查上游日志和历史存档，对曾出现在 URL 的 MCP 钥匙执行换新并更新客户端。优先使用 `POST /mcp` 和 Bearer 头。
- 系统部署文件在本机忽略跟踪的 deploy 目录，部署前检查 `nginx -t` 和 systemd 单元。仅拉取 Git 仓库不会带上本机部署配置。

## 备份和恢复

- 使用独立目录执行 `DATA_DIR=./data BACKUP_DIR=./backups node apps/server/src/backup.ts`。默认保留三份完整数据库快照，`BACKUP_KEEP` 可调整。每次对快照做 integrity_check，增量复制图片，完成后才轮换旧快照。部署脚本在迁移前另做一次快照。第一次缩短保留期前，将需要长期保留的历史快照归档到独立位置。
- 本机快照无法防止整机故障。生产可将备份目录挂载到独立加密存储，或由独立备份服务将已完成的快照和 uploads 同步到异机。不要公开快照或上传含密钥的环境文件。异机服务和访问凭据需独立配置。
- 恢复演练请用新的空目录，把指定快照复制为 pets.db，并复制 uploads。勿混入旧的 -wal、-shm 文件。以隔离端口和临时 DATA_DIR 启动，核对用户、宠物、干粮、邀请码和图片。正式切换前停写并保留原库，清理恢复库中的 sessions，检查回滚期间已用或已撤销的邀请码和 Worker 钥匙，避免旧凭据重新生效。
