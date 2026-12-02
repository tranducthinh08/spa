"use client";

import React from "react";
import { Edit2, FlaskConical, Plus, Search, Trash2 } from "lucide-react";
import { formatVND } from "@/shared/lib/utils";
import { InventoryProductItem } from "../actions/inventory-actions";

interface ProductCatalogTabProps {
  products: InventoryProductItem[];
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onEdit: (product: InventoryProductItem) => void;
  onDelete: (product: InventoryProductItem) => void;
  onAddNew: () => void;
}

export function ProductCatalogTab({
  products,
  searchQuery,
  onSearchChange,
  onEdit,
  onDelete,
  onAddNew,
}: ProductCatalogTabProps) {
  const filteredProducts = products.filter((p) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.code.toLowerCase().includes(q) ||
      p.unit.toLowerCase().includes(q)
    );
  });

  return (
    <div className="bg-white rounded-2xl border border-[#E5E2DD] shadow-xs overflow-hidden">
      <div className="p-4 border-b border-[#E5E2DD] bg-[#FAF7F2] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#775A19] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Tìm theo tên dược liệu, mã SKU hoặc đơn vị..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E5E2DD] bg-white text-xs focus:outline-none focus:ring-1 focus:ring-[#C5A059]"
          />
        </div>
        <span className="text-xs font-semibold text-[#775A19]">
          {filteredProducts.length} loại tinh dầu & dược liệu
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#E5E2DD] text-[#775A19] uppercase font-semibold bg-[#FAF7F2]/60">
              <th className="p-3.5">Mã & Tên Tinh Dầu / Dược Liệu</th>
              <th className="p-3.5">Đơn Vị Tính</th>
              <th className="p-3.5">Giá Vốn / ĐV</th>
              <th className="p-3.5">Giá Bán Tham Khảo</th>
              <th className="p-3.5">Phạm Vi Áp Dụng</th>
              <th className="p-3.5 text-right">Thao Tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0EDE9]">
            {filteredProducts.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-[#424843]">
                  <p className="font-medium mb-2">
                    Chưa có tinh dầu / dược liệu nào khớp từ khóa tìm kiếm.
                  </p>
                  <button
                    type="button"
                    onClick={onAddNew}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B3B2B] text-[#FED488] font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Thêm Tinh Dầu / Dược Liệu</span>
                  </button>
                </td>
              </tr>
            ) : (
              filteredProducts.map((product) => (
                <tr key={product.id} className="hover:bg-[#FAF7F2] transition">
                  <td className="p-3.5">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-[#1B3B2B]/10 text-[#1B3B2B] flex items-center justify-center shrink-0">
                        <FlaskConical className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="font-bold text-sm text-[#032517]">
                          {product.name}
                        </div>
                        <div className="text-[11px] text-[#775A19] font-mono">
                          {product.code}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="p-3.5">
                    <span className="px-2.5 py-1 rounded-lg bg-[#FAF7F2] border border-[#E5E2DD] font-bold text-[#032517]">
                      {product.unit}
                    </span>
                  </td>
                  <td className="p-3.5 font-semibold text-[#1C1C19]">
                    {formatVND(product.costPrice)}
                  </td>
                  <td className="p-3.5 text-[#775A19] font-semibold">
                    {product.sellingPrice !== null
                      ? formatVND(product.sellingPrice)
                      : "Tiêu hao nội bộ"}
                  </td>
                  <td className="p-3.5 text-[#424843]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-medium">
                        {product._count.branchInventories} chi nhánh
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200 text-[11px] font-medium">
                        {product._count.serviceConsumables} định mức
                      </span>
                    </div>
                  </td>
                  <td className="p-3.5 text-right">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => onEdit(product)}
                        title="Sửa thông tin dược liệu"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#E5E2DD] bg-white hover:bg-[#FAF7F2] text-[#032517] font-semibold transition"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>Sửa</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(product)}
                        title="Xóa dược liệu"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-700 font-semibold transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Xóa</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
