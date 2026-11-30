import { prisma } from "@/shared/lib/prisma";
import { formatTimeVN } from "@/shared/lib/utils";

export const ACTIVE_APPOINTMENT_STATUSES = ["PENDING", "CONFIRMED", "CHECKED_IN", "IN_PROGRESS"];

export interface ConflictCheckParams {
  branchId: string;
  therapistId: string;
  roomBedId: string;
  startTime: Date;
  endTime: Date;
  excludeAppointmentId?: string;
  serviceRequiresAiCabin?: boolean;
}

export interface ConflictCheckResult {
  hasConflict: boolean;
  reason?: string;
  conflictType?: "THERAPIST" | "ROOM" | "BOTH" | "RESOURCE_MISMATCH";
  conflictingAppointment?: {
    id: string;
    bookingCode: string;
    startTime: Date;
    endTime: Date;
    therapistName?: string;
    roomName?: string;
  };
}

/**
 * Checks resource validity (branch consistency, maintenance, AI cabin requirement)
 * and overlapping appointments for the same therapist or room/bed.
 * Overlap condition: startTime < existing.endTime AND endTime > existing.startTime
 */
export async function checkBookingConflict(
  params: ConflictCheckParams,
  db: Pick<typeof prisma, "appointment" | "roomBed" | "user"> = prisma
): Promise<ConflictCheckResult> {
  const {
    branchId,
    therapistId,
    roomBedId,
    startTime,
    endTime,
    excludeAppointmentId,
    serviceRequiresAiCabin,
  } = params;

  if (startTime >= endTime) {
    return {
      hasConflict: true,
      reason: "Thời gian kết thúc phải diễn ra sau thời gian bắt đầu.",
    };
  }

  // 0. Validate room & therapist belong to branch and are operational
  const [roomBed, therapist] = await Promise.all([
    db.roomBed.findUnique({ where: { id: roomBedId } }),
    db.user.findUnique({ where: { id: therapistId } }),
  ]);

  if (!roomBed) {
    return {
      hasConflict: true,
      conflictType: "RESOURCE_MISMATCH",
      reason: "Không tìm thấy phòng / Cabin trị liệu đã chọn.",
    };
  }

  if (roomBed.branchId !== branchId) {
    return {
      hasConflict: true,
      conflictType: "RESOURCE_MISMATCH",
      reason: `Phòng/Cabin "${roomBed.name}" không thuộc chi nhánh đang đặt lịch. Vui lòng chọn phòng thuộc đúng cơ sở.`,
    };
  }

  if (roomBed.status === "MAINTENANCE") {
    return {
      hasConflict: true,
      conflictType: "RESOURCE_MISMATCH",
      reason: `Phòng/Cabin "${roomBed.name}" hiện đang bảo trì, không thể xếp lịch.`,
    };
  }

  if (serviceRequiresAiCabin && roomBed.type !== "AI_CABIN") {
    return {
      hasConflict: true,
      conflictType: "RESOURCE_MISMATCH",
      reason: `Liệu trình này yêu cầu thiết bị Cabin Từ Trường AI. Phòng "${roomBed.name}" không đáp ứng chuyên môn.`,
    };
  }

  if (!therapist || therapist.role !== "THERAPIST" || therapist.status === "LOCKED") {
    return {
      hasConflict: true,
      conflictType: "RESOURCE_MISMATCH",
      reason: "Chuyên viên Ngự Y không hợp lệ hoặc đang tạm nghỉ.",
    };
  }

  if (therapist.branchId && therapist.branchId !== branchId) {
    return {
      hasConflict: true,
      conflictType: "RESOURCE_MISMATCH",
      reason: `Chuyên viên "${therapist.name}" không trực thuộc chi nhánh đang đặt lịch.`,
    };
  }

  // 1. Check therapist & room overlaps in parallel
  const [therapistConflict, roomConflict] = await Promise.all([
    db.appointment.findFirst({
      where: {
        id: excludeAppointmentId ? { not: excludeAppointmentId } : undefined,
        therapistId,
        status: { in: ACTIVE_APPOINTMENT_STATUSES },
        AND: [{ startTime: { lt: endTime } }, { endTime: { gt: startTime } }],
      },
      include: {
        therapist: { select: { name: true } },
        roomBed: { select: { name: true } },
      },
    }),
    db.appointment.findFirst({
      where: {
        id: excludeAppointmentId ? { not: excludeAppointmentId } : undefined,
        roomBedId,
        status: { in: ACTIVE_APPOINTMENT_STATUSES },
        AND: [{ startTime: { lt: endTime } }, { endTime: { gt: startTime } }],
      },
      include: {
        therapist: { select: { name: true } },
        roomBed: { select: { name: true } },
      },
    }),
  ]);

  if (therapistConflict && roomConflict) {
    return {
      hasConflict: true,
      conflictType: "BOTH",
      reason: `Trùng cả Chuyên viên ${therapistConflict.therapist.name} (${formatTimeVN(therapistConflict.startTime)} - ${formatTimeVN(therapistConflict.endTime)}) và Phòng/Cabin ${roomConflict.roomBed.name}.`,
      conflictingAppointment: {
        id: therapistConflict.id,
        bookingCode: therapistConflict.bookingCode,
        startTime: therapistConflict.startTime,
        endTime: therapistConflict.endTime,
        therapistName: therapistConflict.therapist.name,
        roomName: roomConflict.roomBed.name,
      },
    };
  }

  if (therapistConflict) {
    return {
      hasConflict: true,
      conflictType: "THERAPIST",
      reason: `Chuyên viên Ngự Y ${therapistConflict.therapist.name} đã có ca trị liệu khác từ ${formatTimeVN(therapistConflict.startTime)} đến ${formatTimeVN(therapistConflict.endTime)}.`,
      conflictingAppointment: {
        id: therapistConflict.id,
        bookingCode: therapistConflict.bookingCode,
        startTime: therapistConflict.startTime,
        endTime: therapistConflict.endTime,
        therapistName: therapistConflict.therapist.name,
      },
    };
  }

  if (roomConflict) {
    return {
      hasConflict: true,
      conflictType: "ROOM",
      reason: `Phòng / Cabin ${roomConflict.roomBed.name} đã được xếp ca từ ${formatTimeVN(roomConflict.startTime)} đến ${formatTimeVN(roomConflict.endTime)}.`,
      conflictingAppointment: {
        id: roomConflict.id,
        bookingCode: roomConflict.bookingCode,
        startTime: roomConflict.startTime,
        endTime: roomConflict.endTime,
        roomName: roomConflict.roomBed.name,
      },
    };
  }

  return { hasConflict: false };
}
