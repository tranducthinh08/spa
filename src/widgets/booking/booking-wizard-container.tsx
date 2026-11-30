"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2, Sparkles, Receipt, ShoppingBag } from "lucide-react";
import { BookingWizardStep1Branch } from "@/features/booking/ui/booking-wizard-step1-branch";
import { BookingWizardStep2Service } from "@/features/booking/ui/booking-wizard-step2-service";
import {
  BookingWizardStep3DateTime,
  WIZARD_ALL_SLOTS,
} from "@/features/booking/ui/booking-wizard-step3-datetime";
import { BookingWizardStep4Confirm } from "@/features/booking/ui/booking-wizard-step4-confirm";
import {
  createBookingAction,
  getBusySlotsForDateAction,
  lookupCustomerPackagesAction,
} from "@/features/booking/actions/booking-actions";
import {
  buildVNDateTime,
  getVNDateString,
  isPastVNDateTime,
  pickFirstFutureSlot,
  shiftVNDateString,
} from "@/shared/lib/utils";
import { useVNClockMs } from "@/shared/lib/use-vn-clock";

interface WizardProps {
  branches: Array<any>;
  categories: Array<any>;
  rooms: Array<any>;
  therapists: Array<any>;
  initialPackages?: Array<any>;
  initialCustomerPhone?: string;
  initialCustomerName?: string;
  initialHealthNotes?: string;
  initialPackageId?: string;
  initialServiceId?: string;
  staffRole?: string | null;
}

