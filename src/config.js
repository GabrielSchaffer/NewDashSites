import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const QUERY_NAMES = [
  'mensal',
  'canais',
  'templates',
  'base_hoje',
  'csat_mensal',
  'piloto_whatsapp',
  'pararam_leads',
  'upsell_funil',
  'meta_imoveis',
  'status_30d',
];

export const config = {
  port: Number(process.env.PORT || 3000),
  billingProject: process.env.BIGQUERY_BILLING_PROJECT || 'loft-data-llm-workloads',
  location: process.env.BIGQUERY_LOCATION || 'US',
  cachePath: path.resolve(process.env.CACHE_PATH || path.join(rootDir, 'data', 'snapshot.json')),
  sqlDir: path.join(rootDir, 'sql'),
  publicDir: path.join(rootDir, 'public'),
};
