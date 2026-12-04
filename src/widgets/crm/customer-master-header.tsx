"use client";

import React, { useState } from "react";
import {
  Crown,
  ShieldAlert,
  Award,
  Phone,
  Sparkles,
  TrendingUp,
  Check,
  Wallet,
} from "lucide-react";
import { formatVND } from "@/shared/lib/utils";
import {
  MembershipTier,
  TIER_META,
  TIER_THRESHOLDS,
  VALID_MEMBERSHIP_TIERS,
  getNextTierProgress,
  normalizeMembershipTier,
} from "@/features/crm/model/membership-tier";
import { updateCustomerTierAction } from "@/features/crm/actions/customer-actions";

interface CustomerHeaderProps {
  customer: {
    id: string;
    name: string;
    phone: string;
    email: string;
    membershipTier: string;
    loyaltyPoints: number;
    totalPaidSpend?: number;
    healthNotes?: string | null;
    createdAt: Date | string;
    customerPackages?: unknown[];
    customerAppointments?: unknown[];
  };
  canManageTier?: boolean;
  onTierUpdated?: (message?: string) => void;
}

export function CustomerMasterHeader({
  customer,
  canManageTier = false,
  onTierUpdated,
}: CustomerHeaderProps) {
  const currentTier = normalizeMembershipTier(customer.membershipTier);
  const tierMeta = TIER_META[currentTier];
  const isRoyal = currentTier === "ROYAL_VIP";
  const totalPaidSpend = customer.totalPaidSpend ?? 0;
  const progress = getNextTierProgress(
    currentTier,
    customer.loyaltyPoints,
    totalPaidSpend
  );

  const [selectedTier, setSelectedTier] = useState<MembershipTier>(currentTier);
  const [savingTier, setSavingTier] = useState(false);
  const [tierFeedback, setTierFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const handleSaveTier = async () => {
    if (selectedTier === currentTier) return;
    setSavingTier(true);
    setTierFeedback(null);
    const res = await updateCustomerTierAction(customer.id, selectedTier);
    setSavingTier(false);

    if (!res.success) {
      setTierFeedback({
        type: "error",
        text: res.error || "Không thể cập nhật hạng hội viên.",
      });
      return;
    }

    const msg = res.message || `Đã cập nhật hạng thành ${selectedTier}.`;
    setTierFeedback({
      type: "success",
      text: msg,
    });
    onTierUpdated?.(msg);
  };

  return (
    <div className="bg-white rounded-2xl border border-[#E5E2DD] shadow-xs p-6 space-y-4">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        {/* Profile Anchor */}
        <div className="flex items-center gap-4">
          <div className="relative">
            <div className="w-16 h-16 rounded-2xl bg-[#1B3B2B] text-[#FED488] font-serif font-bold text-2xl flex items-center justify-center border-2 border-[#C5A059] shadow-md">
              {customer.name.charAt(0)}
            </div>
            {isRoyal && (
              <span className="absolute -top-2 -right-2 bg-gradient-to-r from-amber-500 to-amber-700 text-white p-1 rounded-full shadow-sm">
                <Crown className="w-4 h-4" />
              </span>
            )}
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-serif font-bold text-2xl text-[#032517]">
                {customer.name}
              </h1>
              <span
                className={`text-xs font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1 ${tierMeta.badgeClass}`}
              >
                <Sparkles className="w-3 h-3" />
                {tierMeta.label} • Ưu đãi {tierMeta.discountPercent}%
              </span>
            </div>
            <div className="text-xs text-[#424843] flex flex-wrap items-center gap-3 mt-1">
              <span className="flex items-center gap-1">
                <Phone className="w-3.5 h-3.5 text-[#775A19]" />
                {customer.phone}
              </span>
              <span>•</span>
              <span>{customer.email}</span>
            </div>
          </div>
        </div>

        {/* Telemetry Stats Panel */}
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-4 sm:gap-5 bg-[#FAF7F2] px-5 py-3 rounded-xl border border-[#E5E2DD]">
          <div>
            <div className="text-[10px] uppercase font-semibold text-[#775A19]">
              Điểm Thưởng Ngự Y
            </div>
            <div className="text-base sm:text-lg font-bold text-[#032517] flex items-center gap-1">
              <Award className="w-4 h-4 text-[#C5A059]" />
              {customer.loyaltyPoints.toLocaleString()} pts
            </div>
          </div>

          <div className="hidden sm:block h-8 w-px bg-[#E5E2DD]" />

          <div>
            <div className="text-[10px] uppercase font-semibold text-[#775A19]">
              Tổng Chi Tiêu
            </div>
            <div className="text-base sm:text-lg font-bold text-[#032517] flex items-center gap-1">
              <Wallet className="w-4 h-4 text-[#775A19]" />
              {formatVND(totalPaidSpend)}
            </div>
          </div>

          <div className="hidden sm:block h-8 w-px bg-[#E5E2DD]" />

          <div>
            <div className="text-[10px] uppercase font-semibold text-[#775A19]">
              Thẻ Liệu Trình
            </div>
            <div className="text-base sm:text-lg font-bold text-[#032517]">
              {customer.customerPackages?.length || 0} Gói
            </div>
          </div>

          <div className="hidden sm:block h-8 w-px bg-[#E5E2DD]" />

          <div>
            <div className="text-[10px] uppercase font-semibold text-[#775A19]">
              Tổng Ca Trị Liệu
            </div>
            <div className="text-base sm:text-lg font-bold text-emerald-800">
              {customer.customerAppointments?.length || 0} Buổi
            </div>
          </div>
        </div>
      </div>

      {/* Membership Tier Progress & Manual Management */}
      <div className="p-4 rounded-xl bg-[#FCF9F4] border border-[#E5E2DD] flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs">
        <div className="flex-1 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-[#032517] flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-[#775A19]" />
              {progress.isMaxTier ? (
                <span>Đã đạt hạng cao nhất ROYAL_VIP (Chiết khấu tối đa 15%)</span>
              ) : progress.readyForUpgrade ? (
                <span className="text-emerald-800">
                  Đã đủ điều kiện thăng hạng {progress.nextTier} (tự động nâng ở giao dịch tiếp theo)
                </span>
              ) : (
                <span>
                  Lộ trình lên hạng{" "}
                  <strong className="text-[#775A19]">{progress.nextTier}</strong>{" "}
                  (Ưu đãi {TIER_META[progress.nextTier!].discountPercent}%)
                </span>
              )}
            </div>
            <span className="text-[11px] font-semibold text-[#775A19]">
              {progress.overallPercent}% hoàn thành
            </span>
          </div>

          <div className="w-full h-2 rounded-full bg-[#E5E2DD] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                isRoyal
                  ? "bg-gradient-to-r from-[#C5A059] to-[#FED488]"
                  : currentTier === "GOLD"
                  ? "bg-amber-500"
                  : "bg-[#1B3B2B]"
              }`}
              style={{ width: `${progress.overallPercent}%` }}
            />
          </div>

          {!progress.isMaxTier && progress.nextTier ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#424843]">
              <span>
                Điểm tích lũy:{" "}
                <strong className="text-[#032517]">
                  {progress.loyaltyPoints.toLocaleString()} /{" "}
                  {progress.targetPoints?.toLocaleString()} pts
                </strong>{" "}
                {progress.pointsRemaining > 0 &&
                  `(còn ${progress.pointsRemaining.toLocaleString()} pts)`}
              </span>
              <span>hoặc</span>
              <span>
                Chi tiêu tích lũy:{" "}
                <strong className="text-[#032517]">
                  {formatVND(progress.totalPaidSpend)} /{" "}
                  {formatVND(progress.targetSpendVnd ?? 0)}
                </strong>{" "}
                {progress.spendRemaining > 0 &&
                  `(còn ${formatVND(progress.spendRemaining)})`}
              </span>
            </div>
          ) : (
            <div className="text-[11px] text-[#424843]">
              Ngưỡng quy đổi: GOLD ({TIER_THRESHOLDS.GOLD.minPoints.toLocaleString()} pts hoặc{" "}
              {formatVND(TIER_THRESHOLDS.GOLD.minSpendVnd)}) • ROYAL_VIP (
              {TIER_THRESHOLDS.ROYAL_VIP.minPoints.toLocaleString()} pts hoặc{" "}
              {formatVND(TIER_THRESHOLDS.ROYAL_VIP.minSpendVnd)})
            </div>
          )}
        </div>

        {canManageTier && (
          <div className="lg:border-l lg:border-[#E5E2DD] lg:pl-4 flex flex-col gap-1.5 shrink-0">
            <label className="text-[10px] font-bold uppercase text-[#775A19]">
              Điều chỉnh hạng thủ công (Quản lý)
            </label>
            <div className="flex items-center gap-2">
              <select
                value={selectedTier}
                onChange={(e) =>
                  setSelectedTier(e.target.value as MembershipTier)
                }
                disabled={savingTier}
                aria-label="Chọn hạng hội viên"
                className="px-3 py-1.5 rounded-xl border border-[#E5E2DD] bg-white text-xs font-semibold text-[#032517] focus:outline-none focus:ring-1 focus:ring-[#C5A059]"
              >
                {VALID_MEMBERSHIP_TIERS.map((t) => (
                  <option key={t} value={t}>
                    {t} (Giảm {TIER_META[t].discountPercent}%)
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleSaveTier}
                disabled={savingTier || selectedTier === currentTier}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#1B3B2B] hover:bg-[#032517] text-[#FED488] text-xs font-bold transition disabled:opacity-45"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{savingTier ? "Đang lưu..." : "Lưu hạng"}</span>
              </button>
            </div>
            {tierFeedback && (
              <span
                className={`text-[11px] font-medium ${
                  tierFeedback.type === "success"
                    ? "text-emerald-700"
                    : "text-red-700"
                }`}
              >
                {tierFeedback.text}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Clinical & Health Alert Ribbon */}
      {customer.healthNotes && (
        <div className="bg-red-50/70 border border-red-200/80 rounded-xl p-3 flex items-start gap-2.5 text-xs text-red-950">
          <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold text-red-900 mr-1">
              Cảnh Báo Lâm Sàng & Chỉ Định Ngự Y:
            </span>
            <span>{customer.healthNotes}</span>
          </div>
        </div>
      )}
    </div>
  );
}
