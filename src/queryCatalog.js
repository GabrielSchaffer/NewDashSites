import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { QUERY_NAMES } from './config.js';

export async function loadQueryCatalog(sqlDir) {
  const sqlByName = {};
  for (const name of QUERY_NAMES) {
    const filePath = path.join(sqlDir, `${name}.sql`);
    const sql = await readFile(filePath, 'utf8');
    if (!sql.trim()) {
      throw new Error(`SQL file is empty: ${filePath}`);
    }
    sqlByName[name] = sql;
  }
  return sqlByName;
}
