import { loadConfig } from './config.ts';
import { buildApp } from './app.ts';

const config = loadConfig();
const { app } = await buildApp(config, { logger: true });
await app.listen({ port: config.port, host: config.host });
app.log.info(
  `数据目录 ${config.dataDir}；最短流浪 ${config.minWanderSec}s，配对超时 ${config.pairTimeoutSec}s，` +
  `Worker 独立性 ${config.workerIndependence}，官方保底 Worker ${config.officialWorkerToken ? '已启用' : '未启用'}`,
);
