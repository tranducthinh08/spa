"use client";

import React, { useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import {
  BranchInventoryItem,
  InventoryProductItem,
  ServiceConsumableItem,
  deleteBranchInventoryAction,
  deleteProductAction,
  deleteServiceConsumableAction,
} from "../actions/inventory-actions";
import { InventoryModalShell } from "./inventory-modal-shell";

export type DeleteTarget =
  | { kind: "inventory"; item: BranchInventoryItem }
  | { kind: "product"; item: InventoryProductItem }
  | { kind: "consumable"; item: ServiceConsumableItem };

interface DeleteInventoryModalProps {
  target: DeleteTarget | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function DeleteInventoryModal(props: DeleteInventoryModalProps) {
  if (!props.target) return null;
  return (
    <DeleteInventoryModalContent
      key={`${props.target.kind}-${props.target.item.id}`}
      target={props.target}
      onClose={props.onClose}
      onSuccess={props.onSuccess}
    />
  );
}

function DeleteInventoryModalContent({
  target,
  onClose,
  onSuccess,
}: {
  target: DeleteTarget;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const title =
    target.kind === "inventory"
      ? "Gỡ Mặt Hàng Khỏi Kho Chi Nhánh"
      : target.kind === "product"
      ? "Xóa Tinh Dầu / Dược Liệu"
      : "Xóa Định Mức Tiêu Hao (BOM)";

  const handleConfirmDelete = async () => {
    setSubmitting(true);
    setError(null);

    const res =
      target.kind === "inventory"
        ? await deleteBranchInventoryAction(target.item.id)
        : target.kind === "product"
        ? await deleteProductAction(target.item.id)
        : await deleteServiceConsumableAction(target.item.id);

    setSubmitting(false);

    if (!res.success) {
      setError(res.error || "Không thể xóa bản ghi đã chọn.");
      return;
    }

    onSuccess(res.message || "Đã xóa thành công.");
    onClose();
  };

  return (
    <InventoryModalShell
      isOpen={true}
      onClose={onClose}
      title={title}
      variant="danger"
      maxWidthClass="max-w-md"
      icon={<AlertTriangle className="w-4 h-4 text-amber-300" />}
      error={error}
      disabled={submitting}
    >
      {target.kind === "inventory" && (
        <p className="leading-relaxed">
          Bạn có chắc chắn muốn gỡ{" "}
          <strong className="text-[#032517]">{target.item.product.name}</strong>{" "}
          khỏi kho{" "}
          <strong className="text-[#032517]">
            {target.item.branch.name.replace("Plumeria ", "")}
          </strong>
          ? Tồn kho hiện tại ({target.item.quantity} {target.item.product.unit})
          tại chi nhánh này sẽ bị xóa.
        </p>
      )}

      {target.kind === "product" && (
        <div className="space-y-3">
          <p className="leading-relaxed">
            Bạn có chắc chắn muốn xóa vĩnh viễn{" "}
            <strong className="text-[#032517]">{target.item.name}</strong> (
            <span className="font-mono">{target.item.code}</span>) khỏi danh mục
            dược liệu?
          </p>
          {(target.item._count.branchInventories > 0 ||
            target.item._count.serviceConsumables > 0) && (
            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 space-y-1">
              <div className="font-bold">Dữ liệu liên quan sẽ bị gỡ theo:</div>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                <li>
                  {target.item._count.branchInventories} bản ghi tồn kho tại các
                  chi nhánh
                </li>
                <li>
                  {target.item._count.serviceConsumables} cấu hình định mức BOM
                  dịch vụ
                </li>
              </ul>
            </div>
          )}
        </div>
      )}

      {target.kind === "consumable" && (
        <p className="leading-relaxed">
          Bạn có chắc chắn muốn xóa định mức{" "}
          <strong className="text-[#032517]">
            {target.item.quantity} {target.item.product.unit}{" "}
            {target.item.product.name}
          </strong>{" "}
          khỏi liệu trình{" "}
          <strong className="text-[#032517]">
            {target.item.service.name}
          </strong>
          ? Các ca hoàn tất sau này sẽ không tự động trừ dược liệu này nữa.
        </p>
      )}

      <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#E5E2DD]">
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          className="px-4 py-2 rounded-xl border border-[#E5E2DD] bg-white hover:bg-[#F0EDE9] font-semibold text-[#424843] transition"
        >
          Hủy
        </button>
        <button
          type="button"
          onClick={handleConfirmDelete}
          disabled={submitting}
          className="px-4 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white font-bold shadow-sm inline-flex items-center gap-1.5 transition disabled:opacity-50"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{submitting ? "Đang xóa..." : "Xác Nhận Xóa"}</span>
        </button>
      </div>
    </InventoryModalShell>
  );
}
