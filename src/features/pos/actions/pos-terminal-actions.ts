"use server";

import crypto from "crypto";
import { prisma } from "@/shared/lib/prisma";
import { safeRevalidatePath } from "@/shared/lib/safe-revalidate";
import { getCurrentSessionAction } from "@/features/auth/actions/auth-actions";
import { completeAppointmentTransaction } from "@/features/appointments/model/complete-session";
import { resolveBranch } from "@/shared/lib/resolve-branch";
import { getTierDiscountPercent } from "@/features/crm/model/membership-tier";
import { evaluateAndUpgradeCustomerTier } from "@/features/crm/model/membership-tier-evaluator";

export async function getPosTerminalDataAction(
  branchId?: string,
  focusAppointmentId?: string
) {
  try {
    const session = await getCurrentSessionAction();
    if (!session || !["SUPER_ADMIN", "BRANCH_MANAGER", "RECEPTIONIST"].includes(session.role)) {
      return { success: false, error: "Unauthorized access: Vui lòng đăng nhập tài khoản thu ngân/quản lý." };
    }

    let targetBranch = branchId;
    if (session.role !== "SUPER_ADMIN" && session.branchId) {
      targetBranch = session.branchId;
    }

    const matchedBranch = await resolveBranch(targetBranch);
    const resolvedBranchId = matchedBranch?.id;
    const branchFilter = resolvedBranchId ? { branchId: resolvedBranchId } : {};

    // Parallel fetch of all POS terminal dependencies
    const [fetchedAppointments, packageServices, customers, branches, todayInvoices] = await Promise.all([
      prisma.appointment.findMany({
        where: {
          ...branchFilter,
          status: { in: ["IN_PROGRESS", "CONFIRMED", "CHECKED_IN"] },
        },
        include: {
          customer: {
            include: {
              customerPackages: {
                where: { status: "ACTIVE" },
                include: { service: true },
              },
            },
          },
          therapist: true,
          roomBed: true,
          service: true,
          customerPackage: { include: { service: true } },
          branch: true,
        },
        orderBy: { startTime: "asc" },
      }),
      prisma.service.findMany({
        where: { packagePrice: { not: null } },
        include: { category: true },
        orderBy: { singlePrice: "asc" },
      }),
      prisma.user.findMany({
        where: { role: "CUSTOMER" },
        include: {
          customerPackages: {
            where: { status: "ACTIVE", remainingSessions: { gt: 0 } },
            include: { service: true },
          },
        },
        orderBy: [{ createdAt: "desc" }, { name: "asc" }],
        take: 300,
      }),
      prisma.branch.findMany({
        where: { status: "ACTIVE" },
        orderBy: { name: "asc" },
      }),
      prisma.invoice.findMany({
        where: branchFilter,
        include: {
          customer: true,
          branch: true,
          appointment: {
            include: { service: true, therapist: true },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
    ]);

    let appointments = fetchedAppointments;
    if (
      focusAppointmentId &&
      !appointments.some((a) => a.id === focusAppointmentId)
    ) {
      const focusedApt = await prisma.appointment.findUnique({
        where: { id: focusAppointmentId },
        include: {
          customer: {
            include: {
              customerPackages: {
                where: { status: "ACTIVE" },
                include: { service: true },
              },
            },
          },
          therapist: true,
          roomBed: true,
          service: true,
          customerPackage: { include: { service: true } },
          branch: true,
        },
      });
      if (
        focusedApt &&
        ["IN_PROGRESS", "CONFIRMED", "CHECKED_IN"].includes(focusedApt.status) &&
        (session.role === "SUPER_ADMIN" || focusedApt.branchId === session.branchId)
      ) {
        appointments = [focusedApt, ...appointments];
      }
    }

    return {
      success: true,
      data: {
        appointments,
        packageServices,
        customers,
        branches,
        todayInvoices,
      },
    };
  } catch (error: any) {
    console.error("getPosTerminalDataAction error:", error);
    return { success: false, error: error.message };
  }
}

export async function checkoutAppointmentAction(params: {
  appointmentId: string;
  paymentMethod: "CASH" | "BANK_TRANSFER" | "CARD" | "PACKAGE_REDEMPTION";
  discountAmount?: number;
  postSessionFeedback?: string;
  rating?: number;
}) {
  try {
    const session = await getCurrentSessionAction();
    if (!session || !["SUPER_ADMIN", "BRANCH_MANAGER", "RECEPTIONIST"].includes(session.role)) {
      return { success: false, error: "Unauthorized access: Vui lòng đăng nhập thu ngân." };
    }

    const apt = await prisma.appointment.findUnique({
      where: { id: params.appointmentId },
      include: {
        service: { select: { singlePrice: true, packagePrice: true } },
        customer: { select: { membershipTier: true } },
        customerPackage: { include: { service: true } },
      },
    });
    if (!apt) {
      return { success: false, error: "Không tìm thấy ca trị liệu." };
    }

    // Early-exit guard: cannot redeem a PENDING_PAYMENT package (must pay first)
    const isPendingPackage = apt.customerPackage?.status === "PENDING_PAYMENT";
    if (isPendingPackage && params.paymentMethod === "PACKAGE_REDEMPTION") {
      return {
        success: false,
        error:
          "Thẻ liệu trình này chưa thanh toán. Vui lòng chọn VietQR, Tiền mặt hoặc Quẹt thẻ để kích hoạt gói và hoàn tất buổi 1.",
      };
    }

    if (session.role !== "SUPER_ADMIN" && session.branchId && apt.branchId !== session.branchId) {
      return {
        success: false,
        error: "Bạn không có quyền thu ngân cho ca trị liệu ở chi nhánh khác.",
      };
    }

    const discountBasePrice = isPendingPackage
      ? apt.customerPackage?.service?.packagePrice ||
        apt.service.packagePrice ||
        apt.service.singlePrice
      : apt.service.singlePrice;
    let safeDiscount = Math.max(0, params.discountAmount || 0);
    if (params.paymentMethod !== "PACKAGE_REDEMPTION" && session.role === "RECEPTIONIST") {
      const tierPct = getTierDiscountPercent(apt.customer.membershipTier);
      const maxReceptionistDiscount = Math.round(discountBasePrice * tierPct);
      safeDiscount = Math.min(safeDiscount, maxReceptionistDiscount);
    }

    const result = await completeAppointmentTransaction({
      ...params,
      discountAmount: safeDiscount,
    });

    safeRevalidatePath("/admin/pos");
    safeRevalidatePath("/admin/appointments");
    safeRevalidatePath("/admin/customers");
    safeRevalidatePath(`/admin/customers/${apt.customerId}`);
    safeRevalidatePath("/admin/dashboard");
    safeRevalidatePath("/admin/inventory");

    return { success: true, data: result };
  } catch (error: any) {
    console.error("checkoutAppointmentAction error:", error);
    return { success: false, error: error.message };
  }
}

export async function sellPackageAction(params: {
  customerId: string;
  serviceId: string;
  branchId: string;
  paymentMethod: "CASH" | "BANK_TRANSFER" | "CARD";
  discountAmount?: number;
}) {
  try {
    const session = await getCurrentSessionAction();
    if (!session || !["SUPER_ADMIN", "BRANCH_MANAGER", "RECEPTIONIST"].includes(session.role)) {
      return { success: false, error: "Unauthorized access: Bạn không có quyền bán gói liệu trình." };
    }

    const service = await prisma.service.findUnique({
      where: { id: params.serviceId },
    });
    if (!service || !service.packagePrice) {
      return { success: false, error: "Không tìm thấy dịch vụ hoặc gói liệu trình hợp lệ." };
    }

    const customer = await prisma.user.findUnique({
      where: { id: params.customerId },
    });
    if (!customer || customer.role !== "CUSTOMER") {
      return { success: false, error: "Không tìm thấy thông tin thượng khách." };
    }

    const totalSessions = service.packageSessions || 10;
    const basePrice = service.packagePrice;
    let discount = Math.min(basePrice, Math.max(0, params.discountAmount || 0));
    if (session.role === "RECEPTIONIST") {
      const tierPct = getTierDiscountPercent(customer.membershipTier);
      const maxReceptionistDiscount = Math.round(basePrice * tierPct);
      discount = Math.min(discount, maxReceptionistDiscount);
    }
    const finalAmount = Math.max(0, basePrice - discount);

    const expiryDate = new Date();
    expiryDate.setFullYear(expiryDate.getFullYear() + 1); // 1-year validity

    const entropy = crypto.randomBytes(2).toString("hex").toUpperCase();
    const pkgCode = `PKG-${Date.now().toString().slice(-6)}-${entropy}`;
    const invoiceNumber = `INV-PKG-${Date.now().toString().slice(-6)}-${entropy}`;

    const branchToUse = (session.role !== "SUPER_ADMIN" && session.branchId) ? session.branchId : params.branchId;
    const matchedBranch = await resolveBranch(branchToUse);
    if (!matchedBranch) {
      return { success: false, error: "Chi nhánh không tồn tại." };
    }
    const resolvedBranchId = matchedBranch.id;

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
        include: { service: true, customer: true },
      });

      // 2. Create Invoice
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
        include: { customer: true, branch: true },
      });

      // 3. Increment customer loyalty points (+200 pts for package purchase)
      await tx.user.update({
        where: { id: customer.id },
        data: { loyaltyPoints: { increment: 200 } },
      });

      const tierUpgrade = await evaluateAndUpgradeCustomerTier(tx, customer.id);

      return {
        package: createdPackage,
        tierUpgrade,
        invoice: {
          ...createdInvoice,
          customer: {
            ...createdInvoice.customer,
            membershipTier: tierUpgrade.newTier,
          },
        },
      };
    });

    safeRevalidatePath("/admin/pos");
    safeRevalidatePath("/admin/customers");
    safeRevalidatePath(`/admin/customers/${customer.id}`);
    safeRevalidatePath("/admin/dashboard");

    return {
      success: true,
      data: {
        ...transactionResult,
        invoice: {
          ...transactionResult.invoice,
          packageLabel: `Mua Gói ${totalSessions} Buổi ${service.name}`,
        },
      },
    };
  } catch (error: any) {
    console.error("sellPackageAction error:", error);
    return { success: false, error: error.message };
  }
}

