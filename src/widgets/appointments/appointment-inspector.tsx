"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Crown,
  HeartPulse,
  Sparkles,
  PackageCheck,
  CheckCircle2,
  Play,
  FileText,
  User,
  PlusCircle,
  Unlink,
  ArrowLeftRight,
  Pencil,
  Save,
  Star,
  AlertCircle,
  Receipt,
  ArrowRight,
} from "lucide-react";
import { useRoleContext } from "@/shared/components/role-switcher-bar";
import {
  buildVNDateTime,
  formatDateVN,
  formatTimeVN,
  formatVND,
  getVNDateString,
  isPastVNDateTime,
} from "@/shared/lib/utils";
import {
  linkPackageToAppointmentAction,
  rescheduleOrReassignAppointmentAction,
  updateAppointmentHealthNotesAction,
  updateAppointmentStatusAction,
} from "@/features/appointments/actions/appointment-actions";
import { TIER_META, TierUpgradeResult } from "@/features/crm/model/membership-tier";
import { PackageRegistrationModal } from "./package-registration-modal";

interface InspectorProps {
  appointment: any | null;
  rooms?: any[];
  therapists?: any[];
  canReassign?: boolean;
  onRefresh: () => void;
}

function parseBiometrics(notes?: string | null) {
  if (!notes) {
    return { bp: "Chưa đo", pulse: "Chưa đo", pain: "Chưa đo" };
  }
  const bpMatch = notes.match(/\b(\d{2,3}\s*\/\s*\d{2,3})\b/);
  const pulseMatch = notes.match(/\b(\d{2,3})\s*bpm\b/i);
  const painMatch = notes.match(/(?:độ\s*)?(\d{1,2}\s*\/\s*10)/i);
  return {
    bp: bpMatch ? bpMatch[1].replace(/\s+/g, "") : "Chưa đo",
    pulse: pulseMatch ? `${pulseMatch[1]} bpm` : "Chưa đo",
    pain: painMatch ? `Độ ${painMatch[1].replace(/\s+/g, "")}` : "Chưa đo",
  };
}

