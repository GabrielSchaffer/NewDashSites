import express from 'express';
import { config, QUERY_NAMES } from './config.js';
import { log } from './logger.js';
import { loadQueryCatalog } from './queryCatalog.js';
import { createSnapshotStore } from './store.js';
import { createBigQueryRunner } from './bigquery.js';
import { createRefreshService } from './refresh.js';

export function buildPayload({ snapshot, sqlByName, emAndamento, andamento = null }) {
  const body = {
    em_andamento: emAndamento,
    andamento,
    atualizado_em: snapshot?.atualizado_em ?? null,
  };

  for (const name of QUERY_NAMES) {
    const entry = snapshot?.consultas?.[name];
    body[name] = entry
      ? {
          executado_em: entry.executado_em,
          bytes_processados: entry.bytes_processados,
          duracao_ms: entry.duracao_ms,
          dados: entry.dados,
        }
      : null;
  }

  body.sql = sqlByName;
  return body;
}

export async function createApp() {
  const sqlByName = await loadQueryCatalog(config.sqlDir);
  const store = createSnapshotStore({ cachePath: config.cachePath });
  await store.load();

  const runner = createBigQueryRunner({
    billingProject: config.billingProject,
    location: config.location,
  });

  const refresh = createRefreshService({
    queryNames: QUERY_NAMES,
    sqlByName,
    runQuery: (name, sql) => runner.run(name, sql),
    saveSnapshot: (snapshot) => store.save(snapshot),
  });

  const app = express();
  app.disable('x-powered-by');
  app.set('json spaces', 2);

  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/dados', async (_req, res) => {
    try {
      if (!refresh.isRunning()) await store.load({ quiet: true });
      res.json(buildPayload({
        snapshot: store.get(),
        sqlByName,
        emAndamento: refresh.isRunning(),
        andamento: refresh.progress(),
      }));
    } catch (error) {
      log('error', 'Failed to read dashboard data', { error: error.message });
      res.status(500).json({ status: 'erro', mensagem: error.message });
    }
  });

  app.post('/api/atualizar', async (_req, res) => {
    try {
      const result = await refresh.start();
      res.json({
        status: 'concluido',
        atualizado_em: result.atualizado_em,
        consultas: result.consultas,
      });
    } catch (error) {
      if (error.code === 'IN_PROGRESS') {
        res.status(409).json({ status: 'em andamento' });
        return;
      }
      log('error', 'Refresh failed', {
        query: error.queryName ?? null,
        error: error.message,
      });
      res.status(500).json({
        status: 'erro',
        consulta: error.queryName ?? null,
        mensagem: error.message,
      });
    }
  });

  app.use(express.static(config.publicDir, {
    index: 'index.html',
    maxAge: 0,
    setHeaders(res) {
      res.setHeader('Cache-Control', 'no-cache');
    },
  }));

  return { app, sqlByName };
}

const { app } = await createApp();

export default app;

const isDirectRun = !process.env.VERCEL && process.argv[1] && process.argv[1].endsWith('server.js');

if (isDirectRun) {
  const server = app.listen(config.port, () => {
    log('info', 'Server listening', {
      port: config.port,
      billingProject: config.billingProject,
      location: config.location,
      cachePath: config.cachePath,
    });
  });
  server.requestTimeout = 15 * 60 * 1000;
  server.headersTimeout = 16 * 60 * 1000;
}
