import Fastify from 'fastify';
import cors from '@fastify/cors';
import { registerRoutes } from './routes.js';

const PORT = Number(process.env.PORT) || 3001;
const HOST = process.env.HOST || '0.0.0.0';

async function main() {
  const app = Fastify({ logger: true });

  await app.register(cors, { origin: true });

  registerRoutes(app);

  await app.listen({ port: PORT, host: HOST });
  console.log(`🏯 三国地图 API 服务已启动: http://localhost:${PORT}`);
}

main().catch((err) => {
  console.error('启动失败:', err);
  process.exit(1);
});
