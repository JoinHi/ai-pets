# 在线修改故事小铺的 MCP 助力规则

首次启动含此功能的服务版本时，应用会自动建表。以后修改下列规则无需重新部署、重启或更新玩家的 MCP 配置。每个游戏数据库独立保存规则。命令只在服务器本地运行，没有公网管理接口。

## 查看、预览、发布

在项目根目录用游戏服务账号运行。确保 `DATA_DIR` 指向运行中的游戏使用的目录，开发环境默认是仓库下的 `data`。命令不会新建游戏数据库。

```bash
npm run mcp:rules -- show
npm run mcp:rules -- check '{"report_every":5,"hourly_limit":30}'
npm run mcp:rules -- set '{"report_every":5,"hourly_limit":30}' 0
```

`check` 只预览合并后的设置。最后一行假设预览返回的 `based_on` 是 0。请按实际版本填写，若期间有人改过规则，发布会失败。省略最后的版本号会直接合并到当前版本。成功后返回新版本和完整设置。

在现有服务器目录布局下，等价的查看命令为

```bash
sudo -u bagua env DATA_DIR=/var/lib/bagua /opt/bagua/node/bin/node /opt/bagua/current/apps/server/src/manageMcpRules.ts show
```

将末尾的 `show` 换成其他子命令即可。判断连接是否指向同一套规则时，可对照故事小铺显示的版本和 `my_stats` 回执。小铺打开期间每 10 秒刷新一次。

## 常用操作

```bash
# 暂停或恢复接新单
npm run mcp:rules -- set '{"maintenance":true}'
npm run mcp:rules -- set '{"maintenance":false}'

# 推荐在当前对话写作，每完成 3 单汇报一次
npm run mcp:rules -- set '{"prefer_isolated_agent":false,"report_every":3}'

# 只改中文日记和英文分幕，其他工序和语言保留原值。check 和 set 都接受标准输入
npm run mcp:rules -- set - <<'JSON'
{
  "writing": {
    "diary": { "zh": "从宠物记错的一个小细节写起，结尾留一句没说完的话。" },
    "scene": { "en": "Let gestures carry the tension. Keep dialogue brief." }
  }
}
JSON

# 分别清除中文日记偏好、所有分幕偏好，或全部额外写作偏好
npm run mcp:rules -- set '{"writing":{"diary":{"zh":null}}}'
npm run mcp:rules -- set '{"writing":{"scene":null}}'
npm run mcp:rules -- set '{"writing":null}'
```

## 生效时机

| 字段 | 默认值和范围 | 效果 |
|---|---|---|
| `maintenance` | `false`，布尔值 | 设为 `true` 时服务端暂停派发新的 MCP 任务。已有任务仍可取回、重交和归还 |
| `hourly_limit` | `null` 沿用 `MCP_MAX_JOBS_PER_HOUR`，默认 60。可设 0–10000 的整数 | 每账号最近一小时的接单上限，0 不限。下调不收回已有任务 |
| `lock_sec` | `null` 沿用 `MCP_LOCK_SEC`，默认 900。可设 30–3600 的整数 | 新领任务的锁定秒数。已有锁的到期时间不变 |
| `claim_wait_sec` | 20，整数 0–30 | 无单时单次请求最多等待的秒数。0 表示立即返回 |
| `prefer_isolated_agent` | `true`，布尔值 | 推荐每单新建独立写手。设为 `false` 时主助手在当前对话写作 |
| `report_every` | 1，整数 1–100 | 主助手每成功交稿多少单汇报一次，结束时补报 |
| `writing` | 空对象 | 按工序、语言追加文风偏好，随领单版本固定 |

`writing` 支持 `all` 和各工序 `outline`、`outline_pick`、`scene`、`secret`、`diary`、`polish`、`lore`、`review`、`memory`。每种语言（`zh` 或 `en`）限 600 字符的单行文字。任务先读目标语言的全局偏好，再读同语言的工序偏好。偏好会发给玩家的助手，请勿填写密钥或私人信息。

- 服务端在每次请求时读库。等待中的领单请求最多每 2 秒复查一次。维护结束后，已经停止的助力要由玩家再次发起。
- 领单返回的 `version` 是当前运营规则版本，`writing_version` 是本次锁定的写作偏好版本。重取同一笔未到期任务保留原偏好。任务回到队列后再次分配时采用最新偏好。
- 助手通过文字和结构化回执获取下一步。隔离上下文和汇报频率由客户端执行，MCP 无法强制清空对话。工具权限、交稿格式、校验和结算逻辑仍由代码控制。

## 查历史和回滚

```bash
npm run mcp:rules -- history
npm run mcp:rules -- show 1
npm run mcp:rules -- rollback 1 3
```

`history` 列出最近 50 次发布，`show 1` 查看版本 1 的完整配置。示例最后一行要求当前版本为 3，将版本 1 的配置重新发布为版本 4。用 `rollback 0` 恢复内置默认配置。回滚不删除历史，也不会撤销稿件、奖励或改变已锁定任务的文风。
