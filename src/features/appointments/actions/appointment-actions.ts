"use server";

import crypto from "crypto";
import { prisma } from "@/shared/lib/prisma";
import { completeAppointmentTransaction } from "../model/complete-session";
import { safeRevalidatePath } from "@/shared/lib/safe-revalidate";
import { getCurrentSessionAction } from "@/features/auth/actions/auth-actions";
import { resolveBranch } from "@/shared/lib/resolve-branch";
import { checkBookingConflict } from "@/features/booking/model/conflict-engine";
import {
  getVNDateString,
  getVNWeekStart,
  isPastVNDateTime,
  shiftVNDateString,
} from "@/shared/lib/utils";

const STAFF_ROLES = ["SUPER_ADMIN", "BRANCH_MANAGER", "RECEPTIONIST", "THERAPIST"];
const DISPATCH_ROLES = ["SUPER_ADMIN", "BRANCH_MANAGER", "RECEPTIONIST"];
const VALID_STATUSES = ["PENDING", "CONFIRMED", "CHECKED_IN", "IN_PROGRESS", "COMPLETED", "CANCELLED"];

const APPOINTMENT_DISPATCH_INCLUDE = {
  branch: { select: { id: true, code: true, name: true } },
  customer: {
    include: {
      customerPackages: {
        where: { status: "ACTIVE", remainingSessions: { gt: 0 } },
        include: { service: true },
      },
    },
  },
  therapist: true,
  roomBed: {
    include: {
      branch: { select: { id: true, code: true, name: true } },
    },
  },
  service: {
    include: {
      consumables: { include: { product: true } },
    },
  },
  customerPackage: {
    include: { service: true },
  },
  invoice: true,
  commission: true,
};

export async function getAppointmentsAction(filters?: {
  branchId?: string;
  date?: string; // YYYY-MM-DD
  therapistId?: string;
  roomBedId?: string;
  includeCancelled?: boolean;
}) {
  try {
    const session = await getCurrentSessionAction();
    if (!session || !STAFF_ROLES.includes(session.role)) {
      return { success: false, error: "Unauthorized access: Vui lòng đăng nhập cán bộ quản trị." };
    }

    const whereClause: any = {};

    if (session.role !== "SUPER_ADMIN" && session.branchId) {
      whereClause.branchId = session.branchId;
    } else if (filters?.branchId && filters.branchId !== "ALL") {
      const matched = await resolveBranch(filters.branchId);
      whereClause.branchId = matched ? matched.id : filters.branchId;
    }

    if (filters?.therapistId) {
      whereClause.therapistId = filters.therapistId;
    }

    if (filters?.roomBedId) {
      whereClause.roomBedId = filters.roomBedId;
    }

    if (filters?.includeCancelled === false) {
      whereClause.status = { not: "CANCELLED" };
    }

    // Accurate Vietnam Timezone (UTC+7) boundary handling
    if (filters?.date) {
      const startOfDay = new Date(`${filters.date}T00:00:00+07:00`);
      const endOfDay = new Date(`${filters.date}T23:59:59.999+07:00`);
      whereClause.startTime = { gte: startOfDay, lte: endOfDay };
    }

    const appointments = await prisma.appointment.findMany({
      where: whereClause,
      include: APPOINTMENT_DISPATCH_INCLUDE,
      orderBy: { startTime: "asc" },
    });

    return { success: true, data: appointments };
  } catch (error: any) {
    console.error("Error fetching appointments:", error);
    return { success: false, error: error.message };
  }
}

export interface DaySummaryCount {
  total: number;
  active: number;
  inProgress: number;
}

