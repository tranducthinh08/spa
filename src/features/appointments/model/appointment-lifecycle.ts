import { Prisma } from "@prisma/client";
import { prisma } from "@/shared/lib/prisma";

/**
 * Deletes a PENDING_PAYMENT CustomerPackage when no appointments remain linked to it.
 */
export async function cleanupPendingPackageIfOrphaned(
  tx: Prisma.TransactionClient,
  packageId: string | null | undefined,
  excludeAppointmentId?: string
) {
  if (!packageId) return;

  const pkg = await tx.customerPackage.findUnique({
    where: { id: packageId },
    select: { id: true, status: true },
  });
  if (!pkg || pkg.status !== "PENDING_PAYMENT") return;

  const otherRefs = await tx.appointment.count({
    where: {
      customerPackageId: packageId,
      ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
    },
  });
  if (otherRefs === 0) {
    await tx.customerPackage.delete({
      where: { id: packageId },
    });
  }
}

export async function transitionAppointmentStatusTransaction(params: {
  appointmentId: string;
  newStatus: string;
  healthNotes?: string;
}) {
  const { appointmentId, newStatus, healthNotes } = params;

  return await prisma.$transaction(async (tx) => {
    const currentApt = await tx.appointment.findUnique({
      where: { id: appointmentId },
      include: { roomBed: true },
    });

    if (!currentApt) {
      throw new Error("Lịch hẹn không tồn tại");
    }

    if (currentApt.status === "COMPLETED" || currentApt.status === "CANCELLED") {
      throw new Error("Không thể thay đổi trạng thái ca trị liệu đã hoàn tất hoặc đã hủy.");
    }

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
        ...(newStatus === "CANCELLED" ? { customerPackageId: null } : {}),
        healthNotes: healthNotes
          ? `${currentApt.healthNotes || ""}\n${healthNotes}`.trim()
          : currentApt.healthNotes,
      },
    });

    if (newStatus === "CANCELLED" && currentApt.customerPackageId) {
      await cleanupPendingPackageIfOrphaned(tx, currentApt.customerPackageId, appointmentId);
    }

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
}

export async function linkPackageToAppointmentTransaction(
  appointmentId: string,
  customerPackageId: string | null
) {
  return await prisma.$transaction(async (tx) => {
    const apt = await tx.appointment.findUnique({
      where: { id: appointmentId },
    });
    if (!apt) {
      throw new Error("Không tìm thấy ca trị liệu.");
    }

    if (apt.status === "COMPLETED" || apt.status === "CANCELLED") {
      throw new Error("Không thể thay đổi liên kết thẻ cho ca đã hoàn tất hoặc đã hủy.");
    }

    if (customerPackageId !== null) {
      const pkg = await tx.customerPackage.findUnique({
        where: { id: customerPackageId },
        include: { service: true },
      });
      if (!pkg || pkg.customerId !== apt.customerId) {
        throw new Error("Thẻ liệu trình không thuộc về khách hàng này.");
      }
      if (
        pkg.status !== "ACTIVE" ||
        pkg.remainingSessions <= 0 ||
        pkg.expiryDate <= new Date()
      ) {
        throw new Error("Thẻ liệu trình đã hết buổi hoặc không còn hiệu lực.");
      }
      if (pkg.serviceId !== apt.serviceId) {
        throw new Error(
          `Thẻ ${pkg.code} chỉ áp dụng cho "${pkg.service.name}", không khớp dịch vụ của ca này.`
        );
      }
    }

    const previousPackageId = apt.customerPackageId;

    const updated = await tx.appointment.update({
      where: { id: appointmentId },
      data: { customerPackageId },
      include: {
        customerPackage: { include: { service: true } },
        service: true,
      },
    });

    if (previousPackageId && previousPackageId !== customerPackageId) {
      await cleanupPendingPackageIfOrphaned(tx, previousPackageId, appointmentId);
    }

    return updated;
  });
}
