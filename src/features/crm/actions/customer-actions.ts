"use server";

import crypto from "crypto";
import { prisma } from "@/shared/lib/prisma";
import { safeRevalidatePath } from "@/shared/lib/safe-revalidate";
import { getCurrentSessionAction } from "@/features/auth/actions/auth-actions";
import { resolveBranch } from "@/shared/lib/resolve-branch";
import {
  fetchCustomerDetailForCrm,
  fetchCustomersForCrm,
} from "../model/customer-queries";
import {
  MembershipTier,
  TIER_META,
  isValidMembershipTier,
} from "../model/membership-tier";
import { evaluateAndUpgradeCustomerTier } from "../model/membership-tier-evaluator";

export async function getCustomersAction(filters?: {
  search?: string;
  tier?: string;
}) {
  try {
    const session = await getCurrentSessionAction();
    if (!session || !["SUPER_ADMIN", "BRANCH_MANAGER", "RECEPTIONIST", "THERAPIST"].includes(session.role)) {
      return { success: false, error: "Unauthorized access: Vui lòng đăng nhập cán bộ quản trị." };
    }

    const customers = await fetchCustomersForCrm(filters);

    return { success: true, data: customers };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function getCustomerDetailAction(id: string) {
  try {
    const session = await getCurrentSessionAction();
    if (!session || !["SUPER_ADMIN", "BRANCH_MANAGER", "RECEPTIONIST", "THERAPIST"].includes(session.role)) {
      return { success: false, error: "Unauthorized access." };
    }

    const customer = await fetchCustomerDetailForCrm(id);

    if (!customer) {
      return { success: false, error: "Không tìm thấy thượng khách" };
    }

    return { success: true, data: customer };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function updateCustomerHealthNotesAction(
  customerId: string,
  healthNotes: string
) {
  try {
    const session = await getCurrentSessionAction();
    if (!session || !["SUPER_ADMIN", "BRANCH_MANAGER", "RECEPTIONIST", "THERAPIST"].includes(session.role)) {
      return { success: false, error: "Unauthorized: Quyền truy cập bị từ chối." };
    }

    const target = await prisma.user.findUnique({
      where: { id: customerId },
      select: { id: true, role: true },
    });
    if (!target || target.role !== "CUSTOMER") {
      return { success: false, error: "Không tìm thấy hồ sơ thượng khách hợp lệ." };
    }

    const updated = await prisma.user.update({
      where: { id: customerId },
      data: { healthNotes: healthNotes.trim() },
      select: { id: true, name: true, phone: true, healthNotes: true },
    });
    safeRevalidatePath(`/admin/customers`);
    return { success: true, data: updated };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function updateCustomerTierAction(
  customerId: string,
  membershipTier: MembershipTier
) {
  try {
    const session = await getCurrentSessionAction();
    if (!session || !["SUPER_ADMIN", "BRANCH_MANAGER"].includes(session.role)) {
      return {
        success: false,
        error: "Unauthorized: Chỉ Hội Đồng Quản Trị hoặc Giám Đốc Chi Nhánh mới được điều chỉnh hạng hội viên thủ công.",
      };
    }

    if (!isValidMembershipTier(membershipTier)) {
      return { success: false, error: "Hạng hội viên không hợp lệ." };
    }

    const target = await prisma.user.findUnique({
      where: { id: customerId },
      select: { id: true, name: true, role: true, membershipTier: true },
    });

    if (!target || target.role !== "CUSTOMER") {
      return { success: false, error: "Không tìm thấy hồ sơ thượng khách hợp lệ." };
    }

    const updated = await prisma.user.update({
      where: { id: customerId },
      data: { membershipTier },
      select: { id: true, name: true, membershipTier: true },
    });

    safeRevalidatePath("/admin/customers");
    safeRevalidatePath(`/admin/customers/${customerId}`);
    safeRevalidatePath("/admin/pos");
    safeRevalidatePath("/admin/appointments");

    const discountPct = TIER_META[membershipTier].discountPercent;
    return {
      success: true,
      data: updated,
      message: `Đã cập nhật hạng hội viên của "${updated.name}" thành ${membershipTier} (Ưu đãi ${discountPct}%).`,
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function buyNewCustomerPackageAction(data: {
  customerId: string;
  serviceId: string;
  totalSessions: number;
  paymentMethod: string;
  branchId: string;
}) {
  try {
    const session = await getCurrentSessionAction();
    if (!session || !["SUPER_ADMIN", "BRANCH_MANAGER", "RECEPTIONIST"].includes(session.role)) {
      return { success: false, error: "Unauthorized: Chỉ Lễ Tân hoặc Quản lý mới được tạo thẻ liệu trình." };
    }

    const [service, customer] = await Promise.all([
      prisma.service.findUnique({ where: { id: data.serviceId } }),
      prisma.user.findUnique({
        where: { id: data.customerId },
        select: { id: true, role: true },
      }),
    ]);

    if (!service) throw new Error("Dịch vụ không tồn tại");
    if (!customer || customer.role !== "CUSTOMER") {
      throw new Error("Không tìm thấy hồ sơ thượng khách hợp lệ.");
    }
    if (!Number.isFinite(data.totalSessions) || data.totalSessions < 1) {
      throw new Error("Số buổi của gói liệu trình phải lớn hơn 0.");
    }

    const branchParam =
      session.role !== "SUPER_ADMIN" && session.branchId
        ? session.branchId
        : data.branchId;
    const matchedBranch = await resolveBranch(branchParam);
    if (!matchedBranch) {
      throw new Error("Chi nhánh không tồn tại.");
    }

    const packagePrice = service.packagePrice || service.singlePrice * data.totalSessions * 0.85;
    const entropy = crypto.randomBytes(2).toString("hex").toUpperCase();
    const pkgCode = `PKG-${Date.now().toString().slice(-6)}-${entropy}`;

    const txResult = await prisma.$transaction(async (tx) => {
      // 1. Create Package
      const pkg = await tx.customerPackage.create({
        data: {
          code: pkgCode,
          customerId: data.customerId,
          serviceId: data.serviceId,
          totalSessions: data.totalSessions,
          usedSessions: 0,
          remainingSessions: data.totalSessions,
          expiryDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // 1 year
          status: "ACTIVE",
        },
      });

      // 2. Create Invoice
      const invoiceNumber = `INV-PKG-${Date.now().toString().slice(-6)}-${entropy}`;
      await tx.invoice.create({
        data: {
          invoiceNumber,
          branchId: matchedBranch.id,
          customerId: data.customerId,
          totalAmount: packagePrice,
          discountAmount: 0,
          finalAmount: packagePrice,
          paymentMethod: data.paymentMethod,
          status: "PAID",
        },
      });

      // 3. Loyalty bonus points (+500 pts for buying package) & evaluate tier upgrade
      await tx.user.update({
        where: { id: data.customerId },
        data: { loyaltyPoints: { increment: 500 } },
      });

      const tierUpgrade = await evaluateAndUpgradeCustomerTier(tx, data.customerId);

      return { pkg, tierUpgrade };
    });

    safeRevalidatePath("/admin/customers");
    safeRevalidatePath(`/admin/customers/${data.customerId}`);
    safeRevalidatePath("/admin/dashboard");
    safeRevalidatePath("/admin/pos");
    safeRevalidatePath("/admin/appointments");

    return {
      success: true,
      data: txResult.pkg,
      tierUpgrade: txResult.tierUpgrade,
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function deleteCustomerAction(customerId: string) {
  try {
    const session = await getCurrentSessionAction();
    if (
      !session ||
      !["SUPER_ADMIN", "BRANCH_MANAGER", "RECEPTIONIST"].includes(session.role)
    ) {
      return {
        success: false,
        error: "Unauthorized: Chỉ Quản lý hoặc Lễ tân mới có quyền xoá hồ sơ khách hàng.",
      };
    }

    const target = await prisma.user.findUnique({
      where: { id: customerId },
      select: { id: true, name: true, role: true },
    });

    if (!target || target.role !== "CUSTOMER") {
      return {
        success: false,
        error: "Không tìm thấy hồ sơ khách hàng hợp lệ để xoá.",
      };
    }

    if (session.role !== "SUPER_ADMIN" && session.branchId) {
      const [otherBranchApts, otherBranchInvs, paidInvs] = await Promise.all([
        prisma.appointment.count({
          where: { customerId, branchId: { not: session.branchId } },
        }),
        prisma.invoice.count({
          where: { customerId, branchId: { not: session.branchId } },
        }),
        prisma.invoice.count({
          where: { customerId, status: "PAID" },
        }),
      ]);

      if (otherBranchApts > 0 || otherBranchInvs > 0) {
        return {
          success: false,
          error: "Thượng khách này có lịch sử phát sinh tại chi nhánh khác. Chỉ Hội Đồng Quản Trị mới có quyền xoá.",
        };
      }

      if (session.role === "RECEPTIONIST" && paidInvs > 0) {
        return {
          success: false,
          error: "Khách hàng đã có hóa đơn thanh toán. Chỉ Quản lý Chi nhánh hoặc Hội Đồng Quản Trị mới có quyền xoá.",
        };
      }
    }

    await prisma.$transaction(async (tx) => {
      // Find rooms currently occupied by this customer's in-progress appointments
      const inProgressApts = await tx.appointment.findMany({
        where: { customerId, status: "IN_PROGRESS" },
        select: { roomBedId: true },
      });
      const affectedRoomIds = Array.from(
        new Set(inProgressApts.map((a) => a.roomBedId))
      );

      // Deleting the customer cascades to CustomerPackage, Appointment (and StaffCommission), and Invoice
      await tx.user.delete({
        where: { id: customerId },
      });

      // Release affected rooms back to AVAILABLE if no other session occupies them
      for (const roomBedId of affectedRoomIds) {
        const remainingActive = await tx.appointment.count({
          where: { roomBedId, status: "IN_PROGRESS" },
        });
        if (remainingActive === 0) {
          await tx.roomBed.update({
            where: { id: roomBedId },
            data: { status: "AVAILABLE" },
          });
        }
      }
    });

    safeRevalidatePath("/admin/customers");
    safeRevalidatePath("/admin/appointments");
    safeRevalidatePath("/admin/pos");
    safeRevalidatePath("/admin/dashboard");

    return {
      success: true,
      message: `Đã xoá hồ sơ khách hàng "${target.name}" khỏi hệ thống.`,
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}
