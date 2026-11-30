"use client";

import React, { useMemo } from "react";
import { Plus, ArrowUpRight, Sparkles, Crown } from "lucide-react";
import {
  formatTimeVN,
  getVNDateString,
  getVNWeekDays,
  isPastVNDate,
} from "@/shared/lib/utils";

interface WeeklyScheduleGridProps {
  selectedDate: string;
  appointments: any[];
  selectedAppointmentId: string | null;
  onSelectAppointment: (apt: any) => void;
  onOpenDayTimeline: (dateStr: string) => void;
  onQuickBookDate: (dateStr: string) => void;
}

function getCardBadgeClasses(status: string) {
  switch (status) {
    case "IN_PROGRESS":
      return "bg-[#1B3B2B] text-white border-[#C5A059]";
    case "CHECKED_IN":
      return "bg-sky-50 text-sky-950 border-sky-300";
    case "COMPLETED":
      return "bg-[#EAE7E1] text-[#424843] border-[#C9C4BC]";
    case "CANCELLED":
      return "bg-red-50 text-red-700 border-red-200 line-through opacity-75";
    default:
      return "bg-amber-50 text-amber-950 border-amber-300";
  }
}

export function WeeklyScheduleGrid({
  selectedDate,
  appointments,
  selectedAppointmentId,
  onSelectAppointment,
  onOpenDayTimeline,
  onQuickBookDate,
}: WeeklyScheduleGridProps) {
  const weekDays = useMemo(() => getVNWeekDays(selectedDate), [selectedDate]);
  const todayVN = getVNDateString();

  const groupedByDate = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const d of weekDays) {
      map.set(d.dateStr, []);
    }
    for (const apt of appointments) {
      const dStr = getVNDateString(apt.startTime);
      const bucket = map.get(dStr);
      if (bucket) bucket.push(apt);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
      );
    }
    return map;
  }, [weekDays, appointments]);

  return (
    <div className="bg-white rounded-2xl border border-[#E5E2DD] shadow-xs overflow-hidden">
      <div className="overflow-x-auto">
        <div className="min-w-[980px] grid grid-cols-7 divide-x divide-[#E5E2DD]">
          {weekDays.map((day) => {
            const dayApts = groupedByDate.get(day.dateStr) || [];
            const isSelected = day.dateStr === selectedDate;
            const isToday = day.dateStr === todayVN;
            const isPastDay = isPastVNDate(day.dateStr);

            return (
              <div
                key={day.dateStr}
                className={`flex flex-col min-h-[460px] ${
                  isSelected ? "bg-[#FCF9F4]" : "bg-white"
                }`}
              >
                {/* Column Header */}
                <div
                  className={`p-3 border-b border-[#E5E2DD] space-y-2 ${
                    isSelected ? "bg-[#FAF7F2]" : "bg-[#FAF7F2]/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <div>
                      <div className="text-[10px] font-bold uppercase text-[#775A19] flex items-center gap-1">
                        <span>{day.dayShort}</span>
                        {isToday && (
                          <span className="px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800 text-[9px]">
                            Hôm nay
                          </span>
                        )}
                      </div>
                      <div className="font-serif font-bold text-sm text-[#032517]">
                        {day.dayMonth}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isPastDay}
                      onClick={() => !isPastDay && onQuickBookDate(day.dateStr)}
                      title={
                        isPastDay
                          ? `Ngày ${day.dayMonth} đã qua, không thể xếp lịch mới`
                          : `Xếp lịch mới ngày ${day.dayMonth}`
                      }
                      className={`p-1.5 rounded-lg border border-[#E5E2DD] transition ${
                        isPastDay
                          ? "bg-stone-100 text-stone-300 cursor-not-allowed"
                          : "bg-white hover:bg-[#1B3B2B] hover:text-[#FED488] text-[#424843]"
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenDayTimeline(day.dateStr)}
                    className="w-full py-1 px-2 rounded-lg bg-white border border-[#E5E2DD] hover:border-[#C5A059] text-[10.5px] font-semibold text-[#1B3B2B] flex items-center justify-between transition"
                  >
                    <span>{dayApts.length} ca</span>
                    <span className="inline-flex items-center gap-0.5 text-[#775A19]">
                      Timeline <ArrowUpRight className="w-3 h-3" />
                    </span>
                  </button>
                </div>

                {/* Day Appointments List */}
                <div className="p-2 space-y-2 flex-1">
                  {dayApts.length === 0 ? (
                    <div className="py-10 text-center text-[11px] text-stone-400">
                      Không có lịch
                    </div>
                  ) : (
                    dayApts.map((apt) => {
                      const isAptSelected = selectedAppointmentId === apt.id;
                      const isAi = apt.roomBed?.type === "AI_CABIN";
                      return (
                        <button
                          key={apt.id}
                          type="button"
                          onClick={() => onSelectAppointment(apt)}
                          className={`w-full text-left p-2.5 rounded-xl border transition-all space-y-1 shadow-2xs ${getCardBadgeClasses(
                            apt.status
                          )} ${
                            isAptSelected
                              ? "ring-2 ring-[#C5A059] ring-offset-1 shadow-md"
                              : ""
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 text-[10px] font-mono font-bold">
                            <span>
                              {formatTimeVN(apt.startTime)}–{formatTimeVN(apt.endTime)}
                            </span>
                            {apt.status === "IN_PROGRESS" && (
                              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                            )}
                          </div>

                          <div className="text-xs font-bold truncate">
                            {apt.customer?.name}
                          </div>

                          <div className="text-[10px] opacity-85 truncate">
                            {apt.service?.name}
                          </div>

                          <div className="pt-1 border-t border-black/10 flex items-center justify-between gap-1 text-[9.5px] opacity-90">
                            <span className="inline-flex items-center gap-1 truncate">
                              {isAi ? (
                                <Sparkles className="w-2.5 h-2.5 shrink-0" />
                              ) : (
                                <Crown className="w-2.5 h-2.5 shrink-0" />
                              )}
                              <span className="truncate">{apt.roomBed?.name}</span>
                            </span>
                          </div>
                          <div className="text-[9.5px] opacity-80 truncate">
                            KTV: {apt.therapist?.name}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
