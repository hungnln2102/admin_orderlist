/**
 * Đồng bộ tự động warehouse.account_slots.status khi tạo/sửa/xóa gói sản phẩm
 * trong warehouse.package_products:
 * - Khi có gói liên kết (account_slot_id IS NOT NULL): chuyển slot từ AVAILABLE -> IN_USE
 *   (giữ nguyên UNAVAILABLE nếu tài khoản đang bị đánh dấu lỗi/ngừng cấp).
 * - Khi gỡ/xóa gói mà không còn gói nào khác trỏ tới slot đó: trả IN_USE -> AVAILABLE.
 * - Backfill 1 lần các slot hiện đang liên kết gói nhưng còn ở trạng thái AVAILABLE.
 */

exports.up = async function up(knex) {
  await knex.raw(`
    CREATE OR REPLACE FUNCTION warehouse.sync_account_slot_status_from_packages()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    BEGIN
      IF TG_OP = 'INSERT' THEN
        IF NEW.account_slot_id IS NOT NULL THEN
          UPDATE warehouse.account_slots
          SET status = 'IN_USE',
              updated_at = NOW()
          WHERE id = NEW.account_slot_id
            AND UPPER(COALESCE(status, 'AVAILABLE')) = 'AVAILABLE';
        END IF;
        RETURN NEW;
      END IF;

      IF TG_OP = 'UPDATE' THEN
        IF OLD.account_slot_id IS DISTINCT FROM NEW.account_slot_id THEN
          IF NEW.account_slot_id IS NOT NULL THEN
            UPDATE warehouse.account_slots
            SET status = 'IN_USE',
                updated_at = NOW()
            WHERE id = NEW.account_slot_id
              AND UPPER(COALESCE(status, 'AVAILABLE')) = 'AVAILABLE';
          END IF;

          IF OLD.account_slot_id IS NOT NULL THEN
            IF NOT EXISTS (
              SELECT 1 FROM warehouse.package_products
              WHERE account_slot_id = OLD.account_slot_id
            ) THEN
              UPDATE warehouse.account_slots
              SET status = 'AVAILABLE',
                  updated_at = NOW()
              WHERE id = OLD.account_slot_id
                AND UPPER(COALESCE(status, '')) = 'IN_USE';
            END IF;
          END IF;
        END IF;
        RETURN NEW;
      END IF;

      IF TG_OP = 'DELETE' THEN
        IF OLD.account_slot_id IS NOT NULL THEN
          IF NOT EXISTS (
            SELECT 1 FROM warehouse.package_products
            WHERE account_slot_id = OLD.account_slot_id
          ) THEN
            UPDATE warehouse.account_slots
            SET status = 'AVAILABLE',
                updated_at = NOW()
            WHERE id = OLD.account_slot_id
              AND UPPER(COALESCE(status, '')) = 'IN_USE';
          END IF;
        END IF;
        RETURN OLD;
      END IF;

      RETURN NULL;
    END;
    $$;
  `);

  await knex.raw(`
    DROP TRIGGER IF EXISTS trg_sync_account_slot_status_from_packages ON warehouse.package_products;
    CREATE TRIGGER trg_sync_account_slot_status_from_packages
    AFTER INSERT OR UPDATE OF account_slot_id OR DELETE
    ON warehouse.package_products
    FOR EACH ROW
    EXECUTE FUNCTION warehouse.sync_account_slot_status_from_packages();
  `);

  // Backfill toàn bộ slot đang liên kết gói nhưng vẫn mang trạng thái AVAILABLE
  await knex.raw(`
    UPDATE warehouse.account_slots s
    SET status = 'IN_USE',
        updated_at = NOW()
    WHERE UPPER(COALESCE(s.status, 'AVAILABLE')) = 'AVAILABLE'
      AND EXISTS (
        SELECT 1
        FROM warehouse.package_products p
        WHERE p.account_slot_id = s.id
      );
  `);
};

exports.down = async function down(knex) {
  await knex.raw(`
    DROP TRIGGER IF EXISTS trg_sync_account_slot_status_from_packages ON warehouse.package_products;
    DROP FUNCTION IF EXISTS warehouse.sync_account_slot_status_from_packages();
  `);
};
