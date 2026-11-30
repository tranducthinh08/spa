"use client";

import React from "react";
import { Calendar, Clock, User, Sparkles, Check, Crown, AlertTriangle } from "lucide-react";
import {
  buildVNDateTime,
  getVNDateString,
  isPastVNDateTime,
  shiftVNDateString,
} from "@/shared/lib/utils";
import { useVNClockMs } from "@/shared/lib/use-vn-clock";

export const WIZARD_SLOTS_MORNING = ["09:00", "10:30"];
export const WIZARD_SLOTS_AFTERNOON = ["13:30", "15:00", "16:30"];
export const WIZARD_SLOTS_EVENING = ["18:00", "19:00"];
export const WIZARD_ALL_SLOTS = [
  ...WIZARD_SLOTS_MORNING,
  ...WIZARD_SLOTS_AFTERNOON,
  ...WIZARD_SLOTS_EVENING,
];

interface BusyInterval {
  startTime: string | Date;
  endTime: string | Date;
}

interface Step3Props {
  selectedDate: string; // YYYY-MM-DD
  onSelectDate: (d: string) => void;
  selectedTimeSlot: string; // HH:mm
  onSelectTimeSlot: (t: string) => void;
  therapists: Array<{
    id: string;
    name: string;
    specialty?: string | null;
    avatar?: string | null;
  }>;
  selectedTherapistId: string;
  onSelectTherapist: (id: string) => void;
  rooms: Array<{
    id: string;
    name: string;
    type: string;
    status: string;
  }>;
  selectedRoomId: string;
  onSelectRoom: (id: string) => void;
  serviceRequiresAiCabin?: boolean;
  durationMinutes?: number;
  nowMs?: number | null;
  busySlots?: {
    therapistBusy: BusyInterval[];
    roomBusy: BusyInterval[];
  };
}