export function BookingWizardContainer({
  branches,
  categories,
  rooms,
  therapists,
  initialPackages = [],
  initialCustomerPhone = "",
  initialCustomerName = "",
  initialHealthNotes = "",
  initialPackageId,
  initialServiceId,
  staffRole,
}: WizardProps) {
  const router = useRouter();
  const canAccessPos = Boolean(
    staffRole && ["SUPER_ADMIN", "BRANCH_MANAGER", "RECEPTIONIST"].includes(staffRole)
  );
  const isTherapist = staffRole === "THERAPIST";

  const allServices = useMemo(() => categories.flatMap((c) => c.services), [categories]);

  // Services that support packages (for BUY_PACKAGE mode)
  const packageServices = useMemo(
    () =>
      allServices.filter(
        (s) => Boolean(s.packagePrice) && s.packagePrice > 0 && (s.packageSessions ?? 0) > 0
      ),
    [allServices]
  );

  const resolvedInitialPkg = initialPackageId
    ? initialPackages.find((p) => p.id === initialPackageId) || initialPackages[0]
    : initialPackages[0];

  const defaultServiceId =
    initialServiceId ||
    resolvedInitialPkg?.serviceId ||
    categories[1]?.services?.[0]?.id ||
    allServices[0]?.id ||
    "";

  type BookingMode = "SINGLE" | "REDEEM_PACKAGE" | "BUY_PACKAGE";

  const initialResolvedPkgId =
    initialServiceId && !initialPackageId ? null : resolvedInitialPkg?.id || null;
  const defaultBookingMode: BookingMode = initialResolvedPkgId ? "REDEEM_PACKAGE" : "SINGLE";

  const [bookingMode, setBookingMode] = useState<BookingMode>(defaultBookingMode);
  const [currentStep, setCurrentStep] = useState(1);
  const [selectedBranchId, setSelectedBranchId] = useState(branches[0]?.id || "");
  const [selectedServiceId, setSelectedServiceId] = useState(defaultServiceId);
  const [selectedPackageId, setSelectedPackageId] = useState<string | null>(initialResolvedPkgId);
  const [customerPackages, setCustomerPackages] = useState(initialPackages);

  const handleModeChange = (mode: "NEW_SERVICE" | "REDEEM_PACKAGE" | "BUY_PACKAGE") => {
    const mapped: BookingMode =
      mode === "NEW_SERVICE" ? "SINGLE" : mode === "REDEEM_PACKAGE" ? "REDEEM_PACKAGE" : "BUY_PACKAGE";
    setBookingMode(mapped);
    setErrorMessage(null);
    if (mapped === "BUY_PACKAGE") {
      // Auto-select first packageService if current service has no packagePrice
      const currentSrv = allServices.find((s) => s.id === selectedServiceId);
      if (!currentSrv || !(currentSrv.packagePrice > 0)) {
        const firstPkg = packageServices[0];
        if (firstPkg) setSelectedServiceId(firstPkg.id);
      }
      setSelectedPackageId(null);
    } else if (mapped === "SINGLE") {
      setSelectedPackageId(null);
    } else if (mapped === "REDEEM_PACKAGE") {
      const activeList = customerPackages.filter((p) => p.status !== "PENDING_PAYMENT");
      if (!selectedPackageId && activeList.length > 0) {
        setSelectedServiceId(activeList[0].serviceId);
        setSelectedPackageId(activeList[0].id);
      }
    }
  };

  // Branch-filtered resources
  const currentService = allServices.find((s) => s.id === selectedServiceId);

  const branchTherapists = useMemo(
    () => therapists.filter((t) => t.branchId === selectedBranchId || !t.branchId),
    [therapists, selectedBranchId]
  );

  const branchRooms = useMemo(
    () => rooms.filter((r) => r.branchId === selectedBranchId && r.status !== "MAINTENANCE"),
    [rooms, selectedBranchId]
  );

  // Step 3 state
  const nowMs = useVNClockMs();
  const initialSchedule = useMemo(() => {
    const today = getVNDateString();
    const firstFutureToday = pickFirstFutureSlot(today, WIZARD_ALL_SLOTS);
    if (firstFutureToday) {
      return { date: today, slot: firstFutureToday };
    }
    return { date: shiftVNDateString(today, 1), slot: WIZARD_ALL_SLOTS[0] };
  }, []);

  const [selectedDate, setSelectedDate] = useState(initialSchedule.date);
  const [selectedTimeSlot, setSelectedTimeSlot] = useState(initialSchedule.slot);
  const [selectedTherapistId, setSelectedTherapistId] = useState("");
  const [selectedRoomId, setSelectedRoomId] = useState("");
  const [busySlots, setBusySlots] = useState<{
    therapistBusy: Array<{ startTime: string; endTime: string }>;
    roomBusy: Array<{ startTime: string; endTime: string }>;
  }>({ therapistBusy: [], roomBusy: [] });

  // Step 4 state
  const [customerName, setCustomerName] = useState(initialCustomerName);
  const [customerPhone, setCustomerPhone] = useState(initialCustomerPhone);
  const [healthNotes, setHealthNotes] = useState(initialHealthNotes);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [bookingSuccessData, setBookingSuccessData] = useState<any | null>(null);

  // Derive valid therapist & room aligned with selected branch & service AI cabin requirement
  const effectiveTherapistId = useMemo(
    () =>
      branchTherapists.some((t) => t.id === selectedTherapistId)
        ? selectedTherapistId
        : branchTherapists[0]?.id || "",
    [branchTherapists, selectedTherapistId]
  );

  const effectiveRoomId = useMemo(() => {
    const requiresAi = Boolean(currentService?.requiresAiCabin);
    const compatibleRooms = requiresAi
      ? branchRooms.filter((r) => r.type === "AI_CABIN")
      : branchRooms;
    return compatibleRooms.some((r) => r.id === selectedRoomId)
      ? selectedRoomId
      : compatibleRooms[0]?.id || "";
  }, [branchRooms, currentService?.requiresAiCabin, selectedRoomId]);

  // Fetch live busy slots for selected date + therapist + room
  useEffect(() => {
    if (!selectedDate || (!effectiveTherapistId && !effectiveRoomId)) {
      return;
    }
    let cancelled = false;
    getBusySlotsForDateAction({
      date: selectedDate,
      therapistId: effectiveTherapistId || undefined,
      roomBedId: effectiveRoomId || undefined,
    }).then((res) => {
      if (!cancelled && res.success && res.data) {
        setBusySlots({
          therapistBusy: res.data.therapistBusy.map((b: any) => ({
            startTime: String(b.startTime),
            endTime: String(b.endTime),
          })),
          roomBusy: res.data.roomBusy.map((b: any) => ({
            startTime: String(b.startTime),
            endTime: String(b.endTime),
          })),
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [selectedDate, effectiveTherapistId, effectiveRoomId]);

  const handleSearchPhonePackages = async (phone: string) => {
    const res = await lookupCustomerPackagesAction(phone);
    if (res.success && res.data) {
      setCustomerPackages(res.data.packages);
      if (res.data.customer) {
        setCustomerPhone(res.data.customer.phone);
        setCustomerName(res.data.customer.name);
        if (res.data.customer.healthNotes) {
          setHealthNotes(res.data.customer.healthNotes);
        }
      } else {
        setCustomerPhone(phone.trim());
      }
      if (res.data.packages.length > 0) {
        setSelectedServiceId(res.data.packages[0].serviceId);
        setSelectedPackageId(res.data.packages[0].id);
      } else {
        setSelectedPackageId(null);
      }
    }
  };

  // Derived references
  const currentBranch = branches.find((b) => b.id === selectedBranchId);
  const currentTherapist = branchTherapists.find((t) => t.id === effectiveTherapistId);
  const currentRoom = branchRooms.find((r) => r.id === effectiveRoomId);

  const isSlotBusy = (dateStr: string, slot: string) => {
    if (!slot) return false;
    const duration = currentService?.durationMinutes || 90;
    const startMs = buildVNDateTime(dateStr, slot).getTime();
    const endMs = startMs + duration * 60 * 1000;
    const overlaps = (list: Array<{ startTime: string; endTime: string }>) =>
      list.some((b) => {
        const bStart = new Date(b.startTime).getTime();
        const bEnd = new Date(b.endTime).getTime();
        return startMs < bEnd && endMs > bStart;
      });
    return overlaps(busySlots.therapistBusy) || overlaps(busySlots.roomBusy);
  };

  const handleSelectDate = (nextDate: string) => {
    setErrorMessage(null);
    setSelectedDate(nextDate);
    const currentNow = Date.now();
    if (
      !selectedTimeSlot ||
      isPastVNDateTime(buildVNDateTime(nextDate, selectedTimeSlot), currentNow)
    ) {
      setSelectedTimeSlot(pickFirstFutureSlot(nextDate, WIZARD_ALL_SLOTS, currentNow));
    }
  };

  const handleNext = () => {
    setErrorMessage(null);
    if (currentStep === 2) {
      if (bookingMode === "BUY_PACKAGE" && !(currentService?.packagePrice > 0)) {
        setErrorMessage("Vui lòng chọn liệu trình có hỗ trợ gói nhiều buổi trước khi tiếp tục.");
        return;
      }
      const currentNow = Date.now();
      if (
        !selectedTimeSlot ||
        isPastVNDateTime(buildVNDateTime(selectedDate, selectedTimeSlot), currentNow)
      ) {
        const nextSlot = pickFirstFutureSlot(selectedDate, WIZARD_ALL_SLOTS, currentNow);
        if (nextSlot) {
          setSelectedTimeSlot(nextSlot);
        } else {
          setSelectedDate(shiftVNDateString(getVNDateString(new Date(currentNow)), 1));
          setSelectedTimeSlot(WIZARD_ALL_SLOTS[0]);
        }
      }
    }
    if (currentStep === 3) {
      if (!effectiveTherapistId || !effectiveRoomId) {
        setErrorMessage("Vui lòng chọn Chuyên viên Ngự Y và Phòng/Cabin khả dụng tại cơ sở này.");
        return;
      }
      if (!selectedTimeSlot) {
        setErrorMessage("Vui lòng chọn khung giờ trị liệu khả dụng.");
        return;
      }
      if (isPastVNDateTime(buildVNDateTime(selectedDate, selectedTimeSlot), Date.now())) {
        setErrorMessage("Khung giờ đã chọn đã trôi qua. Vui lòng chọn khung giờ hoặc ngày khác.");
        return;
      }
      if (isSlotBusy(selectedDate, selectedTimeSlot)) {
        setErrorMessage("Khung giờ này đã kín lịch KTV hoặc Phòng/Cabin. Vui lòng chọn khung giờ khác.");
        return;
      }
    }
    if (currentStep < 4) setCurrentStep((prev) => prev + 1);
  };

  const handleBack = () => {
    setErrorMessage(null);
    if (currentStep > 1) setCurrentStep((prev) => prev - 1);
  };

  const handleConfirmBooking = async (redirectToPos: boolean = false) => {
    if (!selectedBranchId || !selectedServiceId || !effectiveTherapistId || !effectiveRoomId) {
      setErrorMessage("Thiếu thông tin chi nhánh, dịch vụ, KTV hoặc buồng trị liệu.");
      return;
    }
    const start = buildVNDateTime(selectedDate, selectedTimeSlot);
    if (!selectedTimeSlot || isPastVNDateTime(start, Date.now())) {
      setErrorMessage("Khung giờ đã chọn đã trôi qua. Vui lòng quay lại Bước 3 để chọn thời gian mới.");
      return;
    }
    setIsSubmitting(true);
    setErrorMessage(null);

    const duration = currentService?.durationMinutes || 90;
    const end = new Date(start.getTime() + duration * 60 * 1000);

    const result = await createBookingAction({
      branchId: selectedBranchId,
      serviceId: selectedServiceId,
      therapistId: effectiveTherapistId,
      roomBedId: effectiveRoomId,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      customerName,
      customerPhone,
      customerPackageId: bookingMode === "BUY_PACKAGE" ? undefined : selectedPackageId || undefined,
      purchasePackage: bookingMode === "BUY_PACKAGE" ? true : undefined,
      healthNotes,
    });

    if (!result.success) {
      setIsSubmitting(false);
      setErrorMessage(result.error || "Không thể xếp lịch do xung đột.");
      return;
    }

    if (redirectToPos && canAccessPos && result.data?.id) {
      router.push(`/admin/pos?appointmentId=${result.data.id}`);
      return;
    }

    setIsSubmitting(false);
    setBookingSuccessData(result.data);
  };

  // If successfully booked, render confirmation screen
  if (bookingSuccessData) {
    return (
      <div className="bg-white rounded-3xl p-8 border-2 border-[#C5A059] shadow-2xl text-center space-y-5 max-w-lg mx-auto">
        <div className="w-16 h-16 rounded-full bg-[#1B3B2B] text-[#FED488] flex items-center justify-center mx-auto shadow-lg border-2 border-[#C5A059]">
          <CheckCircle2 className="w-8 h-8" />
        </div>

        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#775A19] bg-[#FED488]/40 px-3 py-1 rounded-full">
            Đặt Chỗ Thành Công
          </span>
          <h2 className="font-serif font-bold text-2xl text-[#032517] mt-2">
            Kính Chúc Quý Khách An Lạc!
          </h2>
          <p className="text-xs text-[#424843] mt-1">
            Mã đặt lịch của Thượng khách đã được ghi nhận trực tiếp vào hệ thống điều phối
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-[#FAF7F2] border border-[#E5E2DD] text-xs text-left space-y-2">
          <div className="flex justify-between border-b pb-2">
            <span className="text-[#775A19]">Mã Đặt Hẹn:</span>
            <span className="font-mono font-bold text-base text-[#1B3B2B]">
              {bookingSuccessData.bookingCode}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#775A19]">Cơ Sở:</span>
            <span className="font-semibold">{bookingSuccessData.branchName}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#775A19]">Liệu Trình:</span>
            <span className="font-semibold">{bookingSuccessData.serviceName}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#775A19]">KTV Ngự Y:</span>
            <span className="font-semibold">{bookingSuccessData.therapistName}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#775A19]">Phòng / Cabin:</span>
            <span className="font-semibold">{bookingSuccessData.roomName}</span>
          </div>
        </div>

        {/* Purchased package code banner */}
        {bookingSuccessData.purchasedPackageCode && (
          <div className="p-3 rounded-xl bg-[#FED488]/25 border border-[#C5A059]/50 flex items-start gap-2 text-left">
            <ShoppingBag className="w-4 h-4 text-[#C5A059] shrink-0 mt-0.5" />
            <div className="text-xs text-[#775A19] leading-relaxed">
              <span className="font-bold text-[#032517]">
                Gói {bookingSuccessData.packageSessions ?? ""} buổi đã được tạo
              </span>
              {" • "}Mã:{" "}
              <span className="font-mono font-bold text-[#1B3B2B]">
                {bookingSuccessData.purchasedPackageCode}
              </span>
              {" • "}Chờ thanh toán tại POS để kích hoạt
            </div>
          </div>
        )}

        <div className="pt-2 space-y-2.5">
          {!isTherapist ? (
            <Link
              href={`/admin/pos?appointmentId=${bookingSuccessData.id}`}
              className="w-full py-2.5 rounded-xl bg-[#1B3B2B] hover:bg-[#032517] text-[#FED488] font-bold text-xs transition shadow-md flex items-center justify-center gap-2"
            >
              <Receipt className="w-4 h-4" />
              <span>Chuyển Tới Thu Ngân POS</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          ) : (
            <Link
              href="/admin/appointments"
              className="w-full py-2.5 rounded-xl bg-[#1B3B2B] hover:bg-[#032517] text-[#FED488] font-bold text-xs transition shadow-md flex items-center justify-center gap-2"
            >
              <span>Xem Trên Timeline Điều Phối</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          )}

          <div className="flex flex-col sm:flex-row items-center gap-2.5">
            {!isTherapist && (
              <Link
                href="/admin/appointments"
                className="w-full py-2.5 rounded-xl border border-[#E5E2DD] text-xs font-semibold text-[#032517] hover:bg-[#FAF7F2] transition flex items-center justify-center"
              >
                Xem Timeline Điều Phối
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                setBookingSuccessData(null);
                setCurrentStep(1);
              }}
              className="w-full py-2.5 rounded-xl border border-[#E5E2DD] text-xs font-semibold text-[#424843] hover:bg-[#FAF7F2] transition"
            >
              Đặt Thêm Lịch Hẹn Khác
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 border border-[#E5E2DD] shadow-lg flex flex-col justify-between min-h-[580px]">
      <div>
        {/* Wizard Stepper Progress Bar */}
        <div className="flex items-center justify-between pb-6 border-b border-[#E5E2DD] mb-6">
          {[1, 2, 3, 4].map((step) => {
            const isActive = currentStep === step;
            const isDone = currentStep > step;
            return (
              <div key={step} className="flex items-center gap-2">
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                    isDone
                      ? "bg-[#1B3B2B] text-[#FED488]"
                      : isActive
                      ? "bg-[#FED488] text-[#032517] ring-4 ring-[#FED488]/30 font-extrabold"
                      : "bg-[#F0EDE9] text-[#775A19]"
                  }`}
                >
                  {isDone ? "✓" : step}
                </div>
                <span className="hidden md:inline text-xs font-medium text-[#424843]">
                  {step === 1 && "Chi nhánh"}
                  {step === 2 && "Liệu trình"}
                  {step === 3 && "Ngày & KTV"}
                  {step === 4 && "Xác nhận"}
                </span>
                {step < 4 && <div className="hidden sm:block w-8 lg:w-14 h-0.5 bg-[#E5E2DD]" />}
              </div>
            );
          })}
        </div>

        {/* Step Views */}
        {currentStep === 1 && (
          <BookingWizardStep1Branch
            branches={branches}
            selectedBranchId={selectedBranchId}
            onSelectBranch={(id) => {
              setSelectedBranchId(id);
              handleNext();
            }}
          />
        )}

        {currentStep === 2 && (
          <BookingWizardStep2Service
            categories={categories}
            customerPackages={customerPackages}
            selectedServiceId={selectedServiceId}
            selectedPackageId={selectedPackageId}
            onSelectService={(srvId, pkgId) => {
              setSelectedServiceId(srvId);
              setSelectedPackageId(pkgId || null);
            }}
            onSearchPhonePackages={handleSearchPhonePackages}
            onModeChange={handleModeChange}
            initialMode={
              bookingMode === "BUY_PACKAGE"
                ? "BUY_PACKAGE"
                : bookingMode === "REDEEM_PACKAGE"
                ? "REDEEM_PACKAGE"
                : "NEW_SERVICE"
            }
          />
        )}

        {currentStep === 3 && (
          <BookingWizardStep3DateTime
            selectedDate={selectedDate}
            onSelectDate={handleSelectDate}
            selectedTimeSlot={selectedTimeSlot}
            onSelectTimeSlot={(slot) => {
              setErrorMessage(null);
              setSelectedTimeSlot(slot);
            }}
            therapists={branchTherapists}
            selectedTherapistId={effectiveTherapistId}
            onSelectTherapist={setSelectedTherapistId}
            rooms={branchRooms}
            selectedRoomId={effectiveRoomId}
            onSelectRoom={setSelectedRoomId}
            serviceRequiresAiCabin={Boolean(currentService?.requiresAiCabin)}
            durationMinutes={currentService?.durationMinutes || 90}
            nowMs={nowMs}
            busySlots={effectiveTherapistId || effectiveRoomId ? busySlots : { therapistBusy: [], roomBusy: [] }}
          />
        )}

        {currentStep === 4 && (
          <BookingWizardStep4Confirm
            summary={{
              branchName: currentBranch?.name,
              serviceName: currentService?.name,
              durationMinutes: currentService?.durationMinutes,
              price: currentService?.singlePrice,
              isPackageRedeem: Boolean(selectedPackageId),
              date: selectedDate,
              timeSlot: selectedTimeSlot,
              therapistName: currentTherapist?.name,
              roomName: currentRoom?.name,
            }}
            customerName={customerName}
            onChangeName={setCustomerName}
            customerPhone={customerPhone}
            onChangePhone={setCustomerPhone}
            healthNotes={healthNotes}
            onChangeHealthNotes={setHealthNotes}
            errorMessage={errorMessage}
            isPackagePurchase={bookingMode === "BUY_PACKAGE"}
            packageSessions={currentService?.packageSessions}
            packagePrice={currentService?.packagePrice}
          />
        )}
      </div>

      {currentStep !== 4 && errorMessage && (
        <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
          ⚠️ {errorMessage}
        </div>
      )}

      {/* Sticky Bottom Action Bar */}
      <div className="mt-8 pt-4 border-t border-[#E5E2DD] flex items-center justify-between">
        {currentStep > 1 ? (
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#E5E2DD] text-xs font-semibold text-[#424843] hover:bg-[#FAF7F2] transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Quay lại</span>
          </button>
        ) : (
          <div className="text-xs text-[#775A19] font-medium">
            Bước 1 / 4
          </div>
        )}

        {currentStep < 4 ? (
          <button
            type="button"
            onClick={handleNext}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#1B3B2B] hover:bg-[#032517] text-[#FED488] text-xs font-bold transition shadow-sm"
          >
            <span>Tiếp tục</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        ) : (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {canAccessPos ? (
              <>
                <button
                  type="button"
                  onClick={() => handleConfirmBooking(false)}
                  disabled={isSubmitting || !customerName || !customerPhone}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#E5E2DD] bg-white hover:bg-[#FAF7F2] text-[#032517] text-xs font-semibold transition disabled:opacity-50"
                >
                  <span>Chỉ Xếp Lịch</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmBooking(true)}
                  disabled={isSubmitting || !customerName || !customerPhone}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#1B3B2B] hover:bg-[#032517] text-[#FED488] text-xs font-bold transition shadow-md disabled:opacity-50"
                >
                  <Receipt className="w-4 h-4" />
                  <span>
                    {isSubmitting ? "Đang xếp lịch..." : "Xác Nhận & Mở Thu Ngân POS"}
                  </span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => handleConfirmBooking(false)}
                disabled={isSubmitting || !customerName || !customerPhone}
                className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-[#C5A059] hover:bg-[#b08c46] text-[#032517] text-xs font-bold transition shadow-md disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                <span>{isSubmitting ? "Đang xếp lịch..." : "Xác Nhận Đặt Chỗ Hoàng Gia"}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
