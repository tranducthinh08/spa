"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Package,
  Plus,
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";
import { useRoleContext } from "@/shared/components/role-switcher-bar";
import { updateInventoryStockAction } from "@/features/pos/actions/pos-actions";
import {
  BranchInventoryItem,
  InventoryProductItem,
  InventoryWorkspaceData,
  ServiceConsumableItem,
  getInventoryWorkspaceAction,
} from "@/features/inventory/actions/inventory-actions";
import { InventoryStockTab } from "@/features/inventory/ui/inventory-stock-tab";
import { ProductCatalogTab } from "@/features/inventory/ui/product-catalog-tab";
import { ServiceBomTab } from "@/features/inventory/ui/service-bom-tab";
import { BranchInventoryModal } from "@/features/inventory/ui/branch-inventory-modal";
import { ProductFormModal } from "@/features/inventory/ui/product-form-modal";
import { ConsumableFormModal } from "@/features/inventory/ui/consumable-form-modal";
import {
  DeleteInventoryModal,
  DeleteTarget,
} from "@/features/inventory/ui/delete-inventory-modal";

type ActiveTab = "inventory" | "products" | "consumables";

interface InventoryClientViewProps {
  initialData: InventoryWorkspaceData | null;
}

export function InventoryClientView({ initialData }: InventoryClientViewProps) {
  const { currentPersona, selectedBranch } = useRoleContext();
  const isBranchManager = currentPersona.role === "BRANCH_MANAGER";
  const isSuperAdmin = currentPersona.role === "SUPER_ADMIN";

  const [data, setData] = useState<InventoryWorkspaceData | null>(initialData);
  const [activeTab, setActiveTab] = useState<ActiveTab>("inventory");
  const [loading, setLoading] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [stockFilter, setStockFilter] = useState<"ALL" | "LOW" | "OK">("ALL");
  const [serviceFilter, setServiceFilter] = useState("ALL");
  const [notification, setNotification] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [inventoryModalOpen, setInventoryModalOpen] = useState(false);
  const [editingInventory, setEditingInventory] =
    useState<BranchInventoryItem | null>(null);

  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] =
    useState<InventoryProductItem | null>(null);

  const [consumableModalOpen, setConsumableModalOpen] = useState(false);
  const [editingConsumable, setEditingConsumable] =
    useState<ServiceConsumableItem | null>(null);
  const [defaultBomServiceId, setDefaultBomServiceId] = useState<
    string | undefined
  >(undefined);

  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);

  const firstMountRef = useRef(true);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showNotice = useCallback((message: string) => {
    setActionError(null);
    setNotification(message);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setNotification(null), 3800);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const loadWorkspace = useCallback(async (branch: string) => {
    setLoading(true);
    const res = await getInventoryWorkspaceAction(branch);
    if (res.success && res.data) {
      setData(res.data);
      setActionError(null);
    } else if (!res.success && res.error) {
      setActionError(res.error);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (firstMountRef.current) {
      firstMountRef.current = false;
      if (!selectedBranch || selectedBranch === "ALL") {
        return;
      }
    }
    let cancelled = false;
    getInventoryWorkspaceAction(selectedBranch).then((res) => {
      if (cancelled) return;
      if (res.success && res.data) {
        setData(res.data);
        setActionError(null);
      } else if (!res.success && res.error) {
        setActionError(res.error);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [selectedBranch]);

  const handleQuickRestock = async (item: BranchInventoryItem) => {
    setUpdatingId(item.id);
    const res = await updateInventoryStockAction({
      branchId: item.branchId,
      productId: item.productId,
      deltaQuantity: 100,
      reason: "Bổ sung kho chi nhánh",
    });
    setUpdatingId(null);

    if (!res.success) {
      setActionError(res.error || "Không thể nhập bổ sung kho.");
      return;
    }

    showNotice(
      `Đã nhập nhanh +100 ${item.product.unit} "${item.product.name}".`
    );
    loadWorkspace(selectedBranch);
  };

  const handlePrimaryCreate = () => {
    if (activeTab === "inventory") {
      setEditingInventory(null);
      setInventoryModalOpen(true);
    } else if (activeTab === "products") {
      setEditingProduct(null);
      setProductModalOpen(true);
    } else {
      setEditingConsumable(null);
      setDefaultBomServiceId(
        serviceFilter !== "ALL" ? serviceFilter : undefined
      );
      setConsumableModalOpen(true);
    }
  };

  const primaryCtaLabel =
    activeTab === "inventory"
      ? "Thêm Vào Kho Chi Nhánh"
      : activeTab === "products"
      ? "Thêm Tinh Dầu / Dược Liệu"
      : "Thêm Định Mức BOM";

  const inventoryList = data?.inventory ?? [];
  const lowStockAlerts = data?.lowStockAlerts ?? [];
  const products = data?.products ?? [];
  const consumables = data?.consumables ?? [];
  const branches = data?.branches ?? [];
  const services = data?.services ?? [];

  const lowStockNamesPreview = lowStockAlerts
    .slice(0, 3)
    .map((item) => item.product.name)
    .join(", ");

  const configuredServicesCount = new Set(consumables.map((c) => c.serviceId))
    .size;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-[#E5E2DD] shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-serif font-bold text-xl text-[#032517]">
              Quản Trị Kho Tinh Dầu & Định Mức BOM
            </h1>
            <span className="text-xs bg-amber-100 text-amber-800 font-bold px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
              <Package className="w-3.5 h-3.5" />
              Tự Động Khấu Trừ
            </span>
          </div>
          <p className="text-xs text-[#424843] mt-0.5">
            Thêm, sửa, xóa tồn kho chi nhánh, danh mục tinh dầu dược liệu và định mức tiêu hao cho từng liệu trình
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          <button
            type="button"
            onClick={() => loadWorkspace(selectedBranch)}
            disabled={loading}
            title="Làm mới dữ liệu"
            className="p-2.5 rounded-xl border border-[#E5E2DD] hover:bg-[#FAF7F2] text-[#424843] transition"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={handlePrimaryCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B3B2B] hover:bg-[#032517] text-[#FED488] font-bold text-xs shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            <span>{primaryCtaLabel}</span>
          </button>
        </div>
      </div>

      {/* Feedback banners */}
      {notification && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{notification}</span>
        </div>
      )}

      {actionError && (
        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-900 text-xs font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-4 border border-[#E5E2DD] shadow-xs">
          <span className="text-[11px] font-semibold text-[#775A19] uppercase tracking-wider block mb-1">
            Mặt Hàng Trong Kho
          </span>
          <div className="text-2xl font-serif font-bold text-[#032517]">
            {data?.totalItems ?? 0}
          </div>
          <span className="text-[11px] text-[#424843] mt-1 block">
            Dòng tồn kho theo chi nhánh
          </span>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-[#E5E2DD] shadow-xs">
          <span className="text-[11px] font-semibold text-red-700 uppercase tracking-wider block mb-1">
            Dưới Ngưỡng An Toàn
          </span>
          <div
            className={`text-2xl font-serif font-bold ${
              (data?.criticalCount ?? 0) > 0
                ? "text-red-700"
                : "text-emerald-800"
            }`}
          >
            {data?.criticalCount ?? 0}
          </div>
          <span className="text-[11px] text-[#424843] mt-1 block">
            {(data?.criticalCount ?? 0) > 0
              ? "Cần nhập bổ sung ngay"
              : "Tất cả đạt định mức"}
          </span>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-[#E5E2DD] shadow-xs">
          <span className="text-[11px] font-semibold text-[#775A19] uppercase tracking-wider block mb-1">
            Danh Mục Dược Liệu
          </span>
          <div className="text-2xl font-serif font-bold text-[#032517]">
            {products.length}
          </div>
          <span className="text-[11px] text-[#424843] mt-1 block">
            Tinh dầu, thảo dược & vật tư
          </span>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-[#E5E2DD] shadow-xs">
          <span className="text-[11px] font-semibold text-[#775A19] uppercase tracking-wider block mb-1">
            Cấu Hình Định Mức BOM
          </span>
          <div className="text-2xl font-serif font-bold text-[#032517]">
            {consumables.length}
          </div>
          <span className="text-[11px] text-[#424843] mt-1 block">
            Áp dụng trên {configuredServicesCount}/{services.length} liệu trình
          </span>
        </div>
      </div>

      {/* Low Stock Banner Alert */}
      {(data?.criticalCount ?? 0) > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex items-center justify-between gap-3 text-xs text-red-900">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
            <div>
              <span className="font-bold">
                Phát hiện {data?.criticalCount} mục tồn kho dưới ngưỡng an toàn:
              </span>
              <span className="ml-1 text-red-800">
                {lowStockNamesPreview}
                {lowStockAlerts.length > 3
                  ? ` và ${lowStockAlerts.length - 3} mục khác`
                  : ""}{" "}
                đang cần nhập bổ sung để phục vụ các ca tiếp theo.
              </span>
            </div>
          </div>
          <span className="text-[11px] font-bold bg-red-200 text-red-900 px-2.5 py-1 rounded-full shrink-0">
            Cảnh Báo Đỏ
          </span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-[#E5E2DD] shadow-xs">
        {[
          {
            id: "inventory" as const,
            label: "Tồn Kho Chi Nhánh",
            count: inventoryList.length,
            icon: Package,
          },
          {
            id: "products" as const,
            label: "Danh Mục Tinh Dầu & Dược Liệu",
            count: products.length,
            icon: FlaskConical,
          },
          {
            id: "consumables" as const,
            label: "Định Mức Tiêu Hao (BOM)",
            count: consumables.length,
            icon: SlidersHorizontal,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                setSearchQuery("");
              }}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
                isActive
                  ? "bg-[#1B3B2B] text-[#FED488] shadow-xs"
                  : "text-[#424843] hover:bg-[#FAF7F2]"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] ${
                  isActive
                    ? "bg-white/15 text-[#FED488]"
                    : "bg-[#F0EDE9] text-[#775A19]"
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === "inventory" && (
        <InventoryStockTab
          items={inventoryList}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          stockFilter={stockFilter}
          onStockFilterChange={setStockFilter}
          updatingId={updatingId}
          onQuickRestock={handleQuickRestock}
          onEdit={(item) => {
            setEditingInventory(item);
            setInventoryModalOpen(true);
          }}
          onDelete={(item) => setDeleteTarget({ kind: "inventory", item })}
          onAddNew={() => {
            setEditingInventory(null);
            setInventoryModalOpen(true);
          }}
        />
      )}

      {activeTab === "products" && (
        <ProductCatalogTab
          products={products}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onEdit={(item) => {
            setEditingProduct(item);
            setProductModalOpen(true);
          }}
          onDelete={(item) => setDeleteTarget({ kind: "product", item })}
          onAddNew={() => {
            setEditingProduct(null);
            setProductModalOpen(true);
          }}
        />
      )}

      {activeTab === "consumables" && (
        <ServiceBomTab
          services={services}
          consumables={consumables}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          serviceFilter={serviceFilter}
          onServiceFilterChange={setServiceFilter}
          onAddForService={(serviceId) => {
            setEditingConsumable(null);
            setDefaultBomServiceId(serviceId);
            setConsumableModalOpen(true);
          }}
          onEdit={(item) => {
            setEditingConsumable(item);
            setDefaultBomServiceId(undefined);
            setConsumableModalOpen(true);
          }}
          onDelete={(item) => setDeleteTarget({ kind: "consumable", item })}
        />
      )}

      {/* Modals */}
      <BranchInventoryModal
        isOpen={inventoryModalOpen}
        onClose={() => setInventoryModalOpen(false)}
        onSuccess={(msg) => {
          showNotice(msg);
          loadWorkspace(selectedBranch);
        }}
        branches={branches}
        products={products}
        existingInventory={inventoryList}
        defaultBranchFilter={selectedBranch}
        isBranchManager={isBranchManager}
        initialItem={editingInventory}
      />

      <ProductFormModal
        isOpen={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        onSuccess={(msg) => {
          showNotice(msg);
          loadWorkspace(selectedBranch);
        }}
        isSuperAdmin={isSuperAdmin}
        initialProduct={editingProduct}
      />

      <ConsumableFormModal
        isOpen={consumableModalOpen}
        onClose={() => setConsumableModalOpen(false)}
        onSuccess={(msg) => {
          showNotice(msg);
          loadWorkspace(selectedBranch);
        }}
        services={services}
        products={products}
        existingConsumables={consumables}
        defaultServiceId={defaultBomServiceId}
        initialConsumable={editingConsumable}
      />

      <DeleteInventoryModal
        target={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onSuccess={(msg) => {
          showNotice(msg);
          loadWorkspace(selectedBranch);
        }}
      />
    </div>
  );
}
