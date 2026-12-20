require('module-alias/register');
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');
const { DATABASE_URL } = require('../src/config/env');
const { run } = require('./refreshLocalFromVps');
async function main() {
  const folder = path.resolve(process.argv[2] || '');
  const root = path.resolve(__dirname, '../backups');
  if (!folder.startsWith(root + path.sep)) throw new Error('Manifest must be inside backend/backups');
  const file = path.join(folder, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(file));
  if (manifest.phase !== 'verified') throw new Error('Staging database must be verified first');
  const url = new URL(DATABASE_URL);
  if (!['127.0.0.1', 'localhost'].includes(url.hostname) || decodeURIComponent(url.pathname.slice(1)) !== manifest.original) throw new Error('Target mismatch');
  for (const name of [manifest.original, manifest.staging]) if (!/^[a-zA-Z0-9_]+$/.test(name)) throw new Error('Unsafe database name');
  const backup = path.join(folder, 'local-before-switch.dump');
  await run('C:/Program Files/PostgreSQL/16/bin/pg_dump.exe', ['-h', url.hostname, '-p', url.port || '5432', '-U', decodeURIComponent(url.username), '-d', manifest.original,
    '-Fc', '--no-owner', '--no-privileges', '-f', backup]);
  const rollback = `${manifest.original}_before_${Date.now()}`;
  const adminUrl = new URL(url); adminUrl.pathname = '/postgres';
  const admin = new Client({ connectionString: adminUrl.href }); await admin.connect();
  try {
    const connections = await admin.query('SELECT pid,datname FROM pg_stat_activity WHERE datname = ANY($1::text[]) AND pid <> pg_backend_pid()', [[manifest.original, manifest.staging]]);
    if (connections.rows.length) throw new Error('Stop local database clients before switching');
    await admin.query(`ALTER DATABASE "${manifest.original}" RENAME TO "${rollback}"`);
    try { await admin.query(`ALTER DATABASE "${manifest.staging}" RENAME TO "${manifest.original}"`); }
    catch (error) { await admin.query(`ALTER DATABASE "${rollback}" RENAME TO "${manifest.original}"`); throw error; }
    manifest.phase = 'switched'; manifest.rollbackDatabase = rollback; manifest.switchedAt = new Date().toISOString();
    fs.writeFileSync(file, JSON.stringify(manifest, null, 2)); console.log(JSON.stringify(manifest));
  } finally { await admin.end(); }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
