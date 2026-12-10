const FINANCE_SCHEMA = process.env.DB_SCHEMA_FINANCE || "finance";

exports.up = async function up(knex) {
  await knex.raw(`
    CREATE TABLE IF NOT EXISTS ${FINANCE_SCHEMA}.personal_debts (
      id BIGSERIAL PRIMARY KEY,
      legacy_personal_asset_id BIGINT UNIQUE,
      name VARCHAR(255) NOT NULL,
      debt_kind VARCHAR(32) NOT NULL DEFAULT 'PERSONAL_EXTERNAL'
        CHECK (debt_kind IN ('PERSONAL_EXTERNAL', 'CREDIT_CARD', 'OVERDRAFT')),
      amount NUMERIC(18,2) NOT NULL DEFAULT 0,
      debt_initial_limit NUMERIC(18,2)
        CHECK (debt_initial_limit IS NULL OR debt_initial_limit >= 0),
      debt_account_number VARCHAR(64),
      card_last_digits VARCHAR(16),
      bank_name VARCHAR(100),
      debt_interest_enabled BOOLEAN NOT NULL DEFAULT FALSE,
      debt_interest_frequency VARCHAR(32),
      debt_annual_interest_rate NUMERIC(8,4),
      debt_due_day INTEGER,
      debt_end_date DATE,
      debt_repayment_frequency VARCHAR(32),
      note TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE UNIQUE INDEX IF NOT EXISTS uq_personal_debts_account_number
      ON ${FINANCE_SCHEMA}.personal_debts(debt_account_number)
      WHERE debt_account_number IS NOT NULL;

    INSERT INTO ${FINANCE_SCHEMA}.personal_debts (
      id,
      legacy_personal_asset_id,
      name,
      debt_kind,
      amount,
      debt_initial_limit,
      debt_account_number,
      card_last_digits,
      bank_name,
      debt_interest_enabled,
      debt_interest_frequency,
      debt_annual_interest_rate,
      debt_due_day,
      debt_end_date,
      debt_repayment_frequency,
      note,
      created_at,
      updated_at
    )
    SELECT
      id,
      id,
      name,
      COALESCE(debt_kind, 'PERSONAL_EXTERNAL'),
      COALESCE(amount, 0),
      debt_initial_limit,
      debt_account_number,
      card_last_digits,
      bank_name,
      COALESCE(debt_interest_enabled, FALSE),
      debt_interest_frequency,
      debt_annual_interest_rate,
      debt_due_day,
      debt_end_date,
      debt_repayment_frequency,
      note,
      COALESCE(created_at, NOW()),
      COALESCE(updated_at, NOW())
    FROM ${FINANCE_SCHEMA}.personal_assets
    WHERE type = 'DEBT_PAYABLE'
    ON CONFLICT (id) DO NOTHING;

    SELECT setval(
      pg_get_serial_sequence('${FINANCE_SCHEMA}.personal_debts', 'id'),
      GREATEST(
        COALESCE((SELECT MAX(id) FROM ${FINANCE_SCHEMA}.personal_debts), 0),
        COALESCE((SELECT MAX(id) FROM ${FINANCE_SCHEMA}.personal_assets), 0),
        1
      ),
      (SELECT EXISTS (SELECT 1 FROM ${FINANCE_SCHEMA}.personal_debts)
        OR EXISTS (SELECT 1 FROM ${FINANCE_SCHEMA}.personal_assets))
    );

    ALTER TABLE ${FINANCE_SCHEMA}.credit_accounts
      ADD COLUMN IF NOT EXISTS personal_debt_id BIGINT UNIQUE
      REFERENCES ${FINANCE_SCHEMA}.personal_debts(id) ON DELETE RESTRICT;

    UPDATE ${FINANCE_SCHEMA}.credit_accounts ca
    SET personal_debt_id = pd.id
    FROM ${FINANCE_SCHEMA}.personal_debts pd
    WHERE ca.personal_asset_id IS NOT NULL
      AND ca.personal_debt_id IS NULL
      AND (pd.id = ca.personal_asset_id OR pd.legacy_personal_asset_id = ca.personal_asset_id);
  `);
};

exports.down = async function down(knex) {
  await knex.raw(`
    ALTER TABLE ${FINANCE_SCHEMA}.credit_accounts
      DROP COLUMN IF EXISTS personal_debt_id;
    DROP INDEX IF EXISTS ${FINANCE_SCHEMA}.uq_personal_debts_account_number;
    DROP TABLE IF EXISTS ${FINANCE_SCHEMA}.personal_debts;
  `);
};