export function AppointmentInspector({
  appointment,
  rooms = [],
  therapists = [],
  canReassign = true,
  onRefresh,
}: InspectorProps) {
  const { currentPersona } = useRoleContext();
  const canAccessPos = ["SUPER_ADMIN", "BRANCH_MANAGER", "RECEPTIONIST"].includes(
    currentPersona.role
  );

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tierUpgradeByAptId, setTierUpgradeByAptId] = useState<
    Record<string, TierUpgradeResult>
  >({});
  const [feedback, setFeedback] = useState(appointment?.postSessionFeedback || "");
  const [rating, setRating] = useState(appointment?.rating || 5);
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "BANK_TRANSFER" | "CARD">(
    "BANK_TRANSFER"
  );
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);

  // Health notes inline editor
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState(appointment?.healthNotes || "");

  // Reassign / Reschedule panel
  const [isReassignOpen, setIsReassignOpen] = useState(false);
  const [editDate, setEditDate] = useState(() =>
    appointment ? getVNDateString(appointment.startTime) : ""
  );
  const [editTime, setEditTime] = useState(() =>
    appointment ? formatTimeVN(appointment.startTime) : ""
  );
  const [editRoomId, setEditRoomId] = useState(appointment?.roomBedId || "");
  const [editTherapistId, setEditTherapistId] = useState(appointment?.therapistId || "");

  // Branch-filtered candidate rooms & therapists for reassignment
  const branchRooms = useMemo(() => {
    if (!appointment) return [];
    const sameBranch = rooms.filter(
      (r) => r.branchId === appointment.branchId && r.status !== "MAINTENANCE"
    );
    return appointment.service?.requiresAiCabin
      ? sameBranch.filter((r) => r.type === "AI_CABIN")
      : sameBranch;
  }, [rooms, appointment]);

  const branchTherapists = useMemo(() => {
    if (!appointment) return [];
    return therapists.filter(
      (t) => t.branchId === appointment.branchId || !t.branchId
    );
  }, [therapists, appointment]);

  if (!appointment) {
    return (
      <div className="bg-white rounded-2xl border border-[#E5E2DD] p-8 text-center text-[#424843] flex flex-col items-center justify-center min-h-[450px]">
        <div className="w-12 h-12 rounded-2xl bg-[#FAF7F2] border border-[#E5E2DD] flex items-center justify-center text-[#775A19] mb-3">
          <FileText className="w-6 h-6" />
        </div>
        <h4 className="font-serif font-bold text-base text-[#032517]">
          Chưa Chọn Ca Trị Liệu
        </h4>
        <p className="text-xs text-[#775A19] mt-1 max-w-[240px]">
          Nhấp vào bất kỳ ca hẹn nào trên biểu đồ Timeline Matrix để xem hồ sơ y sinh và điều phối
        </p>
      </div>
    );
  }

  const handleStatusChange = async (newStatus: string) => {
    setLoading(true);
    setErrorMsg(null);
    const res = await updateAppointmentStatusAction(appointment.id, newStatus, {
      postSessionFeedback: feedback.trim() || undefined,
      rating,
      paymentMethod:
        linkedPackage && !isPendingPackage ? "PACKAGE_REDEMPTION" : paymentMethod,
    });
    setLoading(false);
    if (!res.success) {
      setErrorMsg(res.error || "Không thể cập nhật trạng thái ca trị liệu.");
      return;
    }
    if (
      res.data &&
      typeof res.data === "object" &&
      "tierUpgrade" in res.data &&
      res.data.tierUpgrade?.upgraded
    ) {
      const upgradedInfo = res.data.tierUpgrade;
      setTierUpgradeByAptId((prev) => ({
        ...prev,
        [appointment.id]: upgradedInfo,
      }));
    }
    onRefresh();
  };

  const handleLinkPackage = async (packageId: string | null) => {
    setLoading(true);
    setErrorMsg(null);
    const res = await linkPackageToAppointmentAction(appointment.id, packageId);
    setLoading(false);
    if (!res.success) {
      setErrorMsg(res.error || "Không thể liên kết thẻ liệu trình.");
      return;
    }
    onRefresh();
  };

  const handleSaveNotes = async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await updateAppointmentHealthNotesAction(appointment.id, notesDraft);
    setLoading(false);
    if (!res.success) {
      setErrorMsg(res.error || "Không thể lưu ghi chú y sinh.");
      return;
    }
    setIsEditingNotes(false);
    onRefresh();
  };

  const todayVN = getVNDateString();
  const originalDate = appointment ? getVNDateString(appointment.startTime) : "";
  const originalTime = appointment ? formatTimeVN(appointment.startTime) : "";
  const isTimeEdited = Boolean(
    appointment && (editDate !== originalDate || editTime !== originalTime)
  );
  const isEditedTimePast = Boolean(
    isTimeEdited &&
      editDate &&
      editTime &&
      isPastVNDateTime(buildVNDateTime(editDate, editTime))
  );

  const handleSaveReassign = async () => {
    const nextStart = buildVNDateTime(editDate, editTime);
    if (isTimeEdited && isPastVNDateTime(nextStart)) {
      setErrorMsg(
        "Không thể dời lịch hẹn sang khung giờ đã qua. Vui lòng chọn thời gian từ hiện tại trở đi."
      );
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    const res = await rescheduleOrReassignAppointmentAction({
      appointmentId: appointment.id,
      startTime: isTimeEdited ? nextStart.toISOString() : undefined,
      roomBedId: editRoomId || undefined,
      therapistId: editTherapistId || undefined,
    });
    setLoading(false);
    if (!res.success) {
      setErrorMsg(res.error || "Không thể điều phối lại lịch hẹn.");
      return;
    }
    setIsReassignOpen(false);
    onRefresh();
  };

  const isCompleted = appointment.status === "COMPLETED";
  const isCancelled = appointment.status === "CANCELLED";
  const isInProgress = appointment.status === "IN_PROGRESS";
  const isConfirmed = appointment.status === "CONFIRMED" || appointment.status === "PENDING";
  const isCheckedIn = appointment.status === "CHECKED_IN";
  const isMutable = !isCompleted && !isCancelled;

  const customerPackages = (appointment.customer?.customerPackages || []).filter(
    (p: any) => p.status === "ACTIVE" && p.remainingSessions > 0
  );
  const linkedPackage = appointment.customerPackage;
  const isPendingPackage = linkedPackage?.status === "PENDING_PAYMENT";
  const vitals = parseBiometrics(appointment.healthNotes);
  const isCrossBranchRoom =
    appointment.roomBed?.branchId &&
    appointment.branchId &&
    appointment.roomBed.branchId !== appointment.branchId;

  return (
    <div className="bg-white rounded-2xl border border-[#E5E2DD] shadow-sm p-5 space-y-4 relative overflow-hidden text-[#1C1C19]">
      {/* Customer VIP Profile Card */}
      <div className="bg-[#FAF7F2] p-3.5 rounded-xl border border-[#E5E2DD] space-y-2.5">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E5E2DD]/70">
          <span className="text-[10px] text-[#424843] font-mono font-semibold truncate">
            {appointment.bookingCode}
          </span>
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase shrink-0 ${
              isInProgress
                ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                : isCheckedIn
                ? "bg-sky-100 text-sky-800 border border-sky-300"
                : isCompleted
                ? "bg-stone-200 text-stone-700"
                : isCancelled
                ? "bg-red-100 text-red-700"
                : "bg-amber-100 text-amber-800 border border-amber-300"
            }`}
          >
            {appointment.status}
          </span>
        </div>

        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-full bg-[#1B3B2B] text-[#FED488] flex items-center justify-center text-base font-bold font-serif shrink-0 border border-[#C5A059]/40">
            {appointment.customer?.name?.charAt(0) || "K"}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-[#032517] flex items-center gap-1.5">
              <span className="truncate">{appointment.customer?.name}</span>
              <Crown className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            </div>
            <div className="text-xs text-[#775A19] font-medium truncate">
              {appointment.customer?.phone} • {appointment.customer?.membershipTier || "SILVER"}
            </div>
            {appointment.branch?.name && (
              <div className="text-[10px] text-stone-500 truncate mt-0.5">
                {appointment.branch.name}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Error Alert */}
      {errorMsg && (
        <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[11px] font-medium flex items-start gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {tierUpgradeByAptId[appointment.id]?.upgraded && (
        <div className="p-3 rounded-xl bg-gradient-to-r from-[#1B3B2B] to-[#032517] text-[#FED488] border border-[#C5A059] text-[11px] flex items-center gap-2">
          <Crown className="w-4 h-4 shrink-0" />
          <div>
            <strong>Khách vừa thăng hạng!</strong>{" "}
            {tierUpgradeByAptId[appointment.id].previousTier} →{" "}
            <strong>{tierUpgradeByAptId[appointment.id].newTier}</strong> (Ưu đãi{" "}
            {TIER_META[tierUpgradeByAptId[appointment.id].newTier].discountPercent}%)
          </div>
        </div>
      )}

      {/* Service & Time Overview */}
      <div className="p-3 bg-[#FCF9F4] rounded-xl border border-[#E5E2DD] text-xs space-y-1.5">
        <div className="font-semibold text-[#032517] flex items-center justify-between gap-2">
          <span className="truncate">{appointment.service?.name}</span>
          <span className="text-[#775A19] font-bold shrink-0">
            {formatVND(
              isPendingPackage
                ? linkedPackage?.service?.packagePrice ||
                    appointment.service?.packagePrice ||
                    appointment.service?.singlePrice ||
                    0
                : appointment.service?.singlePrice || 0
            )}
          </span>
        </div>
        <div className="flex items-center justify-between text-[#424843] text-[11px] gap-2">
          <span>
            {formatDateVN(appointment.startTime)} • {formatTimeVN(appointment.startTime)} -{" "}
            {formatTimeVN(appointment.endTime)}
          </span>
          <span className="truncate font-medium">
            {appointment.roomBed?.name}
            {isCrossBranchRoom ? " (Khác cơ sở!)" : ""}
          </span>
        </div>

        {/* Reschedule / Reassign Trigger */}
        {isMutable && canReassign && (
          <div className="pt-1.5 border-t border-[#E5E2DD]/70 flex justify-end">
            <button
              type="button"
              onClick={() => setIsReassignOpen((v) => !v)}
              className="text-[11px] font-semibold text-[#1B3B2B] hover:text-[#775A19] inline-flex items-center gap-1"
            >
              <ArrowLeftRight className="w-3 h-3" />
              <span>{isReassignOpen ? "Đóng bảng điều phối" : "Đổi Phòng / KTV / Giờ"}</span>
            </button>
          </div>
        )}

        {/* Inline Reassign / Reschedule Panel */}
        {isMutable && isReassignOpen && (
          <div className="pt-2 space-y-2 border-t border-[#E5E2DD]">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-semibold text-[#775A19] block mb-0.5">
                  Ngày mới
                </label>
                <input
                  type="date"
                  min={todayVN}
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg border border-[#E5E2DD] bg-white text-[11px]"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold text-[#775A19] block mb-0.5">
                  Giờ bắt đầu
                </label>
                <input
                  type="time"
                  value={editTime}
                  onChange={(e) => setEditTime(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg border border-[#E5E2DD] bg-white text-[11px]"
                />
              </div>
            </div>
            {isEditedTimePast && (
              <p className="text-[10px] text-red-600 font-medium">
                Khung giờ mới đã qua, vui lòng chọn thời gian từ hiện tại trở đi.
              </p>
            )}

            <div>
              <label className="text-[10px] font-semibold text-[#775A19] block mb-0.5">
                Phòng / Cabin ({branchRooms.length})
              </label>
              <select
                value={editRoomId}
                onChange={(e) => setEditRoomId(e.target.value)}
                className="w-full px-2 py-1.5 rounded-lg border border-[#E5E2DD] bg-white text-[11px]"
              >
                {branchRooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-semibold text-[#775A19] block mb-0.5">
                KTV Ngự Y ({branchTherapists.length})
              </label>
              <select
                value={editTherapistId}
                onChange={(e) => setEditTherapistId(e.target.value)}
                className="w-full px-2 py-1.5 rounded-lg border border-[#E5E2DD] bg-white text-[11px]"
              >
                {branchTherapists.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleSaveReassign}
              disabled={loading || isEditedTimePast}
              className="w-full py-1.5 rounded-lg bg-[#1B3B2B] text-[#FED488] font-bold text-[11px] hover:bg-[#032517] disabled:opacity-50"
            >
              {loading ? "Đang kiểm tra xung đột..." : "Lưu Điều Phối Mới"}
            </button>
          </div>
        )}
      </div>

      {/* Medical & Pulse Notes Box */}
      <div className="border border-[#E5E2DD] rounded-xl p-3 bg-white space-y-2">
        <div className="flex items-center justify-between text-xs font-bold text-[#775A19]">
          <span className="flex items-center gap-1.5">
            <HeartPulse className="w-4 h-4 text-red-500" />
            <span>Hồ Sơ Y Sinh & Chẩn Đoán Kinh Lạc</span>
          </span>
          {!isCompleted && !isCancelled && (
            <button
              type="button"
              onClick={() => setIsEditingNotes((v) => !v)}
              className="text-[10px] text-[#1B3B2B] hover:underline flex items-center gap-1 font-semibold"
            >
              <Pencil className="w-3 h-3" />
              <span>{isEditingNotes ? "Hủy" : "Ghi chỉ số"}</span>
            </button>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2 text-center text-[10px] bg-[#FAF7F2] p-2 rounded-lg">
          <div>
            <div className="text-[#424843]">Huyết áp</div>
            <div className="font-bold text-[#032517] text-xs">{vitals.bp}</div>
          </div>
          <div>
            <div className="text-[#424843]">Mạch tim</div>
            <div className="font-bold text-[#032517] text-xs">{vitals.pulse}</div>
          </div>
          <div>
            <div className="text-[#424843]">Đau vai gáy</div>
            <div className="font-bold text-red-600 text-xs">{vitals.pain}</div>
          </div>
        </div>
        {isEditingNotes ? (
          <div className="space-y-2">
            <textarea
              rows={2}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder="VD: Huyết áp 125/82, mạch 74 bpm, đau vai gáy độ 3/10..."
              className="w-full p-2 rounded-lg border border-[#E5E2DD] text-[11px] bg-[#FCF9F4]"
            />
            <button
              type="button"
              onClick={handleSaveNotes}
              disabled={loading}
              className="px-3 py-1 rounded-lg bg-[#1B3B2B] text-[#FED488] text-[11px] font-bold inline-flex items-center gap-1"
            >
              <Save className="w-3 h-3" />
              <span>Lưu hồ sơ y sinh</span>
            </button>
          </div>
        ) : (
          <p className="text-[11px] text-[#424843] italic bg-[#FCF9F4] p-2 rounded border border-[#F0EDE9]">
            &ldquo;{appointment.healthNotes || "Chưa có ghi nhận y sinh đặc biệt."}&rdquo;
          </p>
        )}
      </div>

      {/* Interactive Package Management & Deduction */}
      <div className="border border-[#E5E2DD] rounded-xl p-3 bg-white space-y-2.5 text-xs">
        <div className="flex items-center justify-between text-[#775A19] font-bold">
          <span className="flex items-center gap-1.5">
            <PackageCheck className="w-4 h-4 text-emerald-700" />
            <span>Thẻ Liệu Trình & Khấu Trừ Buổi</span>
          </span>
        </div>

        {linkedPackage ? (
          <div
            className={`p-3 rounded-xl border space-y-2 ${
              isPendingPackage
                ? "bg-amber-50 border-amber-300 text-amber-950"
                : "bg-purple-50 border-purple-200 text-purple-950"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`font-bold text-[11px] flex items-center gap-1 min-w-0 ${
                  isPendingPackage ? "text-amber-900" : "text-purple-900"
                }`}
              >
                <Sparkles
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isPendingPackage ? "text-amber-700" : "text-purple-700"
                  }`}
                />
                <span className="truncate">
                  {linkedPackage.code} • {linkedPackage.service?.name || "Thẻ Hoàng Gia"}
                </span>
              </span>
              {isMutable && (
                <button
                  type="button"
                  onClick={() => handleLinkPackage(null)}
                  disabled={loading}
                  className="text-[10px] text-red-700 hover:text-red-900 flex items-center gap-0.5 underline shrink-0"
                >
                  <Unlink className="w-3 h-3" />
                  <span>{isPendingPackage ? "Hủy mua gói" : "Hủy dùng thẻ"}</span>
                </button>
              )}
            </div>

            <div className="space-y-1">
              <div
                className={`flex justify-between text-[11px] ${
                  isPendingPackage ? "text-amber-900" : "text-purple-900"
                }`}
              >
                <span>
                  {isPendingPackage ? "Số buổi gói:" : "Đã dùng:"}{" "}
                  <strong>
                    {linkedPackage.usedSessions}/{linkedPackage.totalSessions} buổi
                  </strong>
                </span>
                <span className="font-bold text-emerald-800">
                  Còn lại: {linkedPackage.remainingSessions} buổi
                </span>
              </div>
              <div
                className={`w-full h-1.5 rounded-full overflow-hidden ${
                  isPendingPackage ? "bg-amber-200" : "bg-purple-200"
                }`}
              >
                <div
                  className="bg-[#1B3B2B] h-full rounded-full"
                  style={{
                    width: `${Math.round(
                      (linkedPackage.usedSessions / Math.max(1, linkedPackage.totalSessions)) * 100
                    )}%`,
                  }}
                />
              </div>
            </div>

            {isPendingPackage ? (
              <div className="text-[10px] text-amber-950 bg-white/80 p-1.5 rounded-lg border border-amber-300 font-semibold">
                ⏳ Thẻ Chờ Thanh Toán Tại POS •{" "}
                {formatVND(
                  linkedPackage.service?.packagePrice || appointment.service?.packagePrice || 0
                )}
              </div>
            ) : (
              <div className="text-[10px] text-purple-800 bg-white/70 p-1.5 rounded-lg border border-purple-200/60 font-medium">
                ✓ Ca này tự động trừ 1 buổi khi bấm Hoàn tất (Hóa đơn thu: 0 ₫).
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 text-amber-950 text-[11px]">
              Ca trị liệu này hiện đang tính phí trải nghiệm đơn lẻ (
              {formatVND(appointment.service?.singlePrice || 0)}).
            </div>

            {customerPackages.length > 0 && isMutable && (
              <div className="space-y-1.5">
                <span className="text-[10px] font-bold text-stone-500 uppercase">
                  Thẻ Có Sẵn Của Thượng Khách:
                </span>
                {customerPackages.map((pkg: any) => {
                  const isMatch = pkg.serviceId === appointment.serviceId;
                  return (
                    <div
                      key={pkg.id}
                      className="p-2 rounded-xl bg-[#FAF7F2] border border-[#E5E2DD] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[11px] text-[#032517] truncate">
                          {pkg.service?.name}
                        </div>
                        <div className="text-[10px] text-stone-500">
                          Còn {pkg.remainingSessions}/{pkg.totalSessions} buổi
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleLinkPackage(pkg.id)}
                        disabled={loading || !isMatch}
                        className={`px-2.5 py-1 rounded-lg font-bold text-[10px] shrink-0 ${
                          isMatch
                            ? "bg-[#1B3B2B] text-[#FED488] hover:bg-[#032517] shadow-xs"
                            : "bg-stone-200 text-stone-500 cursor-not-allowed"
                        }`}
                      >
                        {isMatch ? "Dùng Thẻ (0đ)" : "Khác dịch vụ"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {isMutable && appointment.service?.packagePrice && (
              <button
                type="button"
                onClick={() => setIsRegisterModalOpen(true)}
                className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-[#1B3B2B] to-[#2D5A43] hover:from-[#032517] hover:to-[#1B3B2B] text-[#FED488] font-bold text-xs shadow-xs transition flex items-center justify-center gap-1.5"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>
                  Đăng Ký Mua Gói {appointment.service?.packageSessions || 16} Buổi & Gán Ca Này
                </span>
              </button>
            )}
          </div>
        )}

        <div className="text-[10px] text-[#424843] flex items-center justify-between pt-1 border-t border-[#F0EDE9]">
          <span>
            KTV Ngự Y: <strong>{appointment.therapist?.name}</strong>
          </span>
          <span className="text-emerald-700 font-semibold">
            Hoa hồng: {((appointment.therapist?.commissionRate || 0.1) * 100).toFixed(0)}%
          </span>
        </div>
      </div>

      {/* Completion Feedback & Payment selector when IN_PROGRESS */}
      {isInProgress && (
        <div className="border border-emerald-200 bg-emerald-50/50 rounded-xl p-3 space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-[#032517] text-[11px]">Đánh giá & Hoàn tất ca</span>
            <div className="flex items-center gap-0.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  className="p-0.5"
                >
                  <Star
                    className={`w-3.5 h-3.5 ${
                      star <= rating ? "fill-amber-400 text-amber-500" : "text-stone-300"
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          <textarea
            rows={2}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Phản hồi sau trị liệu của Thượng khách..."
            className="w-full p-2 rounded-lg border border-[#E5E2DD] bg-white text-[11px]"
          />

          {(!linkedPackage || isPendingPackage) && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#424843]">
                {isPendingPackage ? "Thanh toán gói + Buổi 1:" : "Thanh toán đơn:"}
              </span>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as any)}
                className="px-2.5 py-1 rounded-lg border border-[#E5E2DD] bg-white text-[11px] font-semibold"
              >
                <option value="BANK_TRANSFER">Chuyển khoản VietQR</option>
                <option value="CASH">Tiền mặt</option>
                <option value="CARD">Quẹt thẻ POS</option>
              </select>
            </div>
          )}
        </div>
      )}

      {/* Action Control Buttons */}
      <div className="pt-1 space-y-2">
        {isConfirmed && (
          <button
            type="button"
            onClick={() => handleStatusChange("CHECKED_IN")}
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs transition shadow-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <User className="w-4 h-4" />
            <span>Tiếp Đón & Check-in Khách Hàng</span>
          </button>
        )}

        {(isCheckedIn || isConfirmed) && (
          <button
            type="button"
            onClick={() => handleStatusChange("IN_PROGRESS")}
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-[#1B3B2B] hover:bg-[#032517] text-[#FED488] font-semibold text-xs transition shadow-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Play className="w-4 h-4" />
            <span>Bắt Đầu Ca Trị Liệu (Chiếm Cabin/Giường)</span>
          </button>
        )}

        {isInProgress && canAccessPos ? (
          <>
            <Link
              href={`/admin/pos?appointmentId=${appointment.id}`}
              className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs transition shadow-xs flex items-center justify-center gap-1.5"
            >
              <Receipt className="w-4 h-4" />
              <span>Thanh Toán & Hoàn Tất Tại Thu Ngân POS</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => handleStatusChange("COMPLETED")}
              disabled={loading}
              className="w-full py-2 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-900 font-semibold text-[11px] transition flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {isPendingPackage
                  ? "Hoàn tất nhanh tại chỗ (Kích hoạt gói + Kho + Hoa Hồng)"
                  : "Hoàn tất nhanh tại chỗ (Trừ Thẻ + Kho + Hoa Hồng)"}
              </span>
            </button>
          </>
        ) : (
          isInProgress && (
            <button
              type="button"
              onClick={() => handleStatusChange("COMPLETED")}
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs transition shadow-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Hoàn Tất Ca (Trừ Thẻ + Trừ Kho BOM + Tính Hoa Hồng)</span>
            </button>
          )
        )}

        {(isConfirmed || isCheckedIn) && canAccessPos && (
          <Link
            href={`/admin/pos?appointmentId=${appointment.id}`}
            className="w-full py-2 rounded-xl border border-[#C5A059]/60 bg-[#FAF7F2] hover:bg-[#FED488]/30 text-[#1B3B2B] font-semibold text-xs transition flex items-center justify-center gap-1.5"
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Chuyển Tới Thu Ngân POS</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        )}

        {isMutable && (
          <button
            type="button"
            onClick={() => handleStatusChange("CANCELLED")}
            disabled={loading}
            className="w-full py-1.5 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 text-[11px] font-medium transition"
          >
            Hủy Ca Hẹn Này
          </button>
        )}

        {isCompleted && (
          <div className="space-y-2">
            <div className="p-3 bg-stone-100 text-stone-700 rounded-xl text-center text-xs font-semibold flex items-center justify-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Ca trị liệu này đã được hoàn tất thành công</span>
            </div>
            {canAccessPos && appointment.invoice?.id && (
              <Link
                href={`/admin/pos?tab=history&invoiceId=${appointment.invoice.id}`}
                className="w-full py-2 rounded-xl border border-[#E5E2DD] bg-white hover:bg-[#FAF7F2] text-[#032517] font-semibold text-xs transition flex items-center justify-center gap-1.5"
              >
                <Receipt className="w-3.5 h-3.5 text-[#775A19]" />
                <span>Xem Hóa Đơn Tại Thu Ngân POS</span>
              </Link>
            )}
          </div>
        )}

        {isCancelled && (
          <div className="p-3 bg-red-50 text-red-700 rounded-xl text-center text-xs font-semibold">
            Ca trị liệu này đã bị hủy
          </div>
        )}
      </div>

      {/* Package Registration Modal */}
      <PackageRegistrationModal
        isOpen={isRegisterModalOpen}
        onClose={() => setIsRegisterModalOpen(false)}
        appointment={appointment}
        onSuccess={(tierUpgrade) => {
          if (tierUpgrade?.upgraded) {
            setTierUpgradeByAptId((prev) => ({
              ...prev,
              [appointment.id]: tierUpgrade,
            }));
          }
          onRefresh();
        }}
      />
    </div>
  );
}
