const path = require("path");
const fs = require("fs");
const dotenv = require("dotenv");

for (const envPath of [
  path.resolve(__dirname, ".env.local"),
  path.resolve(__dirname, ".env"),
]) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
  }
}

const DATABASE_URL =
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL ||
  process.env.PG_URL;

if (!DATABASE_URL) {
  throw new Error("DATABASE_URL, POSTGRES_URL hoặc PG_URL là bắt buộc để chạy migration V2.");
}

const searchPath = [
  "public",
  "admin",
  "business",
  "billing",
  "orders",
  "partner",
  "product",
  "finance",
  "system_automation",
  "warehouse",
];

const sharedConfig = {
  client: "pg",
  connection: DATABASE_URL,
  searchPath,
  migrations: {
    directory: "./src/db/migrations",
    tableName: "knex_migrations_v2",
  },
};

module.exports = {
  development: sharedConfig,
  production: sharedConfig,
};
