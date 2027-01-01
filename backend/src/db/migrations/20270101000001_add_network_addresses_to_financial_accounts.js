exports.up = async function up(knex) {
  await knex.raw(`
    ALTER TABLE finance.financial_accounts
    ADD COLUMN IF NOT EXISTS network_addresses JSONB NOT NULL DEFAULT '[]'::jsonb;
  `);

  // Khởi tạo network_addresses cho các ví USDT hiện có từ (bank_short_code, account_number)
  await knex.raw(`
    UPDATE finance.financial_accounts
    SET network_addresses = jsonb_build_array(
      jsonb_build_object(
        'network', COALESCE(NULLIF(BTRIM(bank_short_code), ''), 'TRC20'),
        'address', BTRIM(account_number)
      )
    )
    WHERE account_type = 'usdt'
      AND COALESCE(BTRIM(account_number), '') <> ''
      AND (network_addresses IS NULL OR jsonb_array_length(network_addresses) = 0);
  `);
};

exports.down = async function down(knex) {
  await knex.raw(`
    ALTER TABLE finance.financial_accounts
    DROP COLUMN IF EXISTS network_addresses;
  `);
};
