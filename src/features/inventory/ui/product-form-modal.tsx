"use client";

import React, { useState } from "react";
import { FlaskConical, Check } from "lucide-react";
import { formatVND } from "@/shared/lib/utils";
import {
  InventoryProductItem,
  createProductAction,
  updateProductAction,
} from "../actions/inventory-actions";
import { InventoryModalShell } from "./inventory-modal-shell";

const PRESET_UNITS = ["ml", "g", "chai", "gói", "bộ", "lọ"];

interface ProductFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (message: string) => void;
  isSuperAdmin: boolean;
  initialProduct?: InventoryProductItem | null;
}

export function ProductFormModal(props: ProductFormModalProps) {
  if (!props.isOpen) return null;
  return (
    <ProductFormModalContent
      key={props.initialProduct?.id ?? "new"}
      {...props}
    />
  );
}

function ProductFormModalContent({
  isOpen,
  onClose,
  onSuccess,
  isSuperAdmin,
  initialProduct,
}: ProductFormModalProps) {
  const isEdit = Boolean(initialProduct?.id);

  const [name, setName] = useState(initialProduct?.name ?? "");
  const [code, setCode] = useState(initialProduct?.code ?? "");
  const [unit, setUnit] = useState(initialProduct?.unit ?? "ml");
  const [costPrice, setCostPrice] = useState(
    initialProduct ? String(initialProduct.costPrice) : "500"
  );
  const [sellingPrice, setSellingPrice] = useState(
    initialProduct?.sellingPrice !== null &&
      initialProduct?.sellingPrice !== undefined
      ? String(initialProduct.sellingPrice)
      : ""
  );
  const [initInBranches, setInitInBranches] = useState(!isEdit);
  const [initialQuantity, setInitialQuantity] = useState("200");
  const [initialReorderLevel, setInitialReorderLevel] = useState("50");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedCost = Number(costPrice);
    if (!Number.isFinite(parsedCost) || parsedCost < 0) {
      setError("Giá vốn phải là số không âm.");
      return;
    }

    const parsedSelling =
      sellingPrice.trim() === "" ? null : Number(sellingPrice);
    if (
      parsedSelling !== null &&
      (!Number.isFinite(parsedSelling) || parsedSelling < 0)
    ) {
      setError("Giá bán phải là số không âm.");
      return;
    }

    setLoading(true);
    const res =
      isEdit && initialProduct
        ? await updateProductAction(initialProduct.id, {
            code: code.trim() || undefined,
            name,
            unit,
            costPrice: parsedCost,
            sellingPrice: parsedSelling,
          })
        : await createProductAction({
            code: code.trim() || undefined,
            name,
            unit,
            costPrice: parsedCost,
            sellingPrice: parsedSelling,
            initInBranches,
            initialQuantity: Number(initialQuantity),
            initialReorderLevel: Number(initialReorderLevel),
          });
    setLoading(false);

    if (!res.success) {
      setError(res.error || "Không thể lưu tinh dầu / dược liệu.");
      return;
    }

    onSuccess(res.message || "Đã lưu danh mục tinh dầu & dược liệu.");
    onClose();
  };

  const previewCost = Number(costPrice);
  const previewSell = sellingPrice.trim() ? Number(sellingPrice) : null;

  return (
    <InventoryModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={
        isEdit
          ? "Chỉnh Sửa Tinh Dầu & Dược Liệu"
          : "Thêm Tinh Dầu / Dược Liệu Mới"
      }
      subtitle="Quản lý danh mục nguyên liệu chuẩn hóa dùng cho tồn kho và định mức BOM"
      icon={<FlaskConical className="w-4 h-4" />}
      error={error}
      disabled={loading}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block font-semibold text-[#775A19] mb-1">
              Tên Tinh Dầu / Dược Liệu (*)
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: Tinh dầu Trầm Hương Ngự Y"
              required
              className="w-full px-3 py-2.5 rounded-xl border border-[#E5E2DD] bg-white font-medium focus:outline-none focus:ring-1 focus:ring-[#C5A059]"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#775A19] mb-1">
              Mã SKU (Tùy chọn)
            </label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Tự sinh nếu trống"
              className="w-full px-3 py-2.5 rounded-xl border border-[#E5E2DD] bg-white font-mono uppercase focus:outline-none focus:ring-1 focus:ring-[#C5A059]"
            />
          </div>
        </div>

        <div>
          <label className="block font-semibold text-[#775A19] mb-1">
            Đơn Vị Tính (*)
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="ml, g, bộ..."
              required
              className="w-28 px-3 py-2 rounded-xl border border-[#E5E2DD] bg-white font-bold text-[#032517] focus:outline-none focus:ring-1 focus:ring-[#C5A059]"
            />
            <div className="flex flex-wrap gap-1.5">
              {PRESET_UNITS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setUnit(preset)}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition ${
                    unit === preset
                      ? "bg-[#1B3B2B] text-[#FED488] border-[#1B3B2B]"
                      : "bg-white text-[#424843] border-[#E5E2DD] hover:bg-[#F0EDE9]"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-[#775A19] mb-1">
              Giá Vốn / 1 {unit || "đơn vị"} (*)
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={costPrice}
              onChange={(e) => setCostPrice(e.target.value)}
              required
              className="w-full px-3 py-2.5 rounded-xl border border-[#E5E2DD] bg-white font-bold text-[#032517] focus:outline-none focus:ring-1 focus:ring-[#C5A059]"
            />
            <span className="text-[11px] text-[#424843] mt-1 block">
              {Number.isFinite(previewCost) ? formatVND(previewCost) : "—"}
            </span>
          </div>

          <div>
            <label className="block font-semibold text-[#775A19] mb-1">
              Giá Bán Tham Khảo (Tùy chọn)
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={sellingPrice}
              onChange={(e) => setSellingPrice(e.target.value)}
              placeholder="Để trống nếu chỉ tiêu hao nội bộ"
              className="w-full px-3 py-2.5 rounded-xl border border-[#E5E2DD] bg-white font-bold text-[#775A19] focus:outline-none focus:ring-1 focus:ring-[#C5A059]"
            />
            <span className="text-[11px] text-[#775A19] mt-1 block">
              {previewSell !== null && Number.isFinite(previewSell)
                ? formatVND(previewSell)
                : "Tiêu hao nội bộ"}
            </span>
          </div>
        </div>

        {!isEdit && (
          <div className="p-3.5 rounded-2xl bg-white border border-[#E5E2DD] space-y-3">
            <label className="flex items-center justify-between cursor-pointer">
              <div>
                <div className="font-bold text-[#032517]">
                  {isSuperAdmin
                    ? "Khởi tạo tồn kho tại tất cả chi nhánh đang hoạt động"
                    : "Khởi tạo ngay vào kho chi nhánh đang phụ trách"}
                </div>
                <div className="text-[11px] text-[#424843]">
                  Tự động tạo dòng tồn kho ban đầu để sẵn sàng khấu trừ BOM
                </div>
              </div>
              <input
                type="checkbox"
                checked={initInBranches}
                onChange={(e) => setInitInBranches(e.target.checked)}
                className="w-4 h-4 accent-[#1B3B2B]"
              />
            </label>

            {initInBranches && (
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#F0EDE9]">
                <div>
                  <label className="block text-[11px] font-semibold text-[#775A19] mb-1">
                    Tồn ban đầu ({unit || "đơn vị"})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={initialQuantity}
                    onChange={(e) => setInitialQuantity(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5E2DD] bg-[#FAF7F2] font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#775A19] mb-1">
                    Ngưỡng cảnh báo ({unit || "đơn vị"})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={initialReorderLevel}
                    onChange={(e) => setInitialReorderLevel(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5E2DD] bg-[#FAF7F2] font-bold"
                  />
                </div>
              </div>
            )}
          </div>
        )}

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
            disabled={loading}
            className="px-5 py-2 rounded-xl bg-[#1B3B2B] hover:bg-[#032517] text-[#FED488] font-bold shadow-sm inline-flex items-center gap-1.5 transition disabled:opacity-50"
          >
            <Check className="w-4 h-4" />
            <span>
              {loading
                ? "Đang lưu..."
                : isEdit
                ? "Cập Nhật Dược Liệu"
                : "Tạo Dược Liệu"}
            </span>
          </button>
        </div>
      </form>
    </InventoryModalShell>
  );
}
