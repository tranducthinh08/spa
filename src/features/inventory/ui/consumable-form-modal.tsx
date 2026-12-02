"use client";

import React, { useMemo, useState } from "react";
import { SlidersHorizontal, Check } from "lucide-react";
import { formatVND } from "@/shared/lib/utils";
import {
  InventoryProductItem,
  ServiceConsumableItem,
  ServiceOption,
  createServiceConsumableAction,
  updateServiceConsumableAction,
} from "../actions/inventory-actions";
import { InventoryModalShell } from "./inventory-modal-shell";

interface ConsumableFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (message: string) => void;
  services: ServiceOption[];
  products: InventoryProductItem[];
  existingConsumables: ServiceConsumableItem[];
  defaultServiceId?: string;
  initialConsumable?: ServiceConsumableItem | null;
}

export function ConsumableFormModal(props: ConsumableFormModalProps) {
  if (!props.isOpen) return null;
  const formKey = `${props.initialConsumable?.id ?? "new"}-${props.defaultServiceId ?? "all"}`;
  return <ConsumableFormModalContent key={formKey} {...props} />;
}

function ConsumableFormModalContent({
  isOpen,
  onClose,
  onSuccess,
  services,
  products,
  existingConsumables,
  defaultServiceId,
  initialConsumable,
}: ConsumableFormModalProps) {
  const isEdit = Boolean(initialConsumable?.id);

  const initialServiceId =
    initialConsumable?.serviceId || defaultServiceId || services[0]?.id || "";
  const initialProductId = useMemo(() => {
    if (initialConsumable) return initialConsumable.productId;
    const used = new Set(
      existingConsumables
        .filter((c) => c.serviceId === initialServiceId)
        .map((c) => c.productId)
    );
    return products.find((p) => !used.has(p.id))?.id || "";
  }, [initialConsumable, existingConsumables, initialServiceId, products]);

  const [serviceId, setServiceId] = useState(initialServiceId);
  const [productId, setProductId] = useState(initialProductId);
  const [quantity, setQuantity] = useState(
    initialConsumable ? String(initialConsumable.quantity) : "30"
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const usedProductsForService = useMemo(() => {
    return new Set(
      existingConsumables
        .filter(
          (c) =>
            c.serviceId === serviceId &&
            (!initialConsumable || c.id !== initialConsumable.id)
        )
        .map((c) => c.productId)
    );
  }, [existingConsumables, serviceId, initialConsumable]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === productId) || null,
    [products, productId]
  );

  const handleServiceChange = (nextServiceId: string) => {
    setServiceId(nextServiceId);
    if (!isEdit) {
      const nextUsed = new Set(
        existingConsumables
          .filter((c) => c.serviceId === nextServiceId)
          .map((c) => c.productId)
      );
      if (!productId || nextUsed.has(productId)) {
        const firstAvailable = products.find((p) => !nextUsed.has(p.id));
        setProductId(firstAvailable?.id || "");
      }
    }
  };

  const parsedQty = Number(quantity);
  const estimatedCost =
    selectedProduct && Number.isFinite(parsedQty) && parsedQty > 0
      ? parsedQty * selectedProduct.costPrice
      : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setError("Định mức tiêu hao mỗi ca phải lớn hơn 0.");
      return;
    }

    setLoading(true);
    const res =
      isEdit && initialConsumable
        ? await updateServiceConsumableAction(initialConsumable.id, {
            serviceId,
            productId,
            quantity: parsedQty,
          })
        : await createServiceConsumableAction({
            serviceId,
            productId,
            quantity: parsedQty,
          });
    setLoading(false);

    if (!res.success) {
      setError(res.error || "Không thể lưu định mức tiêu hao.");
      return;
    }

    onSuccess(res.message || "Đã lưu định mức tiêu hao BOM.");
    onClose();
  };

  return (
    <InventoryModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={
        isEdit
          ? "Chỉnh Sửa Định Mức Tiêu Hao (BOM)"
          : "Thêm Định Mức Tiêu Hao Cho Dịch Vụ"
      }
      subtitle="Hệ thống tự động trừ đúng định mức này khỏi kho chi nhánh khi hoàn tất ca trị liệu"
      icon={<SlidersHorizontal className="w-4 h-4" />}
      error={error}
      disabled={loading}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block font-semibold text-[#775A19] mb-1">
            Liệu Trình Dịch Vụ (*)
          </label>
          <select
            value={serviceId}
            onChange={(e) => handleServiceChange(e.target.value)}
            required
            className="w-full px-3 py-2.5 rounded-xl border border-[#E5E2DD] bg-white font-medium focus:outline-none focus:ring-1 focus:ring-[#C5A059]"
          >
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.durationMinutes} phút · {s.category.name})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-semibold text-[#775A19] mb-1">
            Tinh Dầu / Dược Liệu Tiêu Hao (*)
          </label>
          <select
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            required
            className="w-full px-3 py-2.5 rounded-xl border border-[#E5E2DD] bg-white font-medium focus:outline-none focus:ring-1 focus:ring-[#C5A059]"
          >
            {!productId && <option value="">-- Chọn dược liệu --</option>}
            {products.map((p) => {
              const isDuplicate = usedProductsForService.has(p.id);
              return (
                <option key={p.id} value={p.id} disabled={isDuplicate}>
                  {p.name} ({p.code} · {p.unit})
                  {isDuplicate ? " — Đã có định mức" : ""}
                </option>
              );
            })}
          </select>
          {!isEdit &&
            products.length > 0 &&
            products.every((p) => usedProductsForService.has(p.id)) && (
              <p className="text-[11px] text-amber-700 mt-1">
                Liệu trình này đã cấu hình định mức cho toàn bộ dược liệu hiện có.
              </p>
            )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-[#775A19] mb-1">
              Lượng Tiêu Hao / 1 Ca ({selectedProduct?.unit || "đơn vị"}) (*)
            </label>
            <input
              type="number"
              min="0.01"
              step="any"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              required
              className="w-full px-3 py-2.5 rounded-xl border border-[#E5E2DD] bg-white font-bold text-sm text-[#032517] focus:outline-none focus:ring-1 focus:ring-[#C5A059]"
            />
          </div>

          <div className="p-3 rounded-2xl bg-white border border-[#E5E2DD] flex flex-col justify-center">
            <span className="text-[11px] font-semibold text-[#775A19]">
              Giá Vốn Định Mức / 1 Ca
            </span>
            <span className="text-base font-serif font-bold text-[#032517] mt-0.5">
              {formatVND(estimatedCost)}
            </span>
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
              !serviceId ||
              !productId ||
              usedProductsForService.has(productId)
            }
            className="px-5 py-2 rounded-xl bg-[#1B3B2B] hover:bg-[#032517] text-[#FED488] font-bold shadow-sm inline-flex items-center gap-1.5 transition disabled:opacity-50"
          >
            <Check className="w-4 h-4" />
            <span>
              {loading
                ? "Đang lưu..."
                : isEdit
                ? "Cập Nhật Định Mức"
                : "Lưu Định Mức"}
            </span>
          </button>
        </div>
      </form>
    </InventoryModalShell>
  );
}
