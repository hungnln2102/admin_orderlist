const FINANCE_SCHEMA = process.env.DB_SCHEMA_FINANCE || "finance";

exports.up = async function up(knex) {
  await knex.raw(`
    CREATE TABLE IF NOT EXISTS ${FINANCE_SCHEMA}.financial_obligations (
      id BIGSERIAL PRIMARY KEY,
      obligation_type VARCHAR(32) NOT NULL
        CHECK (obligation_type IN ('FIXED_COST', 'INSTALLMENT', 'PERSONAL_DEBT')),
      legacy_target_id BIGINT NOT NULL,
      name VARCHAR(255) NOT NULL,
      amount NUMERIC(18,2) NOT NULL DEFAULT 0,
      category VARCHAR(64),
      total_periods INTEGER,
      start_period VARCHAR(16),
      due_day INTEGER,
      end_date DATE,
      repayment_frequency VARCHAR(32),
      debt_interest_enabled BOOLEAN NOT NULL DEFAULT FALSE,
      debt_annual_interest_rate NUMERIC(8,4),
      status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      note TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (obligation_type, legacy_target_id)
    );

    INSERT INTO ${FINANCE_SCHEMA}.financial_obligations (
      obligation_type, legacy_target_id, name, amount, category, is_active, note, created_at, updated_at
    )
    SELECT
      'FIXED_COST',
      id,
      name,
      COALESCE(amount, 0),
      COALESCE(category, 'LIVING'),
      COALESCE(is_active, TRUE),
      note,
      COALESCE(created_at, NOW()),
      COALESCE(updated_at, NOW())
    FROM ${FINANCE_SCHEMA}.fixed_costs
    ON CONFLICT (obligation_type, legacy_target_id) DO NOTHING;

    INSERT INTO ${FINANCE_SCHEMA}.financial_obligations (
      obligation_type, legacy_target_id, name, amount, total_periods, start_period, due_day, status, is_active, note, created_at, updated_at
    )
    SELECT
      'INSTALLMENT',
      id,
      name,
      COALESCE(monthly_amount, 0),
      total_periods,
      start_period,
      due_day,
      COALESCE(status, 'ACTIVE'),
      COALESCE(is_active, TRUE),
      note,
      COALESCE(created_at, NOW()),
      COALESCE(updated_at, NOW())
    FROM ${FINANCE_SCHEMA}.installments
    ON CONFLICT (obligation_type, legacy_target_id) DO NOTHING;

    INSERT INTO ${FINANCE_SCHEMA}.financial_obligations (
      obligation_type, legacy_target_id, name, amount, due_day, end_date, repayment_frequency,
      debt_interest_enabled, debt_annual_interest_rate, status, is_active, note, created_at, updated_at
    )
    SELECT
      'PERSONAL_DEBT',
      id,
      name,
      COALESCE(amount, 0),
      debt_due_day,
      debt_end_date,
      debt_repayment_frequency,
      COALESCE(debt_interest_enabled, FALSE),
      debt_annual_interest_rate,
      'ACTIVE',
      TRUE,
      note,
      COALESCE(created_at, NOW()),
      COALESCE(updated_at, NOW())
    FROM ${FINANCE_SCHEMA}.personal_debts
    ON CONFLICT (obligation_type, legacy_target_id) DO NOTHING;

    ALTER TABLE ${FINANCE_SCHEMA}.debt_payment_logs
      ADD COLUMN IF NOT EXISTS obligation_id BIGINT
      REFERENCES ${FINANCE_SCHEMA}.financial_obligations(id) ON DELETE SET NULL;

    UPDATE ${FINANCE_SCHEMA}.debt_payment_logs dpl
    SET obligation_id = fo.id
    FROM ${FINANCE_SCHEMA}.financial_obligations fo
    WHERE dpl.obligation_id IS NULL
      AND dpl.target_id = fo.legacy_target_id
      AND fo.obligation_type = CASE
        WHEN dpl.target_type = 'PERSONAL_DEBT_BORROW' THEN 'PERSONAL_DEBT'
        ELSE dpl.target_type
      END;

    ALTER TABLE ${FINANCE_SCHEMA}.profit_obligation_snapshots
      ADD COLUMN IF NOT EXISTS obligation_id BIGINT
      REFERENCES ${FINANCE_SCHEMA}.financial_obligations(id) ON DELETE SET NULL;

    UPDATE ${FINANCE_SCHEMA}.profit_obligation_snapshots pos
    SET obligation_id = fo.id
    FROM ${FINANCE_SCHEMA}.financial_obligations fo
    WHERE pos.obligation_id IS NULL
      AND pos.target_id = fo.legacy_target_id
      AND pos.target_type = fo.obligation_type;
  `);
};

exports.down = async function down(knex) {
  await knex.raw(`
    ALTER TABLE ${FINANCE_SCHEMA}.profit_obligation_snapshots
      DROP COLUMN IF EXISTS obligation_id;
    ALTER TABLE ${FINANCE_SCHEMA}.debt_payment_logs
      DROP COLUMN IF EXISTS obligation_id;
    DROP TABLE IF EXISTS ${FINANCE_SCHEMA}.financial_obligations;
  `);
};
