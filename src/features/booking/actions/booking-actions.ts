"use server";

import crypto from "crypto";
import { prisma } from "@/shared/lib/prisma";
import { safeRevalidatePath } from "@/shared/lib/safe-revalidate";
import { resolveBranch } from "@/shared/lib/resolve-branch";
import { getCurrentSessionAction } from "@/features/auth/actions/auth-actions";
import { getVNDateString, isPastVNDateTime } from "@/shared/lib/utils";
import {
  ACTIVE_APPOINTMENT_STATUSES,
  checkBookingConflict,
} from "../model/conflict-engine";

const STAFF_ROLES = ["SUPER_ADMIN", "BRANCH_MANAGER", "RECEPTIONIST", "THERAPIST"];

export interface CreateBookingInput {
  branchId: string;
  serviceId: string;
  therapistId: string;
  roomBedId: string;
  startTime: string; // ISO String
  endTime: string;   // ISO String
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  customerPackageId?: string;
  purchasePackage?: boolean;
  healthNotes?: string;
}

export async function createBookingAction(input: CreateBookingInput) {
  try {
    const startTime = new Date(input.startTime);
    const endTime = new Date(input.endTime);

    if (isNaN(startTime.getTime()) || isNaN(endTime.getTime())) {
      return { success: false, error: "Thời gian đặt lịch không hợp lệ." };
    }

    if (startTime >= endTime) {
      return { success: false, error: "Thời gian kết thúc phải diễn ra sau thời gian bắt đầu." };
    }

    if (isPastVNDateTime(startTime)) {
      return {
        success: false,
        error: "Không thể đặt lịch cho khung giờ đã qua. Vui lòng chọn thời gian từ hiện tại trở đi.",
      };
    }

    const cleanPhone = input.customerPhone?.trim();
    const cleanName = input.customerName?.trim();
    if (!cleanPhone || !cleanName) {
      return { success: false, error: "Vui lòng nhập họ tên và số điện thoại liên hệ." };
    }

    const matchedBranch = await resolveBranch(input.branchId);
    const resolvedBranchId = matchedBranch?.id || input.branchId;

    // Atomic transaction preventing race conditions (TOCTOU overbooking)
    const { appointment, purchasedPkgInfo } = await prisma.$transaction(async (tx) => {
      if (input.purchasePackage && input.customerPackageId) {
        throw new Error("Không thể vừa mua thẻ mới vừa dùng thẻ có sẵn trong cùng một yêu cầu.");
      }

      const [branch, service] = await Promise.all([
        tx.branch.findUnique({ where: { id: resolvedBranchId } }),
        tx.service.findUnique({ where: { id: input.serviceId } }),
      ]);

      if (!branch || branch.status !== "ACTIVE") {
        throw new Error("Chi nhánh đã chọn không tồn tại hoặc đang tạm dừng hoạt động.");
      }

      if (!service) {
        throw new Error("Dịch vụ trị liệu đã chọn không tồn tại.");
      }

      // 1. Validate branch consistency, maintenance, AI cabin & overlap within transaction lock
      const conflict = await checkBookingConflict(
        {
          branchId: branch.id,
          therapistId: input.therapistId,
          roomBedId: input.roomBedId,
          startTime,
          endTime,
          serviceRequiresAiCabin: service.requiresAiCabin,
        },
        tx
      );

      if (conflict.hasConflict) {
        throw new Error(conflict.reason || "Khung giờ hoặc tài nguyên đã có lịch trùng.");
      }

      // 2. Find or create Customer (never attach customer bookings onto internal staff accounts)
      const existingByContact = await tx.user.findFirst({
        where: {
          OR: [{ phone: cleanPhone }, { email: input.customerEmail?.trim() || "__none__" }],
        },
      });

      if (existingByContact && existingByContact.role !== "CUSTOMER") {
        throw new Error(
          "Số điện thoại hoặc email này thuộc tài khoản nhân sự nội bộ, vui lòng dùng thông tin liên hệ của khách hàng."
        );
      }

      const guestEntropy = crypto.randomBytes(2).toString("hex");
      const customer =
        existingByContact ||
        (await tx.user.create({
          data: {
            name: cleanName,
            phone: cleanPhone,
            email:
              input.customerEmail?.trim() ||
              `guest.${Date.now()}.${guestEntropy}@plumeria.vn`,
            role: "CUSTOMER",
            membershipTier: "SILVER",
            healthNotes: input.healthNotes?.trim() || null,
          },
        }));

      // 3. Resolve customer package: purchase new PENDING_PAYMENT package or validate existing ACTIVE package
      let resolvedCustomerPackageId: string | null = null;
      let purchasedPkgInfo: {
        code: string;
        totalSessions: number;
        packagePrice: number;
      } | null = null;

      if (input.purchasePackage) {
        if (!service.packagePrice || service.packagePrice <= 0) {
          throw new Error("Dịch vụ này chưa hỗ trợ đăng ký theo gói liệu trình.");
        }

        const totalSessions = service.packageSessions || 10;
        const expiryDate = new Date();
        expiryDate.setFullYear(expiryDate.getFullYear() + 1);
        const pkgEntropy = crypto.randomBytes(2).toString("hex").toUpperCase();
        const pkgCode = `PKG-${Date.now().toString().slice(-6)}-${pkgEntropy}`;

        const createdPkg = await tx.customerPackage.create({
          data: {
            code: pkgCode,
            customerId: customer.id,
            serviceId: service.id,
            totalSessions,
            usedSessions: 0,
            remainingSessions: totalSessions,
            expiryDate,
            status: "PENDING_PAYMENT",
          },
        });

        resolvedCustomerPackageId = createdPkg.id;
        purchasedPkgInfo = {
          code: createdPkg.code,
          totalSessions: createdPkg.totalSessions,
          packagePrice: service.packagePrice,
        };
      } else if (input.customerPackageId) {
        const pkg = await tx.customerPackage.findUnique({
          where: { id: input.customerPackageId },
        });
        if (!pkg || pkg.customerId !== customer.id) {
          throw new Error("Thẻ liệu trình không thuộc về khách hàng này.");
        }
        if (
          pkg.status !== "ACTIVE" ||
          pkg.remainingSessions <= 0 ||
          pkg.expiryDate <= new Date()
        ) {
          throw new Error("Thẻ liệu trình đã hết buổi hoặc không còn hiệu lực.");
        }
        if (pkg.serviceId !== service.id) {
          throw new Error("Thẻ liệu trình không áp dụng cho dịch vụ đã chọn.");
        }
        resolvedCustomerPackageId = input.customerPackageId;
      }

      // 4. Generate high-entropy Booking Code in Vietnam date (YYYYMMDD)
      const dateStr = getVNDateString(startTime).replace(/-/g, "");
      const randomSuffix = Math.floor(100000 + Math.random() * 900000);
      const bookingCode = `PLM-${dateStr}-${randomSuffix}`;

      // 5. Insert Appointment
      const createdAppointment = await tx.appointment.create({
        data: {
          bookingCode,
          branchId: branch.id,
          customerId: customer.id,
          therapistId: input.therapistId,
          roomBedId: input.roomBedId,
          serviceId: service.id,
          customerPackageId: resolvedCustomerPackageId,
          startTime,
          endTime,
          status: "CONFIRMED",
          healthNotes: input.healthNotes?.trim() || customer.healthNotes,
        },
        include: {
          branch: true,
          service: true,
          therapist: true,
          roomBed: true,
          customer: true,
        },
      });

      return { appointment: createdAppointment, purchasedPkgInfo };
    });

    safeRevalidatePath("/admin/appointments");
    safeRevalidatePath("/admin/dashboard");
    if (purchasedPkgInfo) {
      safeRevalidatePath("/admin/pos");
    }

    return {
      success: true,
      data: {
        id: appointment.id,
        bookingCode: appointment.bookingCode,
        branchName: appointment.branch.name,
        serviceName: appointment.service.name,
        therapistName: appointment.therapist.name,
        roomName: appointment.roomBed.name,
        startTime: appointment.startTime,
        endTime: appointment.endTime,
        ...(purchasedPkgInfo
          ? {
              purchasedPackageCode: purchasedPkgInfo.code,
              packageSessions: purchasedPkgInfo.totalSessions,
              packagePrice: purchasedPkgInfo.packagePrice,
            }
          : {}),
      },
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function getBookingWizardDataAction(
  branchId?: string,
  customerPhone?: string,
  options?: { respectSessionBranch?: boolean }
) {
  try {
    const session = await getCurrentSessionAction().catch(() => null);
    let targetBranchParam = branchId;
    if (
      options?.respectSessionBranch !== false &&
      session &&
      session.role !== "SUPER_ADMIN" &&
      session.role !== "CUSTOMER" &&
      session.branchId
    ) {
      targetBranchParam = session.branchId;
    }
    const isAll = !targetBranchParam || targetBranchParam === "ALL";
    const matchedBranch = await resolveBranch(targetBranchParam);
    const resolvedBranchId = matchedBranch?.id;

    // Stage 1: Fetch branches & service categories in parallel
    const [branches, categories] = await Promise.all([
      prisma.branch.findMany({
        where: { status: "ACTIVE" },
        orderBy: { createdAt: "asc" },
      }),
      prisma.serviceCategory.findMany({
        include: { services: true },
        orderBy: { sortOrder: "asc" },
      }),
    ]);

    // Stage 2: Fetch rooms, therapists, and customer packages in parallel
    const [rooms, therapists, customerPackages] = await Promise.all([
      isAll
        ? prisma.roomBed.findMany({
            where: { branch: { status: "ACTIVE" } },
            include: { branch: true },
            orderBy: [{ branch: { name: "asc" } }, { type: "asc" }, { code: "asc" }],
          })
        : resolvedBranchId
        ? prisma.roomBed.findMany({
            where: { branchId: resolvedBranchId },
            include: { branch: true },
            orderBy: [{ type: "asc" }, { code: "asc" }],
          })
        : [],
      prisma.user.findMany({
        where: {
          role: "THERAPIST",
          status: "ACTIVE",
          ...(isAll
            ? {}
            : resolvedBranchId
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
      customerPhone && session && STAFF_ROLES.includes(session.role)
        ? prisma.user
            .findFirst({
              where: { phone: customerPhone.trim(), role: "CUSTOMER" },
              include: {
                customerPackages: {
                  where: {
                    status: "ACTIVE",
                    remainingSessions: { gt: 0 },
                    expiryDate: { gt: new Date() },
                  },
                  include: { service: true },
                },
              },
            })
            .then((c) => c?.customerPackages || [])
        : Promise.resolve([]),
    ]);

    return {
      success: true,
      data: {
        branches,
        categories,
        rooms,
        therapists,
        customerPackages,
      },
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function getBookingInitialCustomerAction(params: {
  customerPhone?: string;
  packageId?: string;
}) {
  try {
    // Only authenticated internal staff may pre-load customer medical notes & profile via URL
    const session = await getCurrentSessionAction().catch(() => null);
    if (!session || !STAFF_ROLES.includes(session.role)) {
      return { success: true, data: null };
    }

    if (params.packageId) {
      const pkg = await prisma.customerPackage.findUnique({
        where: { id: params.packageId },
        include: {
          customer: {
            include: {
              customerPackages: {
                where: { status: "ACTIVE", remainingSessions: { gt: 0 } },
                include: { service: true },
              },
            },
          },
        },
      });
      if (pkg?.customer && pkg.customer.role === "CUSTOMER") {
        return {
          success: true,
          data: {
            name: pkg.customer.name,
            phone: pkg.customer.phone,
            healthNotes: pkg.customer.healthNotes || "",
            customerPackages: pkg.customer.customerPackages,
          },
        };
      }
    }

    if (params.customerPhone?.trim()) {
      const customer = await prisma.user.findFirst({
        where: { phone: params.customerPhone.trim(), role: "CUSTOMER" },
        include: {
          customerPackages: {
            where: { status: "ACTIVE", remainingSessions: { gt: 0 } },
            include: { service: true },
          },
        },
      });
      if (customer) {
        return {
          success: true,
          data: {
            name: customer.name,
            phone: customer.phone,
            healthNotes: customer.healthNotes || "",
            customerPackages: customer.customerPackages,
          },
        };
      }
    }

    return { success: true, data: null };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function lookupCustomerPackagesAction(phone: string) {
  try {
    const cleanPhone = phone.trim();
    if (!cleanPhone) {
      return { success: false, error: "Vui lòng nhập số điện thoại." };
    }

    const session = await getCurrentSessionAction().catch(() => null);
    const isStaff = Boolean(session && STAFF_ROLES.includes(session.role));

    const customer = await prisma.user.findFirst({
      where: { phone: cleanPhone, role: "CUSTOMER" },
      select: {
        id: true,
        name: true,
        phone: true,
        membershipTier: true,
        healthNotes: true,
        customerPackages: {
          where: {
            status: "ACTIVE",
            remainingSessions: { gt: 0 },
            expiryDate: { gt: new Date() },
          },
          include: { service: true },
          orderBy: { expiryDate: "asc" },
        },
      },
    });

    if (!customer) {
      return {
        success: true,
        data: { customer: null, packages: [] },
      };
    }

    // Never leak private medical healthNotes or full customer identity to unauthenticated public callers
    return {
      success: true,
      data: {
        customer: isStaff
          ? {
              id: customer.id,
              name: customer.name,
              phone: customer.phone,
              membershipTier: customer.membershipTier,
              healthNotes: customer.healthNotes,
            }
          : null,
        packages: customer.customerPackages.map((pkg) => ({
          id: pkg.id,
          code: pkg.code,
          serviceId: pkg.serviceId,
          totalSessions: pkg.totalSessions,
          usedSessions: pkg.usedSessions,
          remainingSessions: pkg.remainingSessions,
          service: pkg.service
            ? {
                id: pkg.service.id,
                name: pkg.service.name,
                requiresAiCabin: pkg.service.requiresAiCabin,
              }
            : null,
        })),
      },
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function getBusySlotsForDateAction(params: {
  date: string; // YYYY-MM-DD
  therapistId?: string;
  roomBedId?: string;
  excludeAppointmentId?: string;
}) {
  try {
    if (!params.date || (!params.therapistId && !params.roomBedId)) {
      return { success: true, data: { therapistBusy: [], roomBusy: [] } };
    }

    const startOfDay = new Date(`${params.date}T00:00:00+07:00`);
    const endOfDay = new Date(`${params.date}T23:59:59.999+07:00`);

    const [therapistBusy, roomBusy] = await Promise.all([
      params.therapistId
        ? prisma.appointment.findMany({
            where: {
              id: params.excludeAppointmentId ? { not: params.excludeAppointmentId } : undefined,
              therapistId: params.therapistId,
              status: { in: ACTIVE_APPOINTMENT_STATUSES },
              AND: [{ startTime: { lt: endOfDay } }, { endTime: { gt: startOfDay } }],
            },
            select: { startTime: true, endTime: true },
          })
        : Promise.resolve([]),
      params.roomBedId
        ? prisma.appointment.findMany({
            where: {
              id: params.excludeAppointmentId ? { not: params.excludeAppointmentId } : undefined,
              roomBedId: params.roomBedId,
              status: { in: ACTIVE_APPOINTMENT_STATUSES },
              AND: [{ startTime: { lt: endOfDay } }, { endTime: { gt: startOfDay } }],
            },
            select: { startTime: true, endTime: true },
          })
        : Promise.resolve([]),
    ]);

    return {
      success: true,
      data: { therapistBusy, roomBusy },
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}
