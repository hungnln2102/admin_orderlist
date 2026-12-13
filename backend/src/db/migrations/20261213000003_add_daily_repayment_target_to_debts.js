const FINANCE_SCHEMA = process.env.DB_SCHEMA_FINANCE || "finance";

exports.up = async function up(knex) {
  await knex.raw(`
    ALTER TABLE ${FINANCE_SCHEMA}.personal_debts
      ADD COLUMN IF NOT EXISTS daily_repayment_target NUMERIC(18, 2) DEFAULT NULL;

    ALTER TABLE ${FINANCE_SCHEMA}.financial_obligations
      ADD COLUMN IF NOT EXISTS daily_repayment_target NUMERIC(18, 2) DEFAULT NULL;

    ALTER TABLE ${FINANCE_SCHEMA}.personal_assets
      ADD COLUMN IF NOT EXISTS daily_repayment_target NUMERIC(18, 2) DEFAULT NULL;
  `);
};

exports.down = async function down(knex) {
  await knex.raw(`
    ALTER TABLE ${FINANCE_SCHEMA}.personal_debts
      DROP COLUMN IF EXISTS daily_repayment_target;

    ALTER TABLE ${FINANCE_SCHEMA}.financial_obligations
      DROP COLUMN IF EXISTS daily_repayment_target;

    ALTER TABLE ${FINANCE_SCHEMA}.personal_assets
      DROP COLUMN IF EXISTS daily_repayment_target;
  `);
};
