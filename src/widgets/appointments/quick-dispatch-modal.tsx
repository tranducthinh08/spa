"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { X, Sparkles, Calendar, Clock, User, Phone, HeartPulse, Search, Receipt } from "lucide-react";
import {
  createBookingAction,
  getBusySlotsForDateAction,
  lookupCustomerPackagesAction,
} from "@/features/booking/actions/booking-actions";
import {
  buildVNDateTime,
  formatTimeVN,
  formatVND,
  getVNDateString,
  isPastVNDate,
  isPastVNDateTime,
  pickFirstFutureSlot,
  shiftVNDateString,
} from "@/shared/lib/utils";
import { useVNClockMs } from "@/shared/lib/use-vn-clock";
import { ModalPortal } from "@/shared/components/modal-portal";

interface QuickDispatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  branches: Array<any>;
  categories: Array<any>;
  rooms: Array<any>;
  therapists: Array<any>;
  defaultBranchCodeOrId?: string;
  defaultDate?: string;
  defaultRoomId?: string;
  defaultTime?: string;
  canAccessPos?: boolean;
}

const TIME_OPTIONS = [
  "09:00", "09:30", "10:00", "10:30", "11:00", "11:30",
  "12:00", "12:30", "13:00", "13:30", "14:00", "14:30",
  "15:00", "15:30", "16:00", "16:30", "17:00", "17:30",
  "18:00", "18:30", "19:00", "19:30", "20:00", "20:30",
  "21:00", "21:30",
];