export function BookingWizardStep3DateTime({
  selectedDate,
  onSelectDate,
  selectedTimeSlot,
  onSelectTimeSlot,
  therapists,
  selectedTherapistId,
  onSelectTherapist,
  rooms,
  selectedRoomId,
  onSelectRoom,
  serviceRequiresAiCabin = false,
  durationMinutes = 90,
  nowMs,
  busySlots,
}: Step3Props) {
  const clockNowMs = useVNClockMs();
  const effectiveNow = nowMs !== undefined ? nowMs : clockNowMs;
  // Generate next 6 days strictly in Vietnam timezone (UTC+7)
  const todayStr = getVNDateString(
    effectiveNow !== null ? new Date(effectiveNow) : undefined
  );
  const days = Array.from({ length: 6 }, (_, i) => {
    const dateStr = shiftVNDateString(todayStr, i);
    const d = new Date(`${dateStr}T12:00:00+07:00`);
    const weekday = d.getUTCDay();
    const dayName =
      i === 0 ? "Hôm nay" : i === 1 ? "Ngày mai" : weekday === 0 ? "Chủ Nhật" : `Thứ ${weekday + 1}`;
    const [, m, dayNum] = dateStr.split("-");
    const displayDate = `${Number(dayNum)}/${Number(m)}`;
    return { dateStr, dayName, displayDate };
  });

  const allSlotsPast =
    effectiveNow !== null &&
    WIZARD_ALL_SLOTS.every((slot) =>
      isPastVNDateTime(buildVNDateTime(selectedDate, slot), effectiveNow)
    );

  const getSlotConflictReason = (slot: string): string | null => {
    if (!busySlots) return null;
    const startMs = buildVNDateTime(selectedDate, slot).getTime();
    const endMs = startMs + durationMinutes * 60 * 1000;
    const overlaps = (list: BusyInterval[]) =>
      list.some((b) => {
        const bStart = new Date(b.startTime).getTime();
        const bEnd = new Date(b.endTime).getTime();
        return startMs < bEnd && endMs > bStart;
      });
    const tBusy = overlaps(busySlots.therapistBusy);
    const rBusy = overlaps(busySlots.roomBusy);
    if (tBusy && rBusy) return "KTV & Phòng đã kín";
    if (tBusy) return "KTV đã kín";
    if (rBusy) return "Phòng đã kín";
    return null;
  };

  const renderSlotGroup = (label: string, slots: string[]) => (
    <div className="flex items-center gap-2 flex-wrap">
      <span className="text-[11px] font-medium text-[#775A19] w-12 shrink-0">{label}:</span>
      <div className="flex flex-wrap gap-2">
        {slots.map((slot) => {
          const isPast =
            effectiveNow !== null &&
            isPastVNDateTime(buildVNDateTime(selectedDate, slot), effectiveNow);
          const conflictReason = isPast ? "Khung giờ này đã trôi qua" : getSlotConflictReason(slot);
          const isBusy = !isPast && Boolean(conflictReason);
          const isDisabled = isPast || isBusy;
          const isSelected = !isDisabled && selectedTimeSlot === slot;
          return (
            <button
              key={slot}
              type="button"
              disabled={isDisabled}
              title={conflictReason || `Chọn khung giờ ${slot}`}
              onClick={() => onSelectTimeSlot(slot)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                isDisabled
                  ? "bg-stone-100 border border-stone-200 text-stone-400 line-through cursor-not-allowed"
                  : isSelected
                  ? "bg-[#FED488] text-[#032517] border border-[#C5A059] shadow-xs"
                  : "bg-white border border-[#E5E2DD] text-[#424843] hover:bg-[#FAF7F2]"
              }`}
            >
              <span>{slot}</span>
              {isPast && <span className="text-[9px] no-underline text-stone-400 font-semibold">Đã qua</span>}
              {isBusy && <span className="text-[9px] no-underline text-red-500 font-bold">Kín</span>}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <div>
        <h3 className="font-serif font-bold text-lg text-[#032517]">
          3. Chọn Ngày, Giờ & Chuyên Viên Ngự Y + Cabin AI
        </h3>
        <p className="text-xs text-[#424843]">
          Hệ thống chỉ hiển thị KTV và buồng trị liệu thuộc cơ sở đã chọn, đồng thời kiểm tra xung đột thời gian thực
        </p>
      </div>

      {/* Date Picker Horizontal Chips */}
      <div>
        <label className="text-xs font-semibold text-[#775A19] flex items-center gap-1.5 mb-2">
          <Calendar className="w-3.5 h-3.5" />
          <span>Chọn ngày hẹn</span>
        </label>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {days.map((d) => {
            const isSelected = selectedDate === d.dateStr;
            return (
              <button
                key={d.dateStr}
                type="button"
                onClick={() => onSelectDate(d.dateStr)}
                className={`flex-1 min-w-[85px] py-2 px-2.5 rounded-xl border text-center transition-all ${
                  isSelected
                    ? "bg-[#1B3B2B] text-[#FED488] border-[#C5A059] shadow-sm font-bold"
                    : "bg-white text-[#424843] border-[#E5E2DD] hover:bg-[#FAF7F2]"
                }`}
              >
                <div className="text-[10px] uppercase">{d.dayName}</div>
                <div className="text-xs font-serif mt-0.5">{d.displayDate}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Dual Resource Selection: Therapist & Room (choose resources first or alongside slot) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Preferred Therapist */}
        <div>
          <label className="text-xs font-semibold text-[#775A19] flex items-center gap-1.5 mb-2">
            <User className="w-3.5 h-3.5" />
            <span>Kỹ Thuật Viên Ngự Y ({therapists.length})</span>
          </label>
          {therapists.length === 0 ? (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Cơ sở này chưa có KTV Ngự Y khả dụng.</span>
            </div>
          ) : (
            <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
              {therapists.map((ktv) => {
                const isSelected = selectedTherapistId === ktv.id;
                return (
                  <div
                    key={ktv.id}
                    onClick={() => onSelectTherapist(ktv.id)}
                    className={`p-2.5 rounded-xl border transition cursor-pointer flex items-center justify-between text-xs ${
                      isSelected
                        ? "border-[#C5A059] bg-[#FAF7F2] font-semibold ring-1 ring-[#C5A059]"
                        : "border-[#E5E2DD] bg-white hover:bg-[#FCF9F4]"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[#032517] truncate">{ktv.name}</div>
                      <div className="text-[10px] text-[#775A19] truncate">
                        {ktv.specialty || "KTV Ngự Y"}
                      </div>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-[#C5A059] stroke-[3] shrink-0" />}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Preferred Cabin / Room */}
        <div>
          <label className="text-xs font-semibold text-[#775A19] flex items-center gap-1.5 mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              Cabin / Phòng Trị Liệu ({rooms.length})
              {serviceRequiresAiCabin && (
                <span className="ml-1 text-[10px] text-purple-700 font-bold">• Yêu cầu Cabin AI</span>
              )}
            </span>
          </label>
          {rooms.length === 0 ? (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Cơ sở này chưa có buồng phòng phù hợp với dịch vụ.</span>
            </div>
          ) : (
            <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
              {rooms.map((room) => {
                const isAi = room.type === "AI_CABIN";
                const isIncompatible = serviceRequiresAiCabin && !isAi;
                const isSelected = selectedRoomId === room.id;
                return (
                  <button
                    key={room.id}
                    type="button"
                    disabled={isIncompatible}
                    onClick={() => !isIncompatible && onSelectRoom(room.id)}
                    className={`w-full text-left p-2.5 rounded-xl border transition flex items-center justify-between text-xs ${
                      isIncompatible
                        ? "border-stone-200 bg-stone-50 text-stone-400 cursor-not-allowed opacity-70"
                        : isSelected
                        ? "border-[#C5A059] bg-[#FAF7F2] font-semibold ring-1 ring-[#C5A059]"
                        : "border-[#E5E2DD] bg-white hover:bg-[#FCF9F4] cursor-pointer"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isAi ? (
                        <Sparkles className="w-3.5 h-3.5 text-purple-700 shrink-0" />
                      ) : (
                        <Crown className="w-3.5 h-3.5 text-[#C5A059] shrink-0" />
                      )}
                      <span className="truncate">{room.name}</span>
                    </div>
                    {isIncompatible ? (
                      <span className="text-[9px] text-stone-400 shrink-0">Cần AI</span>
                    ) : (
                      isSelected && <Check className="w-4 h-4 text-[#C5A059] stroke-[3] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Time Slots Matrix */}
      <div>
        <label className="text-xs font-semibold text-[#775A19] flex items-center gap-1.5 mb-2">
          <Clock className="w-3.5 h-3.5" />
          <span>Khung giờ bắt đầu trị liệu ({durationMinutes} phút)</span>
        </label>

        <div className="space-y-2">
          {renderSlotGroup("Sáng", WIZARD_SLOTS_MORNING)}
          {renderSlotGroup("Chiều", WIZARD_SLOTS_AFTERNOON)}
          {renderSlotGroup("Tối", WIZARD_SLOTS_EVENING)}
        </div>
        {allSlotsPast && (
          <div className="mt-2.5 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Tất cả khung giờ hôm nay đã trôi qua. Vui lòng chọn ngày tiếp theo ở phía trên.</span>
          </div>
        )}
      </div>
    </div>
  );
}
