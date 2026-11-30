"use client";

import React, { useState } from "react";
import { Sparkles, Clock, Crown, Search, CreditCard, ShoppingBag } from "lucide-react";
import { formatVND } from "@/shared/lib/utils";

type TabMode = "NEW_SERVICE" | "REDEEM_PACKAGE" | "BUY_PACKAGE";

interface Step2Props {
  categories: Array<{
    id: string;
    name: string;
    code: string;
    services: Array<any>;
  }>;
  customerPackages: Array<any>;
  selectedServiceId: string;
  selectedPackageId: string | null;
  onSelectService: (serviceId: string, packageId?: string | null) => void;
  onSearchPhonePackages?: (phone: string) => void;
  onModeChange?: (mode: TabMode) => void;
  initialMode?: TabMode;
}

export function BookingWizardStep2Service({
  categories,
  customerPackages,
  selectedServiceId,
  selectedPackageId,
  onSelectService,
  onSearchPhonePackages,
  onModeChange,
  initialMode,
}: Step2Props) {
  // Filter out PENDING_PAYMENT packages from "Dùng Thẻ Có Sẵn" display
  const activePackages = customerPackages.filter(
    (pkg) => pkg.status !== "PENDING_PAYMENT"
  );

  const resolveInitialTab = (): TabMode => {
    if (initialMode) return initialMode;
    if (activePackages.length > 0 || selectedPackageId) return "REDEEM_PACKAGE";
    return "NEW_SERVICE";
  };

  const [activeTab, setActiveTab] = useState<TabMode>(resolveInitialTab);
  const [phoneQuery, setPhoneQuery] = useState("");

  const allServices = categories.flatMap((c) => c.services);
  const packageServices = allServices.filter(
    (s) => Boolean(s.packagePrice) && s.packagePrice > 0 && (s.packageSessions ?? 0) > 0
  );

  const handleTabChange = (tab: TabMode) => {
    setActiveTab(tab);
    onModeChange?.(tab);
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-serif font-bold text-lg text-[#032517]">
          2. Chọn Liệu Trình Trị Liệu Hoặc Mua / Khấu Trừ Thẻ
        </h3>
        <p className="text-xs text-[#424843]">
          Quý khách có thể đặt dịch vụ trải nghiệm mới, sử dụng buổi điều trị trong thẻ đã sở hữu, hoặc đăng ký mua thẻ liệu trình nhiều buổi
        </p>
      </div>

      {/* Toggle Tabs – 3 options */}
      <div className="grid grid-cols-3 rounded-xl bg-[#FAF7F2] p-1 border border-[#E5E2DD] max-w-2xl gap-1">
        {/* Tab 1 – Liệu Trình Mới */}
        <button
          type="button"
          onClick={() => handleTabChange("NEW_SERVICE")}
          className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition truncate ${
            activeTab === "NEW_SERVICE"
              ? "bg-[#1B3B2B] text-[#FED488] shadow-xs"
              : "text-[#424843] hover:text-[#032517]"
          }`}
        >
          Liệu Trình Mới
        </button>

        {/* Tab 2 – Dùng Thẻ Có Sẵn */}
        <button
          type="button"
          onClick={() => handleTabChange("REDEEM_PACKAGE")}
          className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1 truncate ${
            activeTab === "REDEEM_PACKAGE"
              ? "bg-[#1B3B2B] text-[#FED488] shadow-xs"
              : "text-[#424843] hover:text-[#032517]"
          }`}
        >
          <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span className="truncate">Dùng Thẻ Có Sẵn ({activePackages.length})</span>
        </button>

        {/* Tab 3 – Mua Thẻ Liệu Trình */}
        <button
          type="button"
          onClick={() => handleTabChange("BUY_PACKAGE")}
          className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1 truncate ${
            activeTab === "BUY_PACKAGE"
              ? "bg-[#1B3B2B] text-[#FED488] shadow-xs"
              : "text-[#424843] hover:text-[#032517]"
          }`}
        >
          <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Mua Thẻ Liệu Trình</span>
        </button>
      </div>

      {/* Tab 1: New Services Matrix */}
      {activeTab === "NEW_SERVICE" && (
        <div className="space-y-3">
          {allServices.map((srv) => {
            const isSelected = selectedServiceId === srv.id && !selectedPackageId;

            return (
              <div
                key={srv.id}
                onClick={() => onSelectService(srv.id, null)}
                className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isSelected
                    ? "border-[#C5A059] bg-[#FAF7F2] shadow-md ring-1 ring-[#C5A059]"
                    : "border-[#E5E2DD] bg-white hover:border-[#C5A059]/60 hover:bg-[#FCF9F4]"
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h4 className="font-serif font-bold text-sm text-[#032517]">
                      {srv.name}
                    </h4>
                    {srv.requiresAiCabin && (
                      <span className="text-[10px] bg-purple-100 text-purple-800 font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                        <Sparkles className="w-3 h-3 text-purple-600" />
                        Cabin AI
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#424843] line-clamp-2 max-w-lg">
                    {srv.description}
                  </p>
                  <div className="flex items-center gap-3 text-[11px] text-[#775A19] font-medium pt-0.5">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>{srv.durationMinutes} phút</span>
                    </span>
                    {srv.packagePrice && (
                      <span>• Gói {srv.packageSessions} buổi: {formatVND(srv.packagePrice)}</span>
                    )}
                  </div>
                </div>

                <div className="text-right shrink-0 flex sm:flex-col items-center sm:items-end justify-between sm:justify-center border-t sm:border-t-0 pt-2 sm:pt-0 border-[#F0EDE9]">
                  <div className="text-sm font-bold text-[#032517]">
                    {formatVND(srv.singlePrice)}
                  </div>
                  <span
                    className={`mt-1 text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                      isSelected
                        ? "bg-[#1B3B2B] text-[#FED488]"
                        : "bg-[#FAF7F2] text-[#775A19] border border-[#E5E2DD]"
                    }`}
                  >
                    {isSelected ? "Đã Chọn ✓" : "Chọn liệu trình"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Tab 2: Redeem Active Package */}
      {activeTab === "REDEEM_PACKAGE" && (
        <div className="space-y-3">
          {onSearchPhonePackages && (
            <div className="p-3 rounded-2xl bg-white border border-[#E5E2DD] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-[#424843]">
                <Search className="w-4 h-4 text-[#775A19] shrink-0" />
                <span>Tra cứu thẻ liệu trình theo số điện thoại:</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Nhập SĐT (e.g. 0988776655)"
                  value={phoneQuery}
                  onChange={(e) => setPhoneQuery(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-[#E5E2DD] text-xs text-[#1C1C19] w-44"
                />
                <button
                  type="button"
                  onClick={() => onSearchPhonePackages(phoneQuery)}
                  className="px-3 py-1.5 rounded-xl bg-[#1B3B2B] text-[#FED488] text-xs font-semibold whitespace-nowrap"
                >
                  Kiểm tra
                </button>
              </div>
            </div>
          )}

          {activePackages.length === 0 ? (
            <div className="p-6 rounded-2xl bg-white border border-[#E5E2DD] text-center space-y-2">
              <CreditCard className="w-8 h-8 text-[#775A19] mx-auto" />
              <div className="text-xs text-[#424843] max-w-sm mx-auto">
                Chưa tìm thấy thẻ liệu trình còn buổi cho số điện thoại này. Quý khách có thể nhập SĐT ở trên hoặc chuyển sang tab &ldquo;Liệu Trình Mới&rdquo;.
              </div>
            </div>
          ) : (
            activePackages.map((pkg) => {
              const isSelected = selectedPackageId === pkg.id;

              return (
                <div
                  key={pkg.id}
                  onClick={() => onSelectService(pkg.serviceId, pkg.id)}
                  className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex items-center justify-between gap-3 ${
                    isSelected
                      ? "border-[#C5A059] bg-[#1B3B2B] text-white shadow-lg ring-1 ring-[#C5A059]"
                      : "border-[#E5E2DD] bg-[#FAF7F2] hover:border-[#C5A059] text-[#1C1C19]"
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider bg-[#FED488] text-[#775A19] px-2 py-0.5 rounded-full">
                        Thẻ {pkg.totalSessions} Buổi • {pkg.code}
                      </span>
                      {pkg.service?.requiresAiCabin && (
                        <span className="text-[10px] bg-purple-200 text-purple-900 font-bold px-1.5 py-0.2 rounded">
                          Cabin AI
                        </span>
                      )}
                    </div>
                    <h4 className="font-serif font-bold text-sm mt-1">
                      {pkg.service?.name}
                    </h4>
                    <div className="text-xs opacity-90 mt-1">
                      Đã dùng: <strong>{pkg.usedSessions}/{pkg.totalSessions} buổi</strong> • Còn lại: <strong className="text-[#FED488]">{pkg.remainingSessions} buổi</strong>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-xs font-bold px-3 py-1.5 rounded-xl bg-[#FED488] text-[#032517] shadow-sm">
                      {isSelected ? "Đang chọn trừ thẻ ✓" : "Dùng thẻ này (0đ)"}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Tab 3: Buy a New Package */}
      {activeTab === "BUY_PACKAGE" && (
        <div className="space-y-3">
          {/* Info callout */}
          <div className="p-3 rounded-xl bg-[#FED488]/20 border border-[#C5A059]/40 text-xs text-[#775A19] flex items-start gap-2">
            <ShoppingBag className="w-4 h-4 text-[#C5A059] shrink-0 mt-0.5" />
            <span>
              Chọn liệu trình để đăng ký thẻ nhiều buổi. Thanh toán sẽ được thực hiện tại quầy POS sau khi xác nhận đặt hẹn.
            </span>
          </div>

          {packageServices.length === 0 ? (
            <div className="p-6 rounded-2xl bg-white border border-[#E5E2DD] text-center space-y-2">
              <ShoppingBag className="w-8 h-8 text-[#775A19] mx-auto" />
              <div className="text-xs text-[#424843] max-w-sm mx-auto">
                Hiện chưa có liệu trình nào hỗ trợ gói nhiều buổi. Vui lòng liên hệ lễ tân để được tư vấn.
              </div>
            </div>
          ) : (
            packageServices.map((srv) => {
              const isSelected = selectedServiceId === srv.id && !selectedPackageId;
              const perSessionPrice = Math.round(srv.packagePrice / srv.packageSessions);
              const fullSingleTotal = (srv.singlePrice || 0) * srv.packageSessions;
              const savingsPercent =
                fullSingleTotal > srv.packagePrice
                  ? Math.round((1 - srv.packagePrice / fullSingleTotal) * 100)
                  : 0;

              return (
                <div
                  key={srv.id}
                  onClick={() => onSelectService(srv.id, null)}
                  className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isSelected
                      ? "border-[#C5A059] bg-[#FAF7F2] shadow-md ring-1 ring-[#C5A059]"
                      : "border-[#E5E2DD] bg-white hover:border-[#C5A059]/60 hover:bg-[#FCF9F4]"
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-serif font-bold text-sm text-[#032517]">
                        {srv.name}
                      </h4>
                      <span className="text-[10px] font-bold bg-[#1B3B2B] text-[#FED488] px-2 py-0.5 rounded-full">
                        Gói {srv.packageSessions} Buổi
                      </span>
                      {savingsPercent > 0 && (
                        <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                          Tiết kiệm {savingsPercent}%
                        </span>
                      )}
                      {srv.requiresAiCabin && (
                        <span className="text-[10px] bg-purple-100 text-purple-800 font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                          <Sparkles className="w-3 h-3 text-purple-600" />
                          Cabin AI
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#424843] line-clamp-2 max-w-lg">
                      {srv.description}
                    </p>
                    <div className="flex flex-wrap items-center gap-2.5 mt-1 text-[11px] text-[#775A19] font-medium">
                      <span className="inline-flex items-center gap-1 font-bold bg-[#FED488]/60 text-[#775A19] px-2 py-0.5 rounded-full">
                        <ShoppingBag className="w-3 h-3" />
                        Chỉ ~{formatVND(perSessionPrice)}/buổi
                      </span>
                      <span className="text-[#424843] flex items-center gap-1">
                        <Clock className="w-3 h-3 text-[#775A19]" />
                        {srv.durationMinutes} phút/buổi
                      </span>
                    </div>
                  </div>

                  <div className="text-right shrink-0 flex sm:flex-col items-center sm:items-end justify-between sm:justify-center border-t sm:border-t-0 pt-2 sm:pt-0 border-[#F0EDE9]">
                    <div className="text-sm font-bold text-[#032517]">
                      {formatVND(srv.packagePrice)}
                    </div>
                    <span
                      className={`mt-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-md ${
                        isSelected
                          ? "bg-[#1B3B2B] text-[#FED488]"
                          : "bg-[#FAF7F2] text-[#775A19] border border-[#E5E2DD]"
                      }`}
                    >
                      {isSelected ? "Đã Chọn Gói ✓" : "Chọn Mua Thẻ"}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
