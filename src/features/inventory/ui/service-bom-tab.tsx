"use client";

import React, { useMemo } from "react";
import {
  Edit2,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import { formatVND } from "@/shared/lib/utils";
import {
  ServiceConsumableItem,
  ServiceOption,
} from "../actions/inventory-actions";

interface ServiceBomTabProps {
  services: ServiceOption[];
  consumables: ServiceConsumableItem[];
  searchQuery: string;
  onSearchChange: (value: string) => void;
  serviceFilter: string;
  onServiceFilterChange: (value: string) => void;
  onAddForService: (serviceId?: string) => void;
  onEdit: (consumable: ServiceConsumableItem) => void;
  onDelete: (consumable: ServiceConsumableItem) => void;
}

export function ServiceBomTab({
  services,
  consumables,
  searchQuery,
  onSearchChange,
  serviceFilter,
  onServiceFilterChange,
  onAddForService,
  onEdit,
  onDelete,
}: ServiceBomTabProps) {
  const groupedServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const byService = new Map<string, ServiceConsumableItem[]>();
    for (const item of consumables) {
      const list = byService.get(item.serviceId) ?? [];
      list.push(item);
      byService.set(item.serviceId, list);
    }

    return services
      .filter((srv) => serviceFilter === "ALL" || srv.id === serviceFilter)
      .map((srv) => {
        const allItems = byService.get(srv.id) ?? [];
        const matchedItems = q
          ? allItems.filter(
              (c) =>
                c.product.name.toLowerCase().includes(q) ||
                c.product.code.toLowerCase().includes(q)
            )
          : allItems;
        const serviceMatches =
          !q ||
          srv.name.toLowerCase().includes(q) ||
          srv.code.toLowerCase().includes(q) ||
          srv.category.name.toLowerCase().includes(q);

        const visibleItems = serviceMatches ? allItems : matchedItems;
        const totalCostPerSession = allItems.reduce(
          (sum, c) => sum + c.quantity * c.product.costPrice,
          0
        );

        return {
          service: srv,
          items: visibleItems,
          visible: serviceMatches || matchedItems.length > 0,
          totalCostPerSession,
        };
      })
      .filter((group) => group.visible)
      .sort((a, b) => b.items.length - a.items.length);
  }, [services, consumables, searchQuery, serviceFilter]);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-[#E5E2DD] shadow-xs p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#775A19] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Tìm theo tên liệu trình hoặc tinh dầu định mức..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E5E2DD] bg-[#FAF7F2] text-xs focus:outline-none focus:ring-1 focus:ring-[#C5A059]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={serviceFilter}
            onChange={(e) => onServiceFilterChange(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#E5E2DD] bg-[#FAF7F2] text-xs font-medium focus:outline-none focus:ring-1 focus:ring-[#C5A059]"
          >
            <option value="ALL">Tất cả liệu trình ({services.length})</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {groupedServices.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E5E2DD] p-8 text-center text-xs text-[#424843]">
          Không tìm thấy liệu trình hoặc định mức tiêu hao phù hợp.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {groupedServices.map(({ service, items, totalCostPerSession }) => (
            <div
              key={service.id}
              className="bg-white rounded-2xl border border-[#E5E2DD] shadow-xs overflow-hidden"
            >
              <div className="px-4 py-3.5 bg-[#FAF7F2] border-b border-[#E5E2DD] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#1B3B2B] text-[#FED488] flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-serif font-bold text-sm text-[#032517]">
                        {service.name}
                      </h3>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#1B3B2B]/10 text-[#1B3B2B] font-semibold">
                        {service.category.name}
                      </span>
                      <span className="text-[11px] text-[#424843]">
                        {service.durationMinutes} phút
                      </span>
                    </div>
                    <div className="text-[11px] text-[#775A19] mt-0.5">
                      Chi phí BOM ước tính / 1 ca:{" "}
                      <strong className="text-[#032517]">
                        {formatVND(totalCostPerSession)}
                      </strong>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onAddForService(service.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B3B2B] hover:bg-[#032517] text-[#FED488] font-semibold text-xs transition self-start sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm Định Mức</span>
                </button>
              </div>

              {items.length === 0 ? (
                <div className="px-4 py-4 text-xs text-[#424843] flex items-center gap-2">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#775A19]" />
                  <span>
                    Liệu trình này chưa cấu hình định mức tiêu hao vật tư tự động.
                  </span>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#F0EDE9] text-[#775A19] uppercase font-semibold bg-white">
                        <th className="px-4 py-2.5">Tinh Dầu / Dược Liệu</th>
                        <th className="px-4 py-2.5">Định Mức / 1 Ca</th>
                        <th className="px-4 py-2.5">Chi Phí Vốn / Ca</th>
                        <th className="px-4 py-2.5 text-right">Thao Tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EDE9]">
                      {items.map((consumable) => (
                        <tr
                          key={consumable.id}
                          className="hover:bg-[#FAF7F2]/70 transition"
                        >
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#032517]">
                              {consumable.product.name}
                            </div>
                            <div className="text-[11px] font-mono text-[#775A19]">
                              {consumable.product.code}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 font-bold text-[#775A19]">
                              {consumable.quantity} {consumable.product.unit}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-medium text-[#1C1C19]">
                            {formatVND(
                              consumable.quantity * consumable.product.costPrice
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => onEdit(consumable)}
                                title="Sửa định mức"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#E5E2DD] bg-white hover:bg-[#FAF7F2] text-[#032517] font-semibold transition"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                <span>Sửa</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onDelete(consumable)}
                                title="Xóa định mức"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-700 font-semibold transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Xóa</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
