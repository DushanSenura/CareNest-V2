/**
 * Creates a local `.env` from `.env.example` with freshly generated secrets, or with
 * `--production` the deployment's `.env` from its own template.
 * Existing values are never changed; variables added to the example later are appended.
 */
import { createECDH, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const root = new URL('../../', import.meta.url);
const production = process.argv.includes('--production');
const target = new URL(production ? 'infrastructure/deploy/.env' : '.env', root);
const template = production ? 'infrastructure/deploy/production.env.example' : '.env.example';
const secrets = new Map();

// Web push needs a matching P-256 key pair, not two unrelated random strings.
const vapid = createECDH('prime256v1');
vapid.generateKeys();
secrets.set('change-me-local-vapidpublic', vapid.getPublicKey('base64url'));
secrets.set(
  'change-me-local-vapidprivate',
  Buffer.concat([Buffer.alloc(32), vapid.getPrivateKey()])
    .subarray(-32)
    .toString('base64url'),
);

const generated = readFileSync(new URL(template, root), 'utf8').replace(
  /change-me-local-[a-z]+/g,
  (placeholder) => {
    // The same placeholder (e.g. in a connection URL) gets the same secret.
    if (!secrets.has(placeholder)) {
      // The test-account password is typed by people; the others are only read by programs.
      const value =
        placeholder === 'change-me-local-demo'
          ? `Care-${randomBytes(6).toString('base64url')}-${randomBytes(3).toString('hex')}`
          : randomBytes(32).toString('hex');
      secrets.set(placeholder, value);
    }
    return secrets.get(placeholder);
  },
);

let existing;
try {
  existing = readFileSync(target, 'utf8');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

if (existing === undefined) {
  writeFileSync(target, generated, { flag: 'wx', mode: 0o600 });
  process.stdout.write('Created .env with generated local secrets.\n');
} else {
  const present = parseEnv(existing);
  const added = Object.keys(parseEnv(generated)).filter((key) => !(key in present));
  if (added.length === 0) {
    process.stdout.write('.env is up to date; left unchanged.\n');
  } else {
    const lines = generated.split('\n').filter((line) => added.includes(line.split('=')[0]));
    writeFileSync(target, `${existing.trimEnd()}\n\n# Added by setup:env\n${lines.join('\n')}\n`);
    process.stdout.write(`Added to .env: ${added.join(', ')}\n`);
  }
}
