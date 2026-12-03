import assert from 'node:assert/strict';
import test from 'node:test';
import { parseServiceAccount, readServiceAccount } from './googleCredentials.js';

const account = {
  client_email: 'painel@example.iam.gserviceaccount.com',
  private_key: '-----BEGIN PRIVATE KEY-----\\nline\\n-----END PRIVATE KEY-----\\n',
};

test('service account JSON accepts escaped newlines in the private key', () => {
  const parsed = parseServiceAccount(JSON.stringify(account));
  assert.equal(parsed.client_email, account.client_email);
  assert.equal(parsed.private_key.includes('\n'), true);
  assert.equal(parsed.private_key.includes('\\n'), false);
});

test('service account JSON keeps a private key that was pasted with real line breaks', () => {
  const raw = `{
    "client_email": "painel@example.iam.gserviceaccount.com",
    "private_key": "-----BEGIN PRIVATE KEY-----
line
-----END PRIVATE KEY-----
"
  }`;
  const parsed = parseServiceAccount(raw);
  assert.equal(parsed.client_email, 'painel@example.iam.gserviceaccount.com');
  assert.match(parsed.private_key, /^-----BEGIN PRIVATE KEY-----\nline\n-----END PRIVATE KEY-----\n$/);
});

test('gcloud user credential JSON is accepted', () => {
  const parsed = parseServiceAccount(JSON.stringify({
    type: 'authorized_user',
    client_id: 'client.apps.googleusercontent.com',
    client_secret: 'secret',
    refresh_token: 'token',
  }));
  assert.equal(parsed.type, 'authorized_user');
  assert.equal(parsed.refresh_token, 'token');
});

test('any variable that holds the service account JSON is accepted', () => {
  const parsed = readServiceAccount({
    CHAVE_BIGQUERY: JSON.stringify(account),
  });
  assert.equal(parsed.client_email, account.client_email);
});

test('service account can be base64 or stored in GOOGLE_APPLICATION_CREDENTIALS', () => {
  const encoded = Buffer.from(JSON.stringify(account)).toString('base64');
  assert.equal(parseServiceAccount(encoded).client_email, account.client_email);
  const fromEnv = readServiceAccount({
    GOOGLE_APPLICATION_CREDENTIALS: JSON.stringify(account),
  });
  assert.equal(fromEnv.client_email, account.client_email);
  assert.equal(readServiceAccount({ GOOGLE_APPLICATION_CREDENTIALS: '/var/secrets/key.json' }), null);
});
