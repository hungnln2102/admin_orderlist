const FINANCE_SCHEMA = process.env.DB_SCHEMA_FINANCE || "finance";

exports.up = async function up(knex) {
  await knex.raw(`
    ALTER TABLE ${FINANCE_SCHEMA}.store_profit_expenses
      ADD COLUMN IF NOT EXISTS financial_account_ledger_id BIGINT
      REFERENCES ${FINANCE_SCHEMA}.financial_account_ledger(id) ON DELETE SET NULL;

    CREATE INDEX IF NOT EXISTS idx_store_profit_expenses_ledger_id
      ON ${FINANCE_SCHEMA}.store_profit_expenses(financial_account_ledger_id)
      WHERE financial_account_ledger_id IS NOT NULL;

    UPDATE ${FINANCE_SCHEMA}.store_profit_expenses spe
    SET financial_account_ledger_id = fal.id
    FROM ${FINANCE_SCHEMA}.financial_account_ledger fal
    WHERE spe.financial_account_ledger_id IS NULL
      AND spe.payment_receipt_id IS NOT NULL
      AND fal.receipt_id = spe.payment_receipt_id;
  `);
};

exports.down = async function down(knex) {
  await knex.raw(`
    DROP INDEX IF EXISTS ${FINANCE_SCHEMA}.idx_store_profit_expenses_ledger_id;
    ALTER TABLE ${FINANCE_SCHEMA}.store_profit_expenses
      DROP COLUMN IF EXISTS financial_account_ledger_id;
  `);
};
