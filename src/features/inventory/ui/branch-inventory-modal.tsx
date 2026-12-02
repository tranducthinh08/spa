"use client";

import React, { useMemo, useState } from "react";
import { Package, Check, Plus } from "lucide-react";
import {
  BranchInventoryItem,
  InventoryBranchOption,
  InventoryProductItem,
  createBranchInventoryAction,
  updateBranchInventoryAction,
} from "../actions/inventory-actions";
import { InventoryModalShell } from "./inventory-modal-shell";

interface BranchInventoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (message: string) => void;
  branches: InventoryBranchOption[];
  products: InventoryProductItem[];
  existingInventory: BranchInventoryItem[];
  defaultBranchFilter: string;
  isBranchManager: boolean;
  initialItem?: BranchInventoryItem | null;
}

export function BranchInventoryModal(props: BranchInventoryModalProps) {
  if (!props.isOpen) return null;

  const formKey = `${props.initialItem?.id ?? "new"}-${props.defaultBranchFilter}`;
  return <BranchInventoryModalContent key={formKey} {...props} />;
}

function BranchInventoryModalContent({
  isOpen,
  onClose,
  onSuccess,
  branches,
  products,
  existingInventory,
  defaultBranchFilter,
  isBranchManager,
  initialItem,
}: BranchInventoryModalProps) {
  const isEdit = Boolean(initialItem?.id);

  const defaultBranchId = useMemo(() => {
    if (initialItem) return initialItem.branchId;
    const matched = branches.find(
      (b) => b.id === defaultBranchFilter || b.code === defaultBranchFilter
    );
    return matched?.id || branches[0]?.id || "";
  }, [initialItem, branches, defaultBranchFilter]);

  const defaultProductId = useMemo(() => {
    if (initialItem) return initialItem.productId;
    const usedIds = new Set(
      existingInventory
        .filter((inv) => inv.branchId === defaultBranchId)
        .map((inv) => inv.productId)
    );
    return products.find((p) => !usedIds.has(p.id))?.id || "";
  }, [initialItem, existingInventory, defaultBranchId, products]);

  const [branchId, setBranchId] = useState(defaultBranchId);
  const [productId, setProductId] = useState(defaultProductId);
  const [quantity, setQuantity] = useState<string>(
    initialItem ? String(initialItem.quantity) : "100"
  );
  const [reorderLevel, setReorderLevel] = useState<string>(
    initialItem ? String(initialItem.reorderLevel) : "20"
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const usedInSelectedBranch = useMemo(() => {
    return new Set(
      existingInventory
        .filter((inv) => inv.branchId === branchId)
        .map((inv) => inv.productId)
    );
  }, [existingInventory, branchId]);

  const selectedProduct = useMemo(
    () =>
      initialItem?.product ||
      products.find((p) => p.id === productId) ||
      null,
    [initialItem, products, productId]
  );

  const handleBranchChange = (nextBranchId: string) => {
    setBranchId(nextBranchId);
    const nextUsed = new Set(
      existingInventory
        .filter((inv) => inv.branchId === nextBranchId)
        .map((inv) => inv.productId)
    );
    if (!productId || nextUsed.has(productId)) {
      const firstAvailable = products.find((p) => !nextUsed.has(p.id));
      setProductId(firstAvailable?.id || "");
    }
  };

  const handleQuickAdd = (delta: number) => {
    const current = Number(quantity);
    const base = Number.isFinite(current) ? current : 0;
    setQuantity(String(Math.max(0, base + delta)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedQty = Number(quantity);
    const parsedReorder = Number(reorderLevel);
    if (!Number.isFinite(parsedQty) || parsedQty < 0) {
      setError("Số lượng tồn kho phải là số không âm.");
      return;
    }
    if (!Number.isFinite(parsedReorder) || parsedReorder < 0) {
      setError("Ngưỡng cảnh báo tối thiểu phải là số không âm.");
      return;
    }

    setLoading(true);
    const res =
      isEdit && initialItem
        ? await updateBranchInventoryAction(initialItem.id, {
            quantity: parsedQty,
            reorderLevel: parsedReorder,
          })
        : await createBranchInventoryAction({
            branchId,
            productId,
            quantity: parsedQty,
            reorderLevel: parsedReorder,
          });
    setLoading(false);

    if (!res.success) {
      setError(res.error || "Không thể lưu tồn kho chi nhánh.");
      return;
    }

    onSuccess(res.message || "Đã cập nhật tồn kho chi nhánh.");
    onClose();
  };

  const unitLabel = selectedProduct?.unit || "đơn vị";

  return (
    <InventoryModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={
        isEdit
          ? "Điều Chỉnh Tồn Kho & Ngưỡng BOM"
          : "Thêm Dược Liệu Vào Kho Chi Nhánh"
      }
      subtitle={
        isEdit && initialItem
          ? `${initialItem.product.name} · ${initialItem.branch.name.replace("Plumeria ", "")}`
          : "Gán tinh dầu / dược liệu cần theo dõi tồn kho tại cơ sở"
      }
      icon={<Package className="w-4 h-4" />}
      error={error}
      disabled={loading}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {isEdit && initialItem ? (
          <div className="p-3.5 rounded-2xl bg-white border border-[#E5E2DD] space-y-1">
            <div className="font-bold text-sm text-[#032517]">
              {initialItem.product.name}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#775A19]">
              <span className="font-mono bg-[#FAF7F2] px-2 py-0.5 rounded-md border border-[#E5E2DD]">
                {initialItem.product.code}
              </span>
              <span>•</span>
              <span className="font-semibold text-[#424843]">
                {initialItem.branch.name.replace("Plumeria ", "")}
              </span>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className="block font-semibold text-[#775A19] mb-1">
                Chi Nhánh Áp Dụng (*)
              </label>
              <select
                value={branchId}
                onChange={(e) => handleBranchChange(e.target.value)}
                disabled={isBranchManager}
                required
                className="w-full px-3 py-2.5 rounded-xl border border-[#E5E2DD] bg-white font-medium disabled:bg-[#F0EDE9] focus:outline-none focus:ring-1 focus:ring-[#C5A059]"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-[#775A19] mb-1">
                Tinh Dầu / Dược Liệu (*)
              </label>
              <select
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                required
                className="w-full px-3 py-2.5 rounded-xl border border-[#E5E2DD] bg-white font-medium focus:outline-none focus:ring-1 focus:ring-[#C5A059]"
              >
                {products.length === 0 ? (
                  <option value="">Chưa có mặt hàng trong danh mục</option>
                ) : (
                  !productId && <option value="">-- Chọn mặt hàng --</option>
                )}
                {products.map((p) => {
                  const exists = usedInSelectedBranch.has(p.id);
                  return (
                    <option key={p.id} value={p.id} disabled={exists}>
                      {p.name} ({p.code} · {p.unit})
                      {exists ? " — Đã có trong kho" : ""}
                    </option>
                  );
                })}
              </select>
              {products.length > 0 &&
                products.every((p) => usedInSelectedBranch.has(p.id)) && (
                  <p className="text-[11px] text-amber-700 mt-1">
                    Tất cả tinh dầu & dược liệu hiện có đã được thêm vào kho chi nhánh này.
                  </p>
                )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-[#775A19] mb-1">
              Số Lượng Tồn Kho ({unitLabel}) (*)
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              required
              className="w-full px-3 py-2.5 rounded-xl border border-[#E5E2DD] bg-white font-bold text-sm text-[#032517] focus:outline-none focus:ring-1 focus:ring-[#C5A059]"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {[50, 100, 200].map((delta) => (
                <button
                  key={delta}
                  type="button"
                  onClick={() => handleQuickAdd(delta)}
                  className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-[#1B3B2B]/10 hover:bg-[#1B3B2B]/20 text-[#1B3B2B] font-semibold text-[11px] transition"
                >
                  <Plus className="w-3 h-3" />
                  {delta} {unitLabel}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#775A19] mb-1">
              Ngưỡng Cảnh Báo Tối Thiểu ({unitLabel}) (*)
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={reorderLevel}
              onChange={(e) => setReorderLevel(e.target.value)}
              required
              className="w-full px-3 py-2.5 rounded-xl border border-[#E5E2DD] bg-white font-bold text-sm text-[#775A19] focus:outline-none focus:ring-1 focus:ring-[#C5A059]"
            />
            <p className="text-[11px] text-[#424843] mt-2 leading-relaxed">
              Hệ thống phát cảnh báo đỏ khi tồn kho nhỏ hơn hoặc bằng ngưỡng này.
            </p>
          </div>
        </div>

        <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#E5E2DD]">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 rounded-xl border border-[#E5E2DD] bg-white hover:bg-[#F0EDE9] font-semibold text-[#424843] transition"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={
              loading ||
              (!isEdit &&
                (!branchId ||
                  !productId ||
                  usedInSelectedBranch.has(productId)))
            }
            className="px-5 py-2 rounded-xl bg-[#1B3B2B] hover:bg-[#032517] text-[#FED488] font-bold shadow-sm inline-flex items-center gap-1.5 transition disabled:opacity-50"
          >
            <Check className="w-4 h-4" />
            <span>
              {loading
                ? "Đang lưu..."
                : isEdit
                ? "Lưu Thay Đổi"
                : "Thêm Vào Kho"}
            </span>
          </button>
        </div>
      </form>
    </InventoryModalShell>
  );
}