export function QuickDispatchModal({
  isOpen,
  onClose,
  onSuccess,
  branches,
  categories,
  rooms,
  therapists,
  defaultBranchCodeOrId,
  defaultDate,
  defaultRoomId,
  defaultTime,
  canAccessPos = true,
}: QuickDispatchModalProps) {
  const router = useRouter();
  const allServices = useMemo(() => categories.flatMap((c) => c.services || []), [categories]);

  const resolveDefaultBranchId = () => {
    if (defaultBranchCodeOrId && defaultBranchCodeOrId !== "ALL") {
      const found = branches.find(
        (b) => b.id === defaultBranchCodeOrId || b.code === defaultBranchCodeOrId
      );
      if (found) return found.id;
    }
    return branches[0]?.id || "";
  };

  const clockNowMs = useVNClockMs();
  const initialSchedule = useMemo(() => {
    const today = getVNDateString();
    const baseDate =
      defaultDate && !isPastVNDate(defaultDate) ? defaultDate : today;
    if (
      defaultTime &&
      TIME_OPTIONS.includes(defaultTime) &&
      !isPastVNDateTime(buildVNDateTime(baseDate, defaultTime))
    ) {
      return { date: baseDate, time: defaultTime };
    }
    const futureToday = pickFirstFutureSlot(baseDate, TIME_OPTIONS);
    if (futureToday) {
      return { date: baseDate, time: futureToday };
    }
    const nextDate = shiftVNDateString(baseDate, 1);
    return { date: nextDate, time: TIME_OPTIONS[0] };
  }, [defaultDate, defaultTime]);

  const [branchId, setBranchId] = useState(resolveDefaultBranchId);
  const [serviceId, setServiceId] = useState(allServices[0]?.id || "");
  const [date, setDate] = useState(initialSchedule.date);
  const [time, setTime] = useState(initialSchedule.time);
  const [therapistId, setTherapistId] = useState("");
  const [roomId, setRoomId] = useState(defaultRoomId || "");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [healthNotes, setHealthNotes] = useState("");
  const [customerPackages, setCustomerPackages] = useState<any[]>([]);
  const [selectedPackageId, setSelectedPackageId] = useState<string>("");
  const [busySlots, setBusySlots] = useState<{ therapistBusy: any[]; roomBusy: any[] }>({
    therapistBusy: [],
    roomBusy: [],
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedService = allServices.find((s) => s.id === serviceId);

  const branchTherapists = useMemo(
    () => therapists.filter((t) => t.branchId === branchId || !t.branchId),
    [therapists, branchId]
  );

  const branchRooms = useMemo(() => {
    const active = rooms.filter((r) => r.branchId === branchId && r.status !== "MAINTENANCE");
    return selectedService?.requiresAiCabin
      ? active.filter((r) => r.type === "AI_CABIN")
      : active;
  }, [rooms, branchId, selectedService?.requiresAiCabin]);

  const effectiveTherapistId = branchTherapists.some((t) => t.id === therapistId)
    ? therapistId
    : branchTherapists[0]?.id || "";

  const effectiveRoomId = branchRooms.some((r) => r.id === roomId)
    ? roomId
    : branchRooms[0]?.id || "";

  useEffect(() => {
    if (!isOpen || !date || (!effectiveTherapistId && !effectiveRoomId)) return;
    let cancelled = false;
    getBusySlotsForDateAction({
      date,
      therapistId: effectiveTherapistId || undefined,
      roomBedId: effectiveRoomId || undefined,
    }).then((res) => {
      if (!cancelled && res.success && res.data) {
        setBusySlots(res.data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, date, effectiveTherapistId, effectiveRoomId]);

  if (!isOpen) return null;

  const handleLookupCustomer = async () => {
    if (!customerPhone.trim()) return;
    const res = await lookupCustomerPackagesAction(customerPhone);
    if (res.success && res.data) {
      if (res.data.customer) {
        setCustomerName(res.data.customer.name);
        if (res.data.customer.healthNotes && !healthNotes) {
          setHealthNotes(res.data.customer.healthNotes);
        }
      }
      setCustomerPackages(res.data.packages);
      const matchingPkg = res.data.packages.find((p: any) => p.serviceId === serviceId);
      setSelectedPackageId(matchingPkg?.id || "");
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const redirectToPosAfter = submitter?.dataset?.action === "pos";

    if (!branchId || !serviceId || !effectiveTherapistId || !effectiveRoomId) {
      setError("Vui lòng chọn đầy đủ Chi nhánh, Dịch vụ, KTV Ngự Y và Phòng/Cabin.");
      return;
    }

    const start = buildVNDateTime(date, time);
    if (!time || isPastVNDateTime(start)) {
      setError("Không thể xếp lịch cho khung giờ đã qua. Vui lòng chọn khung giờ từ hiện tại trở đi.");
      return;
    }

    setSubmitting(true);
    setError(null);

    const duration = selectedService?.durationMinutes || 90;
    const end = new Date(start.getTime() + duration * 60 * 1000);

    const res = await createBookingAction({
      branchId,
      serviceId,
      therapistId: effectiveTherapistId,
      roomBedId: effectiveRoomId,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      customerName,
      customerPhone,
      customerPackageId: selectedPackageId || undefined,
      healthNotes,
    });

    setSubmitting(false);

    if (!res.success || !res.data) {
      setError(res.error || "Không thể xếp lịch do xung đột.");
      return;
    }

    setCustomerName("");
    setCustomerPhone("");
    setHealthNotes("");
    setSelectedPackageId("");
    setCustomerPackages([]);

    if (redirectToPosAfter && canAccessPos) {
      onClose();
      router.push(`/admin/pos?appointmentId=${res.data.id}`);
      return;
    }

    onSuccess();
    onClose();
  };

  const todayVN = clockNowMs !== null ? getVNDateString(new Date(clockNowMs)) : undefined;
  const hasFutureSlotOnDate =
    clockNowMs === null ||
    TIME_OPTIONS.some((t) => !isPastVNDateTime(buildVNDateTime(date, t), clockNowMs));
  const isSelectedTimePast =
    !time ||
    (clockNowMs !== null && isPastVNDateTime(buildVNDateTime(date, time), clockNowMs));
  const durationMins = selectedService?.durationMinutes || 90;
  const matchingPackages = customerPackages.filter((p) => p.serviceId === serviceId);

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-[#FAF7F2] rounded-3xl max-w-xl w-full border border-[#C5A059]/40 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-6 py-4 bg-[#1B3B2B] text-white flex items-center justify-between border-b border-[#C5A059]/30">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#FED488]" />
            <h3 className="font-serif font-bold text-base text-[#FAF7F2]">
              Điều Phối & Xếp Lịch Nhanh Tại Quầy
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-3.5 text-xs text-[#1C1C19]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#775A19] mb-1">Chi nhánh *</label>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5E2DD] bg-white text-xs font-medium"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-[#775A19] mb-1">Liệu trình trị liệu *</label>
              <select
                value={serviceId}
                onChange={(e) => {
                  setServiceId(e.target.value);
                  setSelectedPackageId("");
                }}
                className="w-full px-3 py-2 rounded-xl border border-[#E5E2DD] bg-white text-xs font-medium"
              >
                {allServices.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.durationMinutes}p - {formatVND(s.singlePrice)})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-[#775A19] mb-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                <span>Ngày hẹn *</span>
              </label>
              <input
                type="date"
                required
                min={todayVN}
                value={date}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  setDate(nextDate);
                  const currentNow = clockNowMs ?? Date.now();
                  if (
                    nextDate &&
                    (!time || isPastVNDateTime(buildVNDateTime(nextDate, time), currentNow))
                  ) {
                    setTime(pickFirstFutureSlot(nextDate, TIME_OPTIONS, currentNow));
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border border-[#E5E2DD] bg-white text-xs"
              />
            </div>

            <div>
              <label className="font-semibold text-[#775A19] mb-1 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                <span>Giờ bắt đầu ({durationMins}p) *</span>
              </label>
              <select
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5E2DD] bg-white text-xs font-semibold"
              >
                {!hasFutureSlotOnDate && (
                  <option value="">Hôm nay đã hết khung giờ nhận lịch</option>
                )}
                {TIME_OPTIONS.map((t) => {
                  const isPast =
                    clockNowMs !== null &&
                    isPastVNDateTime(buildVNDateTime(date, t), clockNowMs);
                  return (
                    <option key={t} value={t} disabled={isPast}>
                      {t}
                      {isPast ? " (Đã qua)" : ""}
                    </option>
                  );
                })}
              </select>
              {!hasFutureSlotOnDate && (
                <p className="text-[10px] text-amber-700 mt-1">
                  Tất cả khung giờ ngày này đã qua. Vui lòng chọn ngày tiếp theo.
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#775A19] mb-1">
                Chuyên viên Ngự Y * ({branchTherapists.length})
              </label>
              <select
                value={effectiveTherapistId}
                onChange={(e) => setTherapistId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5E2DD] bg-white text-xs"
              >
                {branchTherapists.length === 0 ? (
                  <option value="">Cơ sở chưa có KTV</option>
                ) : (
                  branchTherapists.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))
                )}
              </select>
              {busySlots.therapistBusy.length > 0 && (
                <p className="text-[10px] text-amber-700 mt-1">
                  KTV bận:{" "}
                  {busySlots.therapistBusy
                    .map((b) => `${formatTimeVN(b.startTime)}-${formatTimeVN(b.endTime)}`)
                    .join(", ")}
                </p>
              )}
            </div>

            <div>
              <label className="block font-semibold text-[#775A19] mb-1">
                Phòng / Cabin * ({branchRooms.length})
                {selectedService?.requiresAiCabin ? " • Cần AI" : ""}
              </label>
              <select
                value={effectiveRoomId}
                onChange={(e) => setRoomId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5E2DD] bg-white text-xs"
              >
                {branchRooms.length === 0 ? (
                  <option value="">Chưa có phòng phù hợp</option>
                ) : (
                  branchRooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))
                )}
              </select>
              {busySlots.roomBusy.length > 0 && (
                <p className="text-[10px] text-amber-700 mt-1">
                  Phòng bận:{" "}
                  {busySlots.roomBusy
                    .map((b) => `${formatTimeVN(b.startTime)}-${formatTimeVN(b.endTime)}`)
                    .join(", ")}
                </p>
              )}
            </div>
          </div>

          {/* Customer Lookup */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="font-semibold text-[#775A19] mb-1 flex items-center gap-1">
                <Phone className="w-3.5 h-3.5" />
                <span>SĐT Thượng Khách *</span>
              </label>
              <div className="flex gap-1.5">
                <input
                  type="tel"
                  required
                  placeholder="0988xxxxxx"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  onBlur={handleLookupCustomer}
                  className="flex-1 px-3 py-2 rounded-xl border border-[#E5E2DD] bg-white text-xs"
                />
                <button
                  type="button"
                  onClick={handleLookupCustomer}
                  title="Tra cứu khách & thẻ"
                  className="px-2.5 py-2 rounded-xl border border-[#E5E2DD] bg-white hover:bg-[#F5F1EA] text-[#775A19]"
                >
                  <Search className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div>
              <label className="font-semibold text-[#775A19] mb-1 flex items-center gap-1">
                <User className="w-3.5 h-3.5" />
                <span>Họ và Tên *</span>
              </label>
              <input
                type="text"
                required
                placeholder="Nhập họ tên khách..."
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5E2DD] bg-white text-xs"
              />
            </div>
          </div>

          {matchingPackages.length > 0 && (
            <div className="p-2.5 rounded-xl bg-purple-50 border border-purple-200 space-y-1">
              <label className="block font-bold text-[11px] text-purple-900">
                Khách có Thẻ Liệu Trình khớp dịch vụ:
              </label>
              <select
                value={selectedPackageId}
                onChange={(e) => setSelectedPackageId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-purple-200 bg-white text-xs"
              >
                <option value="">Tính phí đơn lẻ (không dùng thẻ)</option>
                {matchingPackages.map((pkg) => (
                  <option key={pkg.id} value={pkg.id}>
                    {pkg.code} — Còn {pkg.remainingSessions}/{pkg.totalSessions} buổi
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="font-semibold text-[#775A19] mb-1 flex items-center gap-1">
              <HeartPulse className="w-3.5 h-3.5" />
              <span>Ghi chú y sinh / Huyết áp / Yêu cầu đặc biệt</span>
            </label>
            <textarea
              rows={2}
              placeholder="Ví dụ: Huyết áp 125/82, đau vai gáy độ 3/10..."
              value={healthNotes}
              onChange={(e) => setHealthNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E5E2DD] bg-white text-xs"
            />
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[11px] font-medium">
              ⚠️ {error}
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#E5E2DD] text-[#424843] font-semibold hover:bg-white"
            >
              Hủy
            </button>
            <button
              type="submit"
              data-action="stay"
              disabled={submitting || isSelectedTimePast}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl font-bold disabled:opacity-50 ${
                canAccessPos
                  ? "border border-[#E5E2DD] bg-white hover:bg-[#FAF7F2] text-[#032517]"
                  : "bg-[#1B3B2B] hover:bg-[#032517] text-[#FED488] shadow-md"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{submitting ? "Đang xếp lịch..." : canAccessPos ? "Chỉ Xếp Lịch" : "Xác Nhận Xếp Lịch"}</span>
            </button>
            {canAccessPos && (
              <button
                type="submit"
                data-action="pos"
                disabled={submitting || isSelectedTimePast}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B3B2B] hover:bg-[#032517] text-[#FED488] font-bold shadow-md disabled:opacity-50"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>{submitting ? "Đang xếp lịch..." : "Xếp Lịch & Mở Thu Ngân POS"}</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