export async function getDispatchBoardDataAction(params?: {
  branchId?: string;
  date?: string;
  viewMode?: "day" | "week";
}) {
  try {
    const session = await getCurrentSessionAction();
    if (!session || !STAFF_ROLES.includes(session.role)) {
      return { success: false, error: "Unauthorized access: Vui lòng đăng nhập cán bộ quản trị." };
    }

    let resolvedBranchId: string | undefined;
    if (session.role !== "SUPER_ADMIN" && session.branchId) {
      resolvedBranchId = session.branchId;
    } else if (params?.branchId && params.branchId !== "ALL") {
      const matched = await resolveBranch(params.branchId);
      resolvedBranchId = matched ? matched.id : params.branchId;
    }

    const targetDate = params?.date || getVNDateString();
    const viewMode = params?.viewMode === "week" ? "week" : "day";
    const weekStart = getVNWeekStart(targetDate);
    const weekEnd = shiftVNDateString(weekStart, 6);

    const rangeStartStr = viewMode === "week" ? weekStart : targetDate;
    const rangeEndStr = viewMode === "week" ? weekEnd : targetDate;

    const branchFilter = resolvedBranchId ? { branchId: resolvedBranchId } : {};
    const dateFilter = {
      startTime: {
        gte: new Date(`${rangeStartStr}T00:00:00+07:00`),
        lte: new Date(`${rangeEndStr}T23:59:59.999+07:00`),
      },
    };
    const weekRangeFilter = {
      startTime: {
        gte: new Date(`${weekStart}T00:00:00+07:00`),
        lte: new Date(`${weekEnd}T23:59:59.999+07:00`),
      },
    };

    const [
      appointments,
      weekSummaryRows,
      rooms,
      therapists,
      inProgressApts,
      branches,
      categories,
      nextScheduledApt,
      prevScheduledApt,
    ] = await Promise.all([
      prisma.appointment.findMany({
        where: { ...branchFilter, ...dateFilter },
        include: APPOINTMENT_DISPATCH_INCLUDE,
        orderBy: { startTime: "asc" },
      }),
      prisma.appointment.findMany({
        where: {
          ...branchFilter,
          ...weekRangeFilter,
          status: { not: "CANCELLED" },
        },
        select: { startTime: true, status: true },
      }),
      prisma.roomBed.findMany({
        where: {
          ...branchFilter,
          branch: { status: "ACTIVE" },
        },
        include: {
          branch: { select: { id: true, code: true, name: true } },
        },
        orderBy: [{ branch: { name: "asc" } }, { type: "asc" }, { code: "asc" }],
      }),
      prisma.user.findMany({
        where: {
          role: "THERAPIST",
          status: "ACTIVE",
          ...(resolvedBranchId
            ? { OR: [{ branchId: resolvedBranchId }, { branchId: null }] }
            : {}),
        },
        select: {
          id: true,
          name: true,
          specialty: true,
          avatar: true,
          branchId: true,
        },
        orderBy: { name: "asc" },
      }),
      prisma.appointment.findMany({
        where: { ...branchFilter, status: "IN_PROGRESS" },
        select: { id: true, roomBedId: true, startTime: true },
      }),
      prisma.branch.findMany({
        where: { status: "ACTIVE", ...(resolvedBranchId ? { id: resolvedBranchId } : {}) },
        orderBy: { createdAt: "asc" },
      }),
      prisma.serviceCategory.findMany({
        include: { services: true },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.appointment.findFirst({
        where: {
          ...branchFilter,
          status: { not: "CANCELLED" },
          startTime: { gt: new Date(`${targetDate}T23:59:59.999+07:00`) },
        },
        orderBy: { startTime: "asc" },
        select: { startTime: true },
      }),
      prisma.appointment.findFirst({
        where: {
          ...branchFilter,
          status: { not: "CANCELLED" },
          startTime: { lt: new Date(`${targetDate}T00:00:00+07:00`) },
        },
        orderBy: { startTime: "desc" },
        select: { startTime: true },
      }),
    ]);

    const dateCounts: Record<string, DaySummaryCount> = {};
    for (let i = 0; i < 7; i++) {
      dateCounts[shiftVNDateString(weekStart, i)] = {
        total: 0,
        active: 0,
        inProgress: 0,
      };
    }
    for (const row of weekSummaryRows) {
      const dStr = getVNDateString(row.startTime);
      const entry = dateCounts[dStr];
      if (!entry) continue;
      entry.total += 1;
      if (["PENDING", "CONFIRMED", "CHECKED_IN", "IN_PROGRESS"].includes(row.status)) {
        entry.active += 1;
      }
      if (row.status === "IN_PROGRESS") {
        entry.inProgress += 1;
      }
    }

    let nearestScheduledDate: string | null = null;
    if ((dateCounts[targetDate]?.total || 0) === 0) {
      if (nextScheduledApt) {
        nearestScheduledDate = getVNDateString(nextScheduledApt.startTime);
      } else if (prevScheduledApt) {
        nearestScheduledDate = getVNDateString(prevScheduledApt.startTime);
      }
    }

    const activeInProgressRoomIds = Array.from(
      new Set(inProgressApts.map((a) => a.roomBedId))
    );

    return {
      success: true,
      data: {
        appointments,
        rooms,
        therapists,
        activeInProgressRoomIds,
        activeInProgressCount: inProgressApts.length,
        branches,
        categories,
        dateCounts,
        nearestScheduledDate,
      },
    };
  } catch (error: any) {
    console.error("getDispatchBoardDataAction error:", error);
    return { success: false, error: error.message };
  }
}

export async function getAppointmentDetailAction(id: string) {
  try {
    const session = await getCurrentSessionAction();
    if (!session || !STAFF_ROLES.includes(session.role)) {
      return { success: false, error: "Unauthorized access." };
    }

    const appointment = await prisma.appointment.findUnique({
      where: { id },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        customer: {
          include: { customerPackages: { include: { service: true } } },
        },
        therapist: true,
        roomBed: true,
        service: {
          include: {
            consumables: { include: { product: true } },
          },
        },
        customerPackage: true,
        invoice: true,
        commission: true,
      },
    });

    if (!appointment) {
      return { success: false, error: "Không tìm thấy lịch hẹn" };
    }

    if (session.role !== "SUPER_ADMIN" && session.branchId && appointment.branchId !== session.branchId) {
      return { success: false, error: "Bạn không có quyền truy cập lịch hẹn của cơ sở khác." };
    }

    return { success: true, data: appointment };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function updateAppointmentStatusAction(
  appointmentId: string,
  newStatus: string,
  extraData?: {
    healthNotes?: string;
    postSessionFeedback?: string;
    rating?: number;
    paymentMethod?: "CASH" | "BANK_TRANSFER" | "CARD" | "PACKAGE_REDEMPTION";
  }
) {
  try {
    const session = await getCurrentSessionAction();
    if (!session || !STAFF_ROLES.includes(session.role)) {
      return { success: false, error: "Unauthorized: Quyền truy cập bị từ chối." };
    }

    if (!VALID_STATUSES.includes(newStatus)) {
      return { success: false, error: "Trạng thái ca trị liệu không hợp lệ." };
    }

    const currentApt = await prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: { roomBed: true },
    });

    if (!currentApt) {
      return { success: false, error: "Lịch hẹn không tồn tại" };
    }

    // Branch ownership check for non-SUPER_ADMIN staff
    if (session.role !== "SUPER_ADMIN" && session.branchId && currentApt.branchId !== session.branchId) {
      return { success: false, error: "Bạn chỉ được điều phối ca trị liệu tại chi nhánh mình phụ trách." };
    }

    // Role-based ownership check: Therapist can only modify their own sessions
    if (session.role === "THERAPIST" && currentApt.therapistId !== session.userId) {
      return { success: false, error: "Bạn chỉ được cập nhật ca trị liệu do chính mình phụ trách." };
    }

    if (currentApt.status === "COMPLETED" || currentApt.status === "CANCELLED") {
      return {
        success: false,
        error: "Không thể thay đổi trạng thái ca trị liệu đã hoàn tất hoặc đã hủy.",
      };
    }

    if (newStatus === "COMPLETED") {
      const result = await completeAppointmentTransaction({
        appointmentId,
        healthNotesUpdate: extraData?.healthNotes,
        postSessionFeedback: extraData?.postSessionFeedback,
        rating: extraData?.rating,
        paymentMethod: extraData?.paymentMethod,
      });

      safeRevalidatePath("/admin/appointments");
      safeRevalidatePath("/admin/dashboard");
      safeRevalidatePath("/admin/customers");
      safeRevalidatePath("/admin/pos");
      return { success: true, data: result };
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (newStatus === "IN_PROGRESS") {
        if (currentApt.roomBed.status === "MAINTENANCE") {
          throw new Error(`Phòng/Cabin ${currentApt.roomBed.name} đang bảo trì, không thể bắt đầu ca.`);
        }
        const concurrentInRoom = await tx.appointment.findFirst({
          where: {
            roomBedId: currentApt.roomBedId,
            id: { not: appointmentId },
            status: "IN_PROGRESS",
          },
          include: { customer: { select: { name: true } } },
        });
        if (concurrentInRoom) {
          throw new Error(
            `Phòng/Cabin ${currentApt.roomBed.name} đang phục vụ ca của ${concurrentInRoom.customer.name}. Vui lòng hoàn tất ca đó hoặc chuyển phòng khác.`
          );
        }
      }

      const nextApt = await tx.appointment.update({
        where: { id: appointmentId },
        data: {
          status: newStatus,
          healthNotes: extraData?.healthNotes
            ? `${currentApt.healthNotes || ""}\n${extraData.healthNotes}`.trim()
            : currentApt.healthNotes,
        },
      });

      // Sync room bed status safely
      if (newStatus === "IN_PROGRESS") {
        await tx.roomBed.update({
          where: { id: currentApt.roomBedId },
          data: { status: "OCCUPIED" },
        });
      } else if (currentApt.status === "IN_PROGRESS" && currentApt.roomBed.status !== "MAINTENANCE") {
        const otherInProgress = await tx.appointment.count({
          where: {
            roomBedId: currentApt.roomBedId,
            id: { not: appointmentId },
            status: "IN_PROGRESS",
          },
        });
        if (otherInProgress === 0) {
          await tx.roomBed.update({
            where: { id: currentApt.roomBedId },
            data: { status: "AVAILABLE" },
          });
        }
      }

      return nextApt;
    });

    safeRevalidatePath("/admin/appointments");
    safeRevalidatePath("/admin/dashboard");
    safeRevalidatePath("/admin/pos");
    return { success: true, data: updated };
  } catch (error: any) {
    console.error("Status update error:", error);
    return { success: false, error: error.message };
  }
}

