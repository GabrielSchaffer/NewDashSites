import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { QUERY_NAMES, config } from './config.js';
import { loadQueryCatalog } from './queryCatalog.js';
import { createRefreshService } from './refresh.js';
import { buildPayload } from './server.js';
import { createFileStore } from './store.js';

test('second refresh is rejected while the first is still running', async () => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const saved = [];

  const service = createRefreshService({
    queryNames: ['mensal'],
    sqlByName: { mensal: 'SELECT 1' },
    runQuery: async () => {
      await gate;
      return {
        executado_em: '2026-11-24T12:00:00.000Z',
        bytes_processados: 42,
        duracao_ms: 5,
        job_id: 'job-1',
        dados: [{ valor: 1 }],
      };
    },
    saveSnapshot: async (snapshot) => {
      saved.push(snapshot);
    },
  });

  const first = service.start();
  assert.deepEqual(service.progress(), {
    consultas: ['mensal'],
    concluidas: [],
    atual: 'mensal',
  });
  await assert.rejects(service.start(), (error) => {
    assert.equal(error.code, 'IN_PROGRESS');
    assert.equal(error.message, 'em andamento');
    return true;
  });

  release();
  const result = await first;

  assert.equal(result.consultas.length, 1);
  assert.equal(result.consultas[0].bytes_processados, 42);
  assert.equal(saved.length, 1);
  assert.equal(service.isRunning(), false);
  assert.equal(service.progress(), null);
});

test('a failed query does not replace the saved snapshot', async () => {
  const saved = [];
  const service = createRefreshService({
    queryNames: ['mensal', 'canais'],
    sqlByName: { mensal: 'SELECT 1', canais: 'SELECT 2' },
    runQuery: async (name) => {
      if (name === 'canais') {
        throw new Error('dataset not found');
      }
      return {
        executado_em: '2026-11-24T12:00:00.000Z',
        bytes_processados: 10,
        duracao_ms: 1,
        job_id: 'job-1',
        dados: [],
      };
    },
    saveSnapshot: async (snapshot) => {
      saved.push(snapshot);
    },
  });

  await assert.rejects(service.start(), (error) => {
    assert.equal(error.code, 'QUERY_FAILED');
    assert.equal(error.queryName, 'canais');
    return true;
  });
  assert.equal(saved.length, 0);
  assert.equal(service.isRunning(), false);
});

test('payload exposes the eight query keys and the original SQL', () => {
  const sqlByName = {
    mensal: 'SELECT mensal',
    canais: 'SELECT canais',
    templates: 'SELECT templates',
    base_hoje: 'SELECT base',
    csat_mensal: 'SELECT csat',
    piloto_whatsapp: 'SELECT piloto',
    pararam_leads: 'SELECT pararam',
    upsell_funil: 'SELECT upsell',
  };

  const payload = buildPayload({
    snapshot: {
      atualizado_em: '2026-11-24T12:00:00.000Z',
      consultas: {
        mensal: {
          executado_em: '2026-11-24T12:00:01.000Z',
          bytes_processados: 99,
          duracao_ms: 8,
          dados: [{ mes: '2026-11' }],
        },
      },
    },
    sqlByName,
    emAndamento: false,
  });

  assert.equal(payload.atualizado_em, '2026-11-24T12:00:00.000Z');
  assert.deepEqual(payload.mensal.dados, [{ mes: '2026-11' }]);
  assert.equal(payload.canais, null);
  assert.equal(payload.sql.mensal, 'SELECT mensal');
  assert.equal(payload.sql.upsell_funil, 'SELECT upsell');
});

test('catalog serves the sql files byte for byte', async () => {
  const catalog = await loadQueryCatalog(config.sqlDir);
  assert.deepEqual(Object.keys(catalog), QUERY_NAMES);
  for (const name of QUERY_NAMES) {
    const file = await readFile(path.join(config.sqlDir, `${name}.sql`), 'utf8');
    assert.equal(catalog[name], file);
  }
});

test('file store round-trips the snapshot', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'painel-loft-'));
  const cachePath = path.join(dir, 'snapshot.json');
  try {
    const store = createFileStore(cachePath);
    await store.load();
    assert.equal(store.get(), null);

    await store.save({
      atualizado_em: '2026-11-24T12:00:00.000Z',
      consultas: { mensal: { dados: [{ sites: 2528 }] } },
    });

    const reloaded = createFileStore(cachePath);
    await reloaded.load();
    assert.equal(reloaded.get().consultas.mensal.dados[0].sites, 2528);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
