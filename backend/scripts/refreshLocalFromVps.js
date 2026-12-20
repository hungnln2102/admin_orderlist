require('module-alias/register');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Client } = require('pg');
const { DATABASE_URL } = require('../src/config/env');
const url = new URL(DATABASE_URL);
const original = decodeURIComponent(url.pathname.slice(1));
if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(url.hostname)) throw new Error('Local database only');
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const folder = path.resolve(__dirname, '../backups', `vps-refresh-${stamp}`);
const pg = 'C:/Program Files/PostgreSQL/16/bin';
const environment = { ...process.env, PGPASSWORD: decodeURIComponent(url.password) };
const args = ['-h', url.hostname, '-p', url.port || '5432', '-U', decodeURIComponent(url.username)];
function run(command, commandArgs, output) {
  return new Promise((resolve, reject) => {
    const fd = output ? fs.openSync(output, 'w') : null;
    const child = spawn(command, commandArgs, { env: environment, windowsHide: true,
      stdio: ['ignore', fd == null ? 'pipe' : fd, 'pipe'] });
    let stdout = '', stderr = '';
    if (child.stdout) child.stdout.on('data', (b) => { stdout += b; });
    child.stderr.on('data', (b) => { stderr += b; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (fd != null) fs.closeSync(fd);
      if (code) reject(new Error(`${path.basename(command)} exited ${code}: ${stderr}`));
      else resolve(stdout);
    });
  });
}
async function prepare() {
  fs.mkdirSync(folder, { recursive: true });
  await run(path.join(pg, 'pg_dump.exe'), [...args, '-d', original, '-Fc', '--no-owner', '--no-privileges', '-f', path.join(folder, 'local-before.dump')]);
  console.log('Local backup complete');
  await run('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', 'vps',
    'docker exec admin_orderlist-postgres sh -c \'exec pg_dump -U "$POSTGRES_USER" -d mydtbmav -Fc --no-owner --no-privileges\''], path.join(folder, 'vps-original.dump'));
  const listing = await run(path.join(pg, 'pg_restore.exe'), ['--list', path.join(folder, 'vps-original.dump')]);
  fs.writeFileSync(path.join(folder, 'dump-contents.txt'), listing);
  const staging = `mydtbmav_refresh_${Date.now()}`;
  const adminUrl = new URL(url); adminUrl.pathname = '/postgres';
  const admin = new Client({ connectionString: adminUrl.href }); await admin.connect();
  try { await admin.query(`CREATE DATABASE "${staging}" TEMPLATE template0`); } finally { await admin.end(); }
  const target = new URL(url); target.pathname = `/${staging}`;
  const manifest = { original, staging, preparedAt: new Date().toISOString(), phase: 'created' };
  fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify(manifest, null, 2));
  await run(path.join(pg, 'pg_restore.exe'), [...args, '-d', staging, '--no-owner', '--no-privileges', '--exit-on-error', '--single-transaction', path.join(folder, 'vps-original.dump')]);
  manifest.phase = 'restored'; fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(JSON.stringify({ folder, ...manifest }));
}
if (require.main === module) prepare().catch((error) => { console.error(error.message); process.exitCode = 1; });
module.exports = { run };
