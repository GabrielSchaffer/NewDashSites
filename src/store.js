import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { log } from './logger.js';

export function createFileStore(cachePath) {
  let current = null;

  return {
    get() {
      return current;
    },

    async load() {
      try {
        const raw = await readFile(cachePath, 'utf8');
        current = JSON.parse(raw);
        log('info', 'Loaded cached snapshot', {
          cachePath,
          atualizadoEm: current?.atualizado_em ?? null,
        });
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
