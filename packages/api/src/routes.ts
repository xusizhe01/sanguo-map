import type { FastifyInstance } from 'fastify';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');

/** 缓存已加载的 JSON 文件 */
const cache = new Map<string, unknown>();

async function loadJSON<T = unknown>(filename: string): Promise<T> {
  if (cache.has(filename)) return cache.get(filename) as T;
  const filePath = path.join(DATA_DIR, filename);
  const content = await readFile(filePath, 'utf8');
  const data = JSON.parse(content) as T;
  cache.set(filename, data);
  return data;
}

export function registerRoutes(app: FastifyInstance) {
  // 健康检查
  app.get('/health', async () => ({ status: 'ok', service: 'sanguo-map-api' }));

  // ===== 地理数据端点 =====

  app.get('/geo/commanderies', async (_req, reply) => {
    const data = await loadJSON('commanderies.geojson');
    reply.send(data);
  });

  app.get('/geo/states', async (_req, reply) => {
    const data = await loadJSON('states.geojson');
    reply.send(data);
  });

  app.get('/geo/counties', async (_req, reply) => {
    const data = await loadJSON('counties.geojson');
    reply.send(data);
  });

  app.get('/geo/rivers', async (_req, reply) => {
    const data = await loadJSON('rivers.geojson');
    reply.send(data);
  });

  app.get('/geo/lakes', async (_req, reply) => {
    const data = await loadJSON('lakes.geojson');
    reply.send(data);
  });

  // ===== 势力数据端点 =====

  app.get<{ Querystring: { year?: string } }>('/factions', async (req, reply) => {
    const yearStr = req.query.year;
    const year = yearStr ? parseInt(yearStr, 10) : 190;

    if (isNaN(year) || year < 160 || year > 220) {
      return reply.status(400).send({ error: '年份应在 160-220 之间' });
    }

    const allFactions = await loadJSON<Record<string, Record<string, string>>>('faction-years.json');
    const yearData = allFactions[String(year)];

    if (!yearData) {
      return reply.status(404).send({ error: `未找到 ${year} 年的势力数据` });
    }

    reply.send({ year, factions: yearData });
  });

  app.get('/factions/colors', async (_req, reply) => {
    const colors = await loadJSON('faction-colors.json');
    reply.send(colors);
  });

  app.get('/factions/years', async (_req, reply) => {
    const allFactions = await loadJSON<Record<string, unknown>>('faction-years.json');
    const years = Object.keys(allFactions).map(Number).sort((a, b) => a - b);
    reply.send({ years, min: years[0], max: years[years.length - 1] });
  });
}
