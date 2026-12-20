#!/usr/bin/env node
const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });
const knex = require("knex");
const { inspectConversion, verifyConversion } = require("../src/db/catalogConversion");

async function main() {
  const args = process.argv.slice(2);
  const value = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
  const modes = ["--dry-run", "--apply", "--verify"].filter((mode) => args.includes(mode));
  if (modes.length !== 1 || args.some((arg) => !["--dry-run", "--apply", "--verify"].includes(arg) && !/^--(grouping|database)=/.test(arg))) {
    throw new Error("Dùng đúng một chế độ --dry-run | --apply | --verify, tùy chọn --grouping=prefix và --database=tên_database khi apply.");
  }
  if (!process.env.DATABASE_URL) throw new Error("Thiếu DATABASE_URL.");
  const url = new URL(process.env.DATABASE_URL);
  const database = decodeURIComponent(url.pathname.slice(1));
  const grouping = value("grouping") || "prefix";
  if (grouping !== "prefix") throw new Error("Phương án đã chốt: --grouping=prefix.");
  if (modes[0] === "--apply" && value("database") !== database) throw new Error("--database phải khớp chính xác database trong DATABASE_URL.");
  const connection = knex({ client: "pg", connection: process.env.DATABASE_URL, pool: { min: 0, max: 1 },
    migrations: { directory: path.resolve(__dirname, "../src/db/migrations"), tableName: "knex_migrations_v2" } });
  try {
    console.log(JSON.stringify({ host: url.hostname, database, mode: modes[0] }));
    if (modes[0] === "--apply") {
      await connection.migrate.up({ name: "20261220000003_normalize_product_catalog.js" });
    }
    const result = await connection.transaction(async (trx) => {
      await trx.raw("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
      return modes[0] === "--dry-run" ? inspectConversion(trx, grouping) : verifyConversion(trx);
    });
    const { snapshots, ...printable } = result;
    console.log(JSON.stringify(printable, null, 2));
    if (result.errors.length) process.exitCode = 1;
  } finally { await connection.destroy(); }
}

if (require.main === module) main().catch((error) => { console.error(error.message); process.exitCode = 1; });
module.exports = { main };