export async function rescheduleOrReassignAppointmentAction(params: {
  appointmentId: string;
  startTime?: string; // ISO string
  roomBedId?: string;
  therapistId?: string;
}) {
  try {
    const session = await getCurrentSessionAction();
    if (!session || !DISPATCH_ROLES.includes(session.role)) {
      return { success: false, error: "Chỉ Quản lý hoặc Lễ tân mới có quyền điều phối lại phòng / KTV / giờ." };
    }

    const currentApt = await prisma.appointment.findUnique({
      where: { id: params.appointmentId },
      include: { service: true, roomBed: true },
    });

    if (!currentApt) {
      return { success: false, error: "Không tìm thấy lịch hẹn cần điều phối." };
    }

    if (session.role !== "SUPER_ADMIN" && session.branchId && currentApt.branchId !== session.branchId) {
      return { success: false, error: "Bạn không có quyền điều phối lịch hẹn của chi nhánh khác." };
    }

    if (currentApt.status === "COMPLETED" || currentApt.status === "CANCELLED") {
      return { success: false, error: "Không thể điều phối lại ca đã hoàn tất hoặc đã hủy." };
    }

    const durationMs =
      (currentApt.service?.durationMinutes || 0) > 0
        ? currentApt.service.durationMinutes * 60 * 1000
        : currentApt.endTime.getTime() - currentApt.startTime.getTime();

    const nextStart = params.startTime ? new Date(params.startTime) : currentApt.startTime;
    if (isNaN(nextStart.getTime())) {
      return { success: false, error: "Thời gian điều phối mới không hợp lệ." };
    }
    const isTimeChanged = Math.abs(nextStart.getTime() - currentApt.startTime.getTime()) >= 60_000;
    if (isTimeChanged && isPastVNDateTime(nextStart)) {
      return {
        success: false,
        error: "Không thể dời lịch hẹn sang khung giờ đã qua. Vui lòng chọn thời gian từ hiện tại trở đi.",
      };
    }
    const nextEnd = new Date(nextStart.getTime() + durationMs);
    const nextRoomId = params.roomBedId || currentApt.roomBedId;
    const nextTherapistId = params.therapistId || currentApt.therapistId;

    const updated = await prisma.$transaction(async (tx) => {
      const conflict = await checkBookingConflict(
        {
          branchId: currentApt.branchId,
          therapistId: nextTherapistId,
          roomBedId: nextRoomId,
          startTime: nextStart,
          endTime: nextEnd,
          excludeAppointmentId: currentApt.id,
          serviceRequiresAiCabin: currentApt.service?.requiresAiCabin,
        },
        tx
      );

      if (conflict.hasConflict) {
        throw new Error(conflict.reason || "Tài nguyên hoặc khung giờ mới đang bị trùng.");
      }

      if (currentApt.status === "IN_PROGRESS" && nextRoomId !== currentApt.roomBedId) {
        const concurrentInNewRoom = await tx.appointment.count({
          where: {
            roomBedId: nextRoomId,
            id: { not: currentApt.id },
            status: "IN_PROGRESS",
          },
        });
        if (concurrentInNewRoom > 0) {
          throw new Error("Phòng/Cabin đích đang có ca khác đang trị liệu.");
        }
      }

      const saved = await tx.appointment.update({
        where: { id: currentApt.id },
        data: {
          startTime: nextStart,
          endTime: nextEnd,
          roomBedId: nextRoomId,
          therapistId: nextTherapistId,
        },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          customer: true,
          therapist: true,
          roomBed: true,
          service: true,
        },
      });

      if (currentApt.status === "IN_PROGRESS" && nextRoomId !== currentApt.roomBedId) {
        if (currentApt.roomBed.status !== "MAINTENANCE") {
          const otherOld = await tx.appointment.count({
            where: {
              roomBedId: currentApt.roomBedId,
              id: { not: currentApt.id },
              status: "IN_PROGRESS",
            },
          });
          if (otherOld === 0) {
            await tx.roomBed.update({
              where: { id: currentApt.roomBedId },
              data: { status: "AVAILABLE" },
            });
          }
        }
        await tx.roomBed.update({
          where: { id: nextRoomId },
          data: { status: "OCCUPIED" },
        });
      }

      return saved;
    });

    safeRevalidatePath("/admin/appointments");
    safeRevalidatePath("/admin/dashboard");
    safeRevalidatePath("/admin/pos");

    return { success: true, data: updated };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function updateAppointmentHealthNotesAction(
  appointmentId: string,
  healthNotes: string
) {
  try {
    const session = await getCurrentSessionAction();
    if (!session || !STAFF_ROLES.includes(session.role)) {
      return { success: false, error: "Unauthorized access." };
    }

    const currentApt = await prisma.appointment.findUnique({
      where: { id: appointmentId },
    });
    if (!currentApt) {
      return { success: false, error: "Không tìm thấy ca trị liệu." };
    }

    if (session.role !== "SUPER_ADMIN" && session.branchId && currentApt.branchId !== session.branchId) {
      return { success: false, error: "Bạn không có quyền cập nhật hồ sơ của cơ sở khác." };
    }

    if (session.role === "THERAPIST" && currentApt.therapistId !== session.userId) {
      return { success: false, error: "Bạn chỉ được cập nhật ca trị liệu do chính mình phụ trách." };
    }

    const updated = await prisma.appointment.update({
      where: { id: appointmentId },
      data: { healthNotes: healthNotes.trim() },
    });

    safeRevalidatePath("/admin/appointments");
    safeRevalidatePath("/admin/customers");

    return { success: true, data: updated };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function linkPackageToAppointmentAction(
  appointmentId: string,
  customerPackageId: string | null
) {
  try {
    const session = await getCurrentSessionAction();
    if (!session || !DISPATCH_ROLES.includes(session.role)) {
      return { success: false, error: "Unauthorized access: Vui lòng đăng nhập quản trị/lễ tân." };
    }

    const apt = await prisma.appointment.findUnique({
      where: { id: appointmentId },
    });
    if (!apt) {
      return { success: false, error: "Không tìm thấy ca trị liệu." };
    }

    if (session.role !== "SUPER_ADMIN" && session.branchId && apt.branchId !== session.branchId) {
      return { success: false, error: "Bạn không có quyền thao tác lịch hẹn của cơ sở khác." };
    }

    if (apt.status === "COMPLETED" || apt.status === "CANCELLED") {
      return { success: false, error: "Không thể thay đổi liên kết thẻ cho ca đã hoàn tất hoặc đã hủy." };
    }

    if (customerPackageId !== null) {
      const pkg = await prisma.customerPackage.findUnique({
        where: { id: customerPackageId },
        include: { service: true },
      });
      if (!pkg || pkg.customerId !== apt.customerId) {
        return { success: false, error: "Thẻ liệu trình không thuộc về khách hàng này." };
      }
      if (pkg.status !== "ACTIVE" || pkg.remainingSessions <= 0) {
        return { success: false, error: "Thẻ liệu trình đã hết buổi hoặc không còn hiệu lực." };
      }
      if (pkg.serviceId !== apt.serviceId) {
        return {
          success: false,
          error: `Thẻ ${pkg.code} chỉ áp dụng cho "${pkg.service.name}", không khớp dịch vụ của ca này.`,
        };
      }
    }

    const updated = await prisma.appointment.update({
      where: { id: appointmentId },
      data: { customerPackageId },
      include: {
        customerPackage: { include: { service: true } },
        service: true,
      },
    });

    safeRevalidatePath("/admin/appointments");
    safeRevalidatePath("/admin/pos");
    return { success: true, data: updated };
  } catch (error: any) {
    console.error("linkPackageToAppointmentAction error:", error);
    return { success: false, error: error.message };
  }
}

export async function registerPackageAndLinkAction(params: {
  appointmentId: string;
  customerId: string;
  serviceId: string;
  branchId: string;
  paymentMethod: "CASH" | "BANK_TRANSFER" | "CARD";
  discountAmount?: number;
}) {
  try {
    const session = await getCurrentSessionAction();
    if (!session || !DISPATCH_ROLES.includes(session.role)) {
      return { success: false, error: "Unauthorized access: Bạn không có quyền đăng ký gói liệu trình." };
    }

    const apt = await prisma.appointment.findUnique({
      where: { id: params.appointmentId },
    });
    if (!apt) {
      return { success: false, error: "Không tìm thấy ca trị liệu." };
    }

    if (session.role !== "SUPER_ADMIN" && session.branchId && apt.branchId !== session.branchId) {
      return { success: false, error: "Bạn không có quyền đăng ký gói cho ca ở chi nhánh khác." };
    }

    if (apt.status === "COMPLETED" || apt.status === "CANCELLED") {
      return { success: false, error: "Không thể gán gói cho ca đã hoàn tất hoặc đã hủy." };
    }

    const service = await prisma.service.findUnique({
      where: { id: params.serviceId },
    });
    if (!service || !service.packagePrice) {
      return { success: false, error: "Dịch vụ này không có biểu phí gói liệu trình dài hạn." };
    }

    const customer = await prisma.user.findUnique({
      where: { id: params.customerId },
    });
    if (!customer) {
      return { success: false, error: "Không tìm thấy hồ sơ thượng khách." };
    }

    const totalSessions = service.packageSessions || 16;
    const basePrice = service.packagePrice;
    const discount = Math.min(basePrice, Math.max(0, params.discountAmount || 0));
    const finalAmount = Math.max(0, basePrice - discount);

    const expiryDate = new Date();
    expiryDate.setFullYear(expiryDate.getFullYear() + 1);

    const entropy = crypto.randomBytes(2).toString("hex").toUpperCase();
    const pkgCode = `PKG-${Date.now().toString().slice(-6)}-${entropy}`;
    const invoiceNumber = `INV-${Date.now().toString().slice(-6)}-${entropy}`;

    const matchedBranch = await resolveBranch(params.branchId);
    const resolvedBranchId = matchedBranch?.id || params.branchId;

    const transactionResult = await prisma.$transaction(async (tx) => {
      // 1. Create CustomerPackage
      const createdPackage = await tx.customerPackage.create({
        data: {
          code: pkgCode,
          customerId: customer.id,
          serviceId: service.id,
          totalSessions,
          usedSessions: 0,
          remainingSessions: totalSessions,
          expiryDate,
          status: "ACTIVE",
        },
        include: { service: true },
      });

      // 2. Link directly to the current appointment
      const updatedAppointment = await tx.appointment.update({
        where: { id: params.appointmentId },
        data: { customerPackageId: createdPackage.id },
        include: {
          customerPackage: { include: { service: true } },
          service: true,
          customer: true,
          therapist: true,
          roomBed: true,
        },
      });

      // 3. Create Package Purchase Invoice
      const createdInvoice = await tx.invoice.create({
        data: {
          invoiceNumber,
          branchId: resolvedBranchId,
          customerId: customer.id,
          totalAmount: basePrice,
          discountAmount: discount,
          finalAmount,
          paymentMethod: params.paymentMethod,
          status: "PAID",
        },
      });

      // 4. Reward loyalty points
      await tx.user.update({
        where: { id: customer.id },
        data: { loyaltyPoints: { increment: 200 } },
      });

      return {
        package: createdPackage,
        appointment: updatedAppointment,
        invoice: createdInvoice,
      };
    });

    safeRevalidatePath("/admin/appointments");
    safeRevalidatePath("/admin/customers");
    safeRevalidatePath("/admin/pos");
    safeRevalidatePath("/admin/dashboard");

    return { success: true, data: transactionResult };
  } catch (error: any) {
    console.error("registerPackageAndLinkAction error:", error);
    return { success: false, error: error.message };
  }
}