export async function getFilteredInvoicesAction(filters: {
  branchId?: string;
  paymentMethod?: string;
  date?: string;
}) {
  try {
    const session = await getCurrentSessionAction();
    if (!session || !["SUPER_ADMIN", "BRANCH_MANAGER", "RECEPTIONIST"].includes(session.role)) {
      return { success: false, error: "Unauthorized access: Vui lòng đăng nhập quầy thu ngân." };
    }

    const where: any = {};
    if (session.role !== "SUPER_ADMIN" && session.branchId) {
      where.branchId = session.branchId;
    } else if (filters.branchId && filters.branchId !== "ALL") {
      const matched = await resolveBranch(filters.branchId);
      where.branchId = matched?.id || filters.branchId;
    }
    if (filters.paymentMethod && filters.paymentMethod !== "ALL") {
      where.paymentMethod = filters.paymentMethod;
    }
    if (filters.date) {
      const startOfDay = new Date(`${filters.date}T00:00:00+07:00`);
      const endOfDay = new Date(`${filters.date}T23:59:59.999+07:00`);
      where.createdAt = { gte: startOfDay, lte: endOfDay };
    }

    const invoices = await prisma.invoice.findMany({
      where,
      include: {
        customer: true,
        branch: true,
        appointment: {
          include: { service: true, therapist: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return { success: true, data: invoices };
  } catch (error: any) {
    console.error("getFilteredInvoicesAction error:", error);
    return { success: false, error: error.message };
  }
}
