const JSON_ENV_NAMES = [
  'GOOGLE_SERVICE_ACCOUNT_JSON',
  'GOOGLE_CREDENTIALS',
  'GCP_SERVICE_ACCOUNT_JSON',
  'SERVICE_ACCOUNT_JSON',
];

export function parseServiceAccount(raw) {
  let text = String(raw || '').trim();
  if (!text) return null;
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
    text = text.slice(1, -1).trim();
  }
  if (!text.startsWith('{')) {
    const decoded = Buffer.from(text, 'base64').toString('utf8').trim();
    if (decoded.startsWith('{')) text = decoded;
  }
  if (!text.startsWith('{')) return null;

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed.client_email !== 'string' || typeof parsed.private_key !== 'string') {
    return null;
  }
  parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
  return parsed;
}

export function readServiceAccount(env = process.env) {
  const candidates = [];
  const pathOrJson = env.GOOGLE_APPLICATION_CREDENTIALS;
  if (pathOrJson && pathOrJson.trim().startsWith('{')) candidates.push(pathOrJson);
  for (const name of JSON_ENV_NAMES) {
    if (env[name]) candidates.push(env[name]);
  }
  for (const raw of candidates) {
    const parsed = parseServiceAccount(raw);
    if (parsed) return parsed;
  }
  return null;
}
