import { loadConfig } from './config.ts';
import { buildApp } from './app.ts';

const config = loadConfig();
const { app } = await buildApp(config, { logger: true });
await app.listen({ port: config.port, host: config.host });
app.log.info(
  `数据目录 ${config.dataDir}；最短流浪 ${config.minWanderSec}s，随缘规则 ${config.outingRulesMode}` +
  `（邀约 ${Math.round(config.soloInviteRate * 100)}%/${config.soloInviteWaitSec}s，随缘兜底 ${config.pairTimeoutSec}s，连独行保护 ${config.consecutiveSoloTimeoutSec}s），` +
  `Worker 独立性 ${config.workerIndependence}，官方保底 Worker ${config.officialWorkerToken ? '已启用' : '未启用'}`,
);
