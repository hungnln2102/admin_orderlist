import React, { useState, useEffect } from "react";
import { Key, Save, AlertCircle } from "lucide-react";
import { BaseModal, FormSection, IconPedestal } from "@/shared/components";
import { WarehouseAccountItem } from "../types";

interface WarehouseEditAccountModalProps {
  open: boolean;
  account: WarehouseAccountItem | null;
  onClose: () => void;
  onSubmit: (accountId: number, newAccountName: string) => Promise<void>;
}

export const WarehouseEditAccountModal: React.FC<WarehouseEditAccountModalProps> = ({
  open,
  account,
  onClose,
  onSubmit,
}) => {
  const [accountName, setAccountName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (account) {
      setAccountName(account.account || "");
      setError(null);
    }
  }, [account]);

  if (!account) return null;

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = accountName.trim();
    if (!trimmed) {
      setError("Email / Tên tài khoản kho không được để trống!");
      return;
    }

    try {
      setLoading(true);
      setError(null);
      await onSubmit(account.id, trimmed);
      onClose();
    } catch (err: any) {
      setError(err.message || "Không thể cập nhật tài khoản kho");
    } finally {
      setLoading(false);
    }
  };

  return (
    <BaseModal
      isOpen={open}
      onClose={loading ? () => undefined : onClose}
      size="md"
      title="Chỉnh Sửa Tài Khoản Gốc"
      subtitle={
        <span>
          Mã tài khoản:{" "}
          <span className="font-mono text-sky-300 font-semibold">#{account.id}</span>
        </span>
      }
      icon={<IconPedestal icon={Key} accent="amber" size="md" />}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 rounded-xl bg-white/[0.045] hover:bg-white/[0.09] border border-white/10 text-slate-300 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={loading}
            className="btn-3d-primary inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs cursor-pointer disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{loading ? "Đang lưu..." : "Lưu thay đổi"}</span>
          </button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <FormSection title="Thông tin định danh tài khoản">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Tài khoản Email / Username (*)
            </label>
            <input
              type="text"
              autoFocus
              value={accountName}
              onChange={(e) => {
                setAccountName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="ví dụ: team_adobe_01@mavrykstore.com"
              className="input-m2 w-full px-3.5 py-2.5 rounded-xl text-sm font-mono"
            />
            <p className="text-[11px] text-slate-400 mt-1.5">
              Thay đổi này sẽ cập nhật trực tiếp tên tài khoản mẹ cho toàn bộ các slot dịch vụ bên trong.
            </p>
          </div>

          <div className="pt-2.5 border-t border-white/[0.06] space-y-1.5 text-xs text-slate-400">
            <div className="flex justify-between">
              <span>Số slot dịch vụ trực thuộc:</span>
              <span className="font-semibold text-sky-300 tabular-nums">
                {account.services?.length || 0} slot
              </span>
            </div>
            <div className="flex justify-between">
              <span>Ngày tạo:</span>
              <span className="font-mono text-slate-300 tabular-nums">
                {account.created_at || "—"}
              </span>
            </div>
          </div>
        </FormSection>
      </form>
    </BaseModal>
  );
};
