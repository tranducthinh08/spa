"use client";

import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Edit2,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { BranchInventoryItem } from "../actions/inventory-actions";

interface InventoryStockTabProps {
  items: BranchInventoryItem[];
  searchQuery: string;
  onSearchChange: (value: string) => void;
  stockFilter: "ALL" | "LOW" | "OK";
  onStockFilterChange: (value: "ALL" | "LOW" | "OK") => void;
  updatingId: string | null;
  onQuickRestock: (item: BranchInventoryItem) => void;
  onEdit: (item: BranchInventoryItem) => void;
  onDelete: (item: BranchInventoryItem) => void;
  onAddNew: () => void;
}

export function InventoryStockTab({
  items,
  searchQuery,
  onSearchChange,
  stockFilter,
  onStockFilterChange,
  updatingId,
  onQuickRestock,
  onEdit,
  onDelete,
  onAddNew,
}: InventoryStockTabProps) {
  const filteredItems = items.filter((item) => {
    const isLow = item.quantity <= item.reorderLevel;
    const matchStatus =
      stockFilter === "ALL" ||
      (stockFilter === "LOW" && isLow) ||
      (stockFilter === "OK" && !isLow);

    const q = searchQuery.trim().toLowerCase();
    const matchQuery =
      !q ||
      item.product.name.toLowerCase().includes(q) ||
      item.product.code.toLowerCase().includes(q) ||
      item.branch.name.toLowerCase().includes(q);

    return matchStatus && matchQuery;
  });

  return (
    <div className="bg-white rounded-2xl border border-[#E5E2DD] shadow-xs overflow-hidden">
      <div className="p-4 border-b border-[#E5E2DD] bg-[#FAF7F2] flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#775A19] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Tìm theo tên tinh dầu, mã SKU hoặc chi nhánh..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E5E2DD] bg-white text-xs focus:outline-none focus:ring-1 focus:ring-[#C5A059]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "ALL", label: "Tất cả" },
            { id: "LOW", label: "Sắp hết hàng" },
            { id: "OK", label: "Đầy đủ" },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onStockFilterChange(opt.id as "ALL" | "LOW" | "OK")}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                stockFilter === opt.id
                  ? "bg-[#1B3B2B] text-[#FED488] border-[#1B3B2B]"
                  : "bg-white text-[#424843] border-[#E5E2DD] hover:bg-[#F0EDE9]"
              }`}
            >
              {opt.label}
            </button>
          ))}
          <span className="text-xs font-semibold text-[#775A19] ml-2">
            {filteredItems.length} mặt hàng
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#E5E2DD] text-[#775A19] uppercase font-semibold bg-[#FAF7F2]/60">
              <th className="p-3.5">Mã & Tên Dược Liệu</th>
              <th className="p-3.5">Chi Nhánh</th>
              <th className="p-3.5">Tồn Kho Hiện Tại</th>
              <th className="p-3.5">Ngưỡng Tối Thiểu (BOM)</th>
              <th className="p-3.5">Trạng Thái</th>
              <th className="p-3.5 text-right">Thao Tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0EDE9]">
            {filteredItems.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-[#424843]">
                  <p className="font-medium mb-2">
                    Không tìm thấy bản ghi tồn kho phù hợp.
                  </p>
                  <button
                    type="button"
                    onClick={onAddNew}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B3B2B] text-[#FED488] font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Thêm Mặt Hàng Vào Kho</span>
                  </button>
                </td>
              </tr>
            ) : (
              filteredItems.map((item) => {
                const isLow = item.quantity <= item.reorderLevel;

                return (
                  <tr key={item.id} className="hover:bg-[#FAF7F2] transition">
                    <td className="p-3.5 font-medium text-[#1C1C19]">
                      <div className="font-bold text-sm text-[#032517]">
                        {item.product.name}
                      </div>
                      <div className="text-[11px] text-[#775A19] font-mono">
                        {item.product.code}
                      </div>
                    </td>
                    <td className="p-3.5 text-[#424843]">
                      {item.branch.name.replace("Plumeria ", "")}
                    </td>
                    <td className="p-3.5 font-bold text-sm">
                      <span
                        className={`inline-block whitespace-nowrap px-2.5 py-1 rounded-lg ${
                          isLow
                            ? "bg-red-100 text-red-700 font-extrabold"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {item.quantity} {item.product.unit}
                      </span>
                    </td>
                    <td className="p-3.5 text-[#424843] whitespace-nowrap">
                      {item.reorderLevel} {item.product.unit}
                    </td>
                    <td className="p-3.5">
                      {isLow ? (
                        <span className="whitespace-nowrap text-[11px] font-bold text-red-700 bg-red-100 px-2.5 py-1 rounded-full inline-flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          Sắp hết hàng
                        </span>
                      ) : (
                        <span className="whitespace-nowrap text-[11px] font-semibold text-emerald-800 bg-emerald-100 px-2.5 py-1 rounded-full inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                          Đầy đủ
                        </span>
                      )}
                    </td>
                    <td className="p-3.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onQuickRestock(item)}
                          disabled={updatingId === item.id}
                          title="Nhập nhanh +100 đơn vị"
                          className="whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#1B3B2B] hover:bg-[#032517] text-[#FED488] font-semibold text-xs transition disabled:opacity-50 shadow-xs"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>
                            {updatingId === item.id ? "Đang lưu..." : "100"}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onEdit(item)}
                          title="Sửa tồn kho & ngưỡng tối thiểu"
                          className="p-2 rounded-xl border border-[#E5E2DD] bg-white hover:bg-[#FAF7F2] text-[#032517] transition"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(item)}
                          title="Gỡ mặt hàng khỏi kho chi nhánh"
                          className="p-2 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-700 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
