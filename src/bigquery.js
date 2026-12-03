import { BigQuery } from '@google-cloud/bigquery';
import { missingCredentialMessage, readServiceAccount } from './googleCredentials.js';
import { log } from './logger.js';

function normalizeValue(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'bigint') return Number(value);
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(normalizeValue);
  if (typeof value === 'object') {
    if (Object.keys(value).length === 1 && Object.prototype.hasOwnProperty.call(value, 'value')) {
      return normalizeValue(value.value);
    }
    const normalized = {};
    for (const [key, nested] of Object.entries(value)) {
      normalized[key] = normalizeValue(nested);
    }
    return normalized;
  }
  return value;
}

export function createBigQueryRunner({ billingProject, location, credentials = readServiceAccount() }) {
  const client = new BigQuery({
    projectId: billingProject,
    ...(credentials ? { credentials } : {}),
  });
  if (credentials?.client_email) {
    log('info', 'BigQuery using service account', {
      clientEmail: credentials.client_email,
      billingProject,
    });
  } else if (credentials?.type === 'authorized_user') {
    log('info', 'BigQuery using the signed-in user credential', { billingProject });
  }

  return {
    async run(name, sql) {
      if (!credentials && process.env.VERCEL) {
        throw new Error(missingCredentialMessage());
      }
      const startedAt = Date.now();
      const [job] = await client.createQueryJob({
        query: sql,
        location,
        useLegacySql: false,
        labels: {
          app: 'painel_loft_sites',
          query: name,
        },
      });

      const [rows] = await job.getQueryResults();
      const [metadata] = await job.getMetadata();
      const bytesProcessed = Number(metadata?.statistics?.query?.totalBytesProcessed ?? 0);
      const durationMs = Date.now() - startedAt;
      const dados = rows.map((row) => normalizeValue(row));

      log('info', 'BigQuery query finished', {
        query: name,
        jobId: job.id,
        bytesProcessed,
        rows: dados.length,
        durationMs,
        billingProject,
        location,
      });

      return {
        executado_em: new Date().toISOString(),
        bytes_processados: bytesProcessed,
        duracao_ms: durationMs,
        job_id: job.id,
        dados,
      };
    },
  };
}
