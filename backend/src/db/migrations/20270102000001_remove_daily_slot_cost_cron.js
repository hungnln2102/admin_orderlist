const { TABLES, COLS } = require("../tables");

exports.up = async function up(knex) {
  await knex(TABLES.CRON_JOBS)
    .where(COLS.CRON_JOBS.HANDLER_KEY, "calculate_daily_slot_costs")
    .del();
};

exports.down = async function down() {
  // Không tự động khôi phục cron chi phí slot trống đã ngừng sử dụng
};
