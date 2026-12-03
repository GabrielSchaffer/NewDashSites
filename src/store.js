import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { get, put } from '@vercel/blob';
import { log } from './logger.js';

const BLOB_PATH = 'painel/snapshot.json';

export function createFileStore(cachePath) {
  let current = null;

  return {
    get() {
      return current;
    },

    async load({ quiet = false } = {}) {
      try {
        const raw = await readFile(cachePath, 'utf8');
        const next = JSON.parse(raw);
        const changed = current?.atualizado_em !== next?.atualizado_em;
        current = next;
        if (!quiet || changed) {
          log('info', 'Loaded cached snapshot', {
            cachePath,
            atualizadoEm: current?.atualizado_em ?? null,
          });
        }
      } catch (error) {
        if (error.code === 'ENOENT') {
          current = null;
          log('info', 'No cached snapshot yet', { cachePath });
          return;
        }
        current = null;
        log('error', 'Failed to read cached snapshot; starting empty', {
          cachePath,
          error: error.message,
        });
      }
    },

    async save(snapshot) {
      await mkdir(path.dirname(cachePath), { recursive: true });
      const tempPath = `${cachePath}.tmp`;
      await writeFile(tempPath, JSON.stringify(snapshot));
      try {
        await rename(tempPath, cachePath);
      } catch (error) {
        if (error.code !== 'EEXIST' && error.code !== 'EPERM') {
          throw error;
        }
        await rm(cachePath, { force: true });
        await rename(tempPath, cachePath);
      }
      current = snapshot;
    },
  };
}

export function createBlobStore() {
  let current = null;

  return {
    kind: 'blob',

    get() {
      return current;
    },

    async load({ quiet = false } = {}) {
      try {
        const result = await get(BLOB_PATH, { access: 'private', useCache: false });
        if (!result || result.statusCode !== 200 || !result.stream) {
          current = null;
          if (!quiet) log('info', 'No cached snapshot yet', { store: 'blob' });
          return;
        }
        const next = JSON.parse(await new Response(result.stream).text());
        const changed = current?.atualizado_em !== next?.atualizado_em;
        current = next;
        if (!quiet || changed) {
          log('info', 'Loaded cached snapshot', {
            store: 'blob',
            atualizadoEm: current?.atualizado_em ?? null,
          });
        }
      } catch (error) {
        current = null;
        log('error', 'Failed to read cached snapshot; starting empty', {
          store: 'blob',
          error: error.message,
        });
      }
    },

    async save(snapshot) {
      await put(BLOB_PATH, JSON.stringify(snapshot), {
        access: 'private',
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'application/json',
        cacheControlMaxAge: 60,
      });
      current = snapshot;
    },
  };
}

export function createSnapshotStore({ cachePath, env = process.env }) {
  const onVercel = Boolean(env.VERCEL);
  const hasBlob = Boolean(env.BLOB_READ_WRITE_TOKEN || env.BLOB_STORE_ID);
  if (onVercel && hasBlob) return createBlobStore();
  if (onVercel) {
    log('error', 'Vercel has no Blob token; query results will not be kept');
  }
  const store = createFileStore(cachePath);
  return { ...store, kind: 'file' };
}
