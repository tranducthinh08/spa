"use client";

import React, { useState } from "react";
import { AlertTriangle, Trash2, X } from "lucide-react";
import { deleteCustomerAction } from "@/features/crm/actions/customer-actions";
import { ModalPortal } from "@/shared/components/modal-portal";

interface DeleteCustomerModalProps {
  customer: {
    id: string;
    name: string;
    phone?: string;
    _count?: {
      customerAppointments?: number;
      customerPackages?: number;
      invoices?: number;
    };
    customerAppointments?: any[];
    customerPackages?: any[];
    invoices?: any[];
  } | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

/** Confirmation dialog for permanently deleting a customer and cascading records. */
export function DeleteCustomerModal({
  customer,
  onClose,
  onSuccess,
}: DeleteCustomerModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!customer) return null;

  const aptCount =
    customer._count?.customerAppointments ??
    customer.customerAppointments?.length ??
    0;
  const pkgCount =
    customer._count?.customerPackages ??
    customer.customerPackages?.length ??
    0;
  const invCount =
    customer._count?.invoices ?? customer.invoices?.length ?? 0;
  const hasRelatedData = aptCount > 0 || pkgCount > 0 || invCount > 0;

  const handleConfirmDelete = async () => {
    setSubmitting(true);
    setError(null);
    const res = await deleteCustomerAction(customer.id);
    setSubmitting(false);

    if (!res.success) {
      setError(res.error || "Không thể xoá hồ sơ khách hàng.");
      return;
    }

    onSuccess(
      res.message || `Đã xoá hồ sơ khách hàng "${customer.name}".`
    );
  };

  return (
    <ModalPortal>
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-customer-title"
    >
      <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-[#E5E2DD] overflow-hidden">
        <div className="p-4 bg-red-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-amber-300" />
            <h3 id="delete-customer-title" className="font-serif font-bold text-sm">
              Xác Nhận Xoá Hồ Sơ Khách Hàng
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 rounded-full hover:bg-white/10 text-white/80 transition"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs text-[#1C1C19]">
          <p className="leading-relaxed">
            Bạn có chắc chắn muốn xoá vĩnh viễn hồ sơ khách hàng{" "}
            <strong className="text-[#032517]">{customer.name}</strong>
            {customer.phone ? ` (${customer.phone})` : ""}?
          </p>

          {hasRelatedData && (
            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 space-y-1">
              <div className="font-bold text-[11px] uppercase tracking-wide text-amber-900">
                Dữ liệu liên quan sẽ bị xoá theo:
              </div>
              <ul className="list-disc list-inside text-[11px] space-y-0.5">
                {aptCount > 0 && <li>{aptCount} lịch hẹn & lịch sử trị liệu</li>}
                {pkgCount > 0 && <li>{pkgCount} thẻ liệu trình đã đăng ký</li>}
                {invCount > 0 && <li>{invCount} hóa đơn thu ngân POS</li>}
              </ul>
            </div>
          )}

          <p className="text-[11px] text-stone-500">
            Hành động này không thể hoàn tác sau khi xác nhận.
          </p>

          {error && (
            <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[11px] font-medium">
              {error}
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-xl border border-[#E5E2DD] text-stone-700 hover:bg-[#FAF7F2] font-semibold transition"
            >
              Huỷ bỏ
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white font-bold shadow-xs transition disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{submitting ? "Đang xoá..." : "Xác Nhận Xoá"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
