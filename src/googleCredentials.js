const PREFERRED_ENV_NAMES = [
  'GOOGLE_SERVICE_ACCOUNT_JSON',
  'GOOGLE_CREDENTIALS',
  'GCP_SERVICE_ACCOUNT_JSON',
  'SERVICE_ACCOUNT_JSON',
  'GOOGLE_APPLICATION_CREDENTIALS',
  'GOOGLE_APPLICATION_CREDENTIALS_JSON',
  'GCP_CREDENTIALS',
  'GOOGLE_CLOUD_KEY',
];

function clean(raw) {
  return String(raw || '').replace(/^\uFEFF/, '').trim();
}

function escapeNewlinesInsideStrings(text) {
  let out = '';
  let inString = false;
  let escaped = false;
  for (const char of text) {
    if (!inString) {
      if (char === '"') inString = true;
      out += char;
      continue;
    }
    if (escaped) {
      out += char;
      escaped = false;
      continue;
    }
    if (char === '\\') {
      out += char;
      escaped = true;
      continue;
    }
    if (char === '"') {
      inString = false;
      out += char;
      continue;
    }
    if (char === '\n') {
      out += '\\n';
      continue;
    }
    if (char === '\r') continue;
    out += char;
  }
  return out;
}

function parseJsonObject(text) {
  try {
    return JSON.parse(text);
  } catch {
    try {
      return JSON.parse(escapeNewlinesInsideStrings(text));
    } catch {
      return null;
    }
  }
}

export function parseServiceAccount(raw) {
  let text = clean(raw);
  if (!text) return null;
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
    text = text.slice(1, -1).trim();
  }
  if (!text.startsWith('{')) {
    const decoded = clean(Buffer.from(text, 'base64').toString('utf8'));
    if (decoded.startsWith('{')) text = decoded;
  }
  if (!text.startsWith('{')) return null;

  const parsed = parseJsonObject(text);
  if (!parsed) return null;
  if (typeof parsed.client_email === 'string' && typeof parsed.private_key === 'string') {
    parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
    return parsed;
  }
  if (
    parsed.type === 'authorized_user'
    && typeof parsed.client_id === 'string'
    && typeof parsed.client_secret === 'string'
    && typeof parsed.refresh_token === 'string'
  ) {
    return parsed;
  }
  return null;
}

function relevantEnvNames(env) {
  return Object.keys(env).filter((name) => {
    if (!env[name]) return false;
    if (PREFERRED_ENV_NAMES.includes(name)) return true;
    if (/google|gcp|credential|service.?account|sa_key|sa_json/i.test(name)) return true;
    const value = String(env[name]);
    return value.includes('client_email') && value.includes('private_key');
  });
}

export function credentialEnvNames(env = process.env) {
  return relevantEnvNames(env);
}

export function readServiceAccount(env = process.env) {
  const email = env.GOOGLE_CLIENT_EMAIL || env.GCP_CLIENT_EMAIL;
  const key = env.GOOGLE_PRIVATE_KEY || env.GCP_PRIVATE_KEY;
  if (email && key) {
    return {
      client_email: email,
      private_key: String(key).replace(/\\n/g, '\n'),
    };
  }

  const names = relevantEnvNames(env);
  const ordered = [
    ...PREFERRED_ENV_NAMES.filter((name) => names.includes(name)),
    ...names.filter((name) => !PREFERRED_ENV_NAMES.includes(name)),
  ];
  for (const name of ordered) {
    const parsed = parseServiceAccount(env[name]);
    if (parsed) return parsed;
  }
  return null;
}

export function missingCredentialMessage(env = process.env) {
  const names = credentialEnvNames(env);
  if (!names.length) {
    return 'Falta a variável GOOGLE_SERVICE_ACCOUNT_JSON com o JSON da conta de serviço. Depois de salvar, faça um novo deploy.';
  }
  return `A chave do BigQuery não pôde ser lida a partir de: ${names.join(', ')}. Cole o JSON completo da conta de serviço na variável GOOGLE_SERVICE_ACCOUNT_JSON e faça um novo deploy.`;
}
