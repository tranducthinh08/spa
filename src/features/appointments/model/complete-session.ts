import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/shared/lib/prisma";
import { TierUpgradeResult } from "@/features/crm/model/membership-tier";
import { evaluateAndUpgradeCustomerTier } from "@/features/crm/model/membership-tier-evaluator";

export interface CompleteSessionParams {
  appointmentId: string;
  postSessionFeedback?: string;
  rating?: number;
  healthNotesUpdate?: string;
  paymentMethod?: "CASH" | "BANK_TRANSFER" | "CARD" | "PACKAGE_REDEMPTION";
  discountAmount?: number;
}

export interface SessionCompletionResult {
  success: boolean;
  appointmentId: string;
  packageDeduction?: {
    packageId: string;
    usedSessions: number;
    remainingSessions: number;
    isExhausted: boolean;
  };
  inventoryDeductions: Array<{
    productName: string;
    deductedQty: number;
    remainingQty: number;
    isLowStock: boolean;
  }>;
  commission: {
    therapistId: string;
    therapistName: string;
    commissionAmount: number;
    rate: number;
  };
  tierUpgrade?: TierUpgradeResult;
  invoice: {
    id: string;
    invoiceNumber: string;
    appointmentId?: string | null;
    totalAmount: number;
    discountAmount: number;
    finalAmount: number;
    paymentMethod: string;
    createdAt: Date;
    packageLabel?: string;
    customer?: {
      id: string;
      name: string;
      phone?: string;
      membershipTier?: string;
    } | null;
    branch?: {
      id: string;
      name: string;
      address?: string;
    } | null;
    appointment?: {
      service?: { name: string } | null;
      therapist?: { name: string } | null;
      roomBed?: { name: string } | null;
    } | null;
  };
}

function clampAmount(value: number | undefined, max: number): number {
  const safe = typeof value === "number" && Number.isFinite(value) ? value : 0;
  return Math.min(Math.max(0, max), Math.max(0, safe));
}

async function deductServiceConsumables(
  tx: Prisma.TransactionClient,
  branchId: string,
  consumables: Array<{ productId: string; quantity: number; product: { name: string } }>
) {
  const inventoryDeductions = [];
  for (const consumable of consumables) {
    const updatedInv = await tx.branchInventory.upsert({
      where: {
        branchId_productId: {
          branchId,
          productId: consumable.productId,
        },
      },
      create: {
        branchId,
        productId: consumable.productId,
        quantity: -consumable.quantity,
        reorderLevel: 10,
      },
      update: {
        quantity: { decrement: consumable.quantity },
      },
    });

    const newQty = updatedInv.quantity;
    const isLowStock = newQty <= updatedInv.reorderLevel;

    inventoryDeductions.push({
      productName: consumable.product.name,
      deductedQty: consumable.quantity,
      remainingQty: newQty,
      isLowStock,
    });
  }
  return inventoryDeductions;
}

async function upsertTherapistCommission(
  tx: Prisma.TransactionClient,
  params: {
    appointmentId: string;
    therapistId: string;
    singlePrice: number;
    commissionRate: number | null | undefined;
  }
) {
  const rate = params.commissionRate || 0.1;
  const serviceAmount = params.singlePrice;
  const commissionAmount = Math.round(serviceAmount * rate);

  await tx.staffCommission.upsert({
    where: { appointmentId: params.appointmentId },
    create: {
      therapistId: params.therapistId,
      appointmentId: params.appointmentId,
      serviceAmount,
      rate,
      commissionAmount,
      status: "APPROVED",
    },
    update: {
      serviceAmount,
      rate,
      commissionAmount,
    },
  });

  return { rate, serviceAmount, commissionAmount };
}

export async function completeAppointmentTransaction(
  params: CompleteSessionParams
): Promise<SessionCompletionResult> {
  const { appointmentId, postSessionFeedback, rating, healthNotesUpdate, paymentMethod } = params;

  // 1. Fetch current appointment details
  const apt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: {
      service: {
        include: {
          consumables: {
            include: { product: true },
          },
        },
      },
      therapist: true,
      customer: true,
      roomBed: true,
      customerPackage: true,
    },
  });

  if (!apt) {
    throw new Error(`Không tìm thấy ca trị liệu với ID: ${appointmentId}`);
  }

  if (apt.status === "COMPLETED") {
    throw new Error("Ca trị liệu này đã được hoàn tất trước đó.");
  }

  if (apt.status === "CANCELLED") {
    throw new Error("Không thể hoàn tất ca trị liệu đã bị hủy.");
  }

  // 2. Perform ACID Transaction
  return await prisma.$transaction(async (tx) => {
    // Re-verify status atomically inside transaction lock
    const freshApt = await tx.appointment.findUnique({
      where: { id: appointmentId },
      include: { customerPackage: true },
    });
    if (!freshApt || freshApt.status === "COMPLETED" || freshApt.status === "CANCELLED") {
      throw new Error("Ca trị liệu đã được hoàn tất hoặc đã hủy trước đó.");
    }

    let resolvedPackageId = freshApt.customerPackageId;
    let resolvedPackage = freshApt.customerPackage;

    if (!resolvedPackageId && paymentMethod === "PACKAGE_REDEMPTION") {
      const matchingPkg = await tx.customerPackage.findFirst({
        where: {
          customerId: freshApt.customerId,
          serviceId: freshApt.serviceId,
          status: "ACTIVE",
          remainingSessions: { gt: 0 },
          expiryDate: { gt: new Date() },
        },
        orderBy: { expiryDate: "asc" },
      });
      if (!matchingPkg) {
        throw new Error(
          "Khách hàng chưa có thẻ liệu trình hợp lệ cho dịch vụ này để trừ buổi."
        );
      }
      resolvedPackageId = matchingPkg.id;
      resolvedPackage = matchingPkg;
    }

    const isPendingPackagePurchase = resolvedPackage?.status === "PENDING_PAYMENT";

    if (isPendingPackagePurchase) {
      if (!paymentMethod || paymentMethod === "PACKAGE_REDEMPTION") {
        throw new Error(
          "Thẻ liệu trình này chưa thanh toán. Vui lòng chọn VietQR, Tiền mặt hoặc Quẹt thẻ để kích hoạt gói và hoàn tất buổi 1."
        );
      }
      if (!apt.service.packagePrice || apt.service.packagePrice <= 0) {
        throw new Error("Dịch vụ không có đơn giá gói hợp lệ.");
      }
    }

    // a. Update Appointment Status (and link matching package atomically if applicable)
    const updatedApt = await tx.appointment.update({
      where: { id: appointmentId },
      data: {
        status: "COMPLETED",
        customerPackageId: resolvedPackageId,
        postSessionFeedback: postSessionFeedback || freshApt.postSessionFeedback,
        rating: rating || freshApt.rating || 5,
        healthNotes: healthNotesUpdate
          ? `${freshApt.healthNotes || ""}\n${healthNotesUpdate}`.trim()
          : freshApt.healthNotes,
      },
    });

    // b. Free Room/Bed back to AVAILABLE only if no other IN_PROGRESS session uses it
    if (apt.roomBed.status !== "MAINTENANCE") {
      const otherInProgress = await tx.appointment.count({
        where: {
          roomBedId: apt.roomBedId,
          id: { not: apt.id },
          status: "IN_PROGRESS",
        },
      });
      if (otherInProgress === 0) {
        await tx.roomBed.update({
          where: { id: apt.roomBedId },
          data: { status: "AVAILABLE" },
        });
      }
    }

    // c. PENDING_PAYMENT package activation (POS checkout for package purchase + session 1)
    if (isPendingPackagePurchase && resolvedPackageId && resolvedPackage) {
      const packagePrice = apt.service.packagePrice!;
      const clampedDiscount = clampAmount(params.discountAmount, packagePrice);

      const newUsed = 1;
      const newRemaining = Math.max(0, resolvedPackage.totalSessions - 1);
      const isExhausted = newRemaining === 0;

      await tx.customerPackage.update({
        where: { id: resolvedPackageId },
        data: {
          status: isExhausted ? "EXHAUSTED" : "ACTIVE",
          usedSessions: newUsed,
          remainingSessions: newRemaining,
          purchaseDate: new Date(),
          expiryDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
        },
      });

      const packageDeductionResult = {
        packageId: resolvedPackageId,
        usedSessions: newUsed,
        remainingSessions: newRemaining,
        isExhausted,
      };

      const [inventoryDeductions, commissionInfo] = await Promise.all([
        deductServiceConsumables(tx, apt.branchId, apt.service.consumables),
        upsertTherapistCommission(tx, {
          appointmentId: apt.id,
          therapistId: apt.therapistId,
          singlePrice: apt.service.singlePrice,
          commissionRate: apt.therapist.commissionRate,
        }),
      ]);

      // f1. Package Purchase Invoice (appointmentId: null — preserves metrics-actions.ts packageRevenue)
      const pkgEntropy = crypto.randomBytes(2).toString("hex").toUpperCase();
      const pkgInvoiceNumber = `INV-PKG-${Date.now().toString().slice(-6)}-${pkgEntropy}`;
      const pkgInvoice = await tx.invoice.create({
        data: {
          invoiceNumber: pkgInvoiceNumber,
          branchId: apt.branchId,
          customerId: apt.customerId,
          appointmentId: null,
          totalAmount: packagePrice,
          discountAmount: clampedDiscount,
          finalAmount: packagePrice - clampedDiscount,
          paymentMethod: paymentMethod!,
          status: "PAID",
        },
        include: {
          customer: {
            select: { id: true, name: true, phone: true, membershipTier: true },
          },
          branch: {
            select: { id: true, name: true, address: true },
          },
        },
      });

      // f2. Session 1 Redemption Invoice (appointmentId: apt.id, 0 VND)
      const sessionAmount = apt.service.singlePrice;
      const sessionEntropy = crypto.randomBytes(2).toString("hex").toUpperCase();
      const sessionInvoiceNumber = `INV-${Date.now().toString().slice(-6)}-${sessionEntropy}`;
      await tx.invoice.upsert({
        where: { appointmentId: apt.id },
        create: {
          invoiceNumber: sessionInvoiceNumber,
          branchId: apt.branchId,
          customerId: apt.customerId,
          appointmentId: apt.id,
          totalAmount: sessionAmount,
          discountAmount: sessionAmount,
          finalAmount: 0,
          paymentMethod: "PACKAGE_REDEMPTION",
          status: "PAID",
        },
        update: {
          discountAmount: sessionAmount,
          finalAmount: 0,
          paymentMethod: "PACKAGE_REDEMPTION",
          status: "PAID",
        },
      });

      // g. Loyalty points: +200 (package purchase) + 50 (session 1) = +250
      await tx.user.update({
        where: { id: apt.customerId },
        data: { loyaltyPoints: { increment: 250 } },
      });

      const tierUpgrade = await evaluateAndUpgradeCustomerTier(tx, apt.customerId);

      return {
        success: true,
        appointmentId: updatedApt.id,
        packageDeduction: packageDeductionResult,
        inventoryDeductions,
        commission: {
          therapistId: apt.therapistId,
          therapistName: apt.therapist.name,
          commissionAmount: commissionInfo.commissionAmount,
          rate: commissionInfo.rate,
        },
        tierUpgrade,
        invoice: {
          id: pkgInvoice.id,
          invoiceNumber: pkgInvoice.invoiceNumber,
          appointmentId: pkgInvoice.appointmentId,
          totalAmount: pkgInvoice.totalAmount,
          discountAmount: pkgInvoice.discountAmount,
          finalAmount: pkgInvoice.finalAmount,
          paymentMethod: pkgInvoice.paymentMethod,
          createdAt: pkgInvoice.createdAt,
          packageLabel: `Mua Gói ${resolvedPackage.totalSessions} Buổi ${apt.service.name} (Đã gồm Buổi 1)`,
          customer: pkgInvoice.customer
            ? { ...pkgInvoice.customer, membershipTier: tierUpgrade.newTier }
            : null,
          branch: pkgInvoice.branch,
        },
      };
    }

    // c (continued). Deduct Customer Package for ACTIVE packages atomically
    let packageDeductionResult;
    if (resolvedPackageId && resolvedPackage) {
      const deductUpdate = await tx.customerPackage.updateMany({
        where: {
          id: resolvedPackageId,
          status: "ACTIVE",
          remainingSessions: { gt: 0 },
          expiryDate: { gt: new Date() },
        },
        data: {
          usedSessions: { increment: 1 },
          remainingSessions: { decrement: 1 },
        },
      });

      if (deductUpdate.count === 0) {
        throw new Error(
          "Thẻ liệu trình liên kết đã hết buổi hoặc không còn hiệu lực. Vui lòng hủy liên kết thẻ trước khi hoàn tất."
        );
      }

      const updatedPkg = await tx.customerPackage.findUniqueOrThrow({
        where: { id: resolvedPackageId },
      });
      const isExhausted = updatedPkg.remainingSessions <= 0;

      if (isExhausted && updatedPkg.status !== "EXHAUSTED") {
        await tx.customerPackage.update({
          where: { id: resolvedPackageId },
          data: { status: "EXHAUSTED", remainingSessions: 0 },
        });
      }

      packageDeductionResult = {
        packageId: resolvedPackageId,
        usedSessions: updatedPkg.usedSessions,
        remainingSessions: Math.max(0, updatedPkg.remainingSessions),
        isExhausted,
      };
    }

    // d & e. BOM Inventory Deductions + Therapist Commission
    const [inventoryDeductions, commissionInfo] = await Promise.all([
      deductServiceConsumables(tx, apt.branchId, apt.service.consumables),
      upsertTherapistCommission(tx, {
        appointmentId: apt.id,
        therapistId: apt.therapistId,
        singlePrice: apt.service.singlePrice,
        commissionRate: apt.therapist.commissionRate,
      }),
    ]);

    // f. Generate POS Invoice
    const serviceAmount = apt.service.singlePrice;
    const isPackageRedeem = Boolean(resolvedPackageId);
    const chosenMethod = isPackageRedeem
      ? "PACKAGE_REDEMPTION"
      : paymentMethod || "CASH";
    const appliedDiscount = isPackageRedeem
      ? serviceAmount
      : clampAmount(params.discountAmount, serviceAmount);
    const finalAmount = Math.max(0, serviceAmount - appliedDiscount);
    const entropy = crypto.randomBytes(2).toString("hex").toUpperCase();
    const invoiceNumber = `INV-${Date.now().toString().slice(-6)}-${entropy}`;

    const createdInvoice = await tx.invoice.upsert({
      where: { appointmentId: apt.id },
      create: {
        invoiceNumber,
        branchId: apt.branchId,
        customerId: apt.customerId,
        appointmentId: apt.id,
        totalAmount: serviceAmount,
        discountAmount: appliedDiscount,
        finalAmount,
        paymentMethod: chosenMethod,
        status: "PAID",
      },
      update: {
        discountAmount: appliedDiscount,
        finalAmount,
        paymentMethod: chosenMethod,
        status: "PAID",
      },
      include: {
        customer: {
          select: { id: true, name: true, phone: true, membershipTier: true },
        },
        branch: {
          select: { id: true, name: true, address: true },
        },
        appointment: {
          select: {
            service: { select: { name: true } },
            therapist: { select: { name: true } },
            roomBed: { select: { name: true } },
          },
        },
      },
    });

    // g. Reward customer loyalty points (+50 pts)
    await tx.user.update({
      where: { id: apt.customerId },
      data: { loyaltyPoints: { increment: 50 } },
    });

    const tierUpgrade = await evaluateAndUpgradeCustomerTier(tx, apt.customerId);

    return {
      success: true,
      appointmentId: updatedApt.id,
      packageDeduction: packageDeductionResult,
      inventoryDeductions,
      commission: {
        therapistId: apt.therapistId,
        therapistName: apt.therapist.name,
        commissionAmount: commissionInfo.commissionAmount,
        rate: commissionInfo.rate,
      },
      tierUpgrade,
      invoice: {
        id: createdInvoice.id,
        invoiceNumber: createdInvoice.invoiceNumber,
        appointmentId: createdInvoice.appointmentId,
        totalAmount: createdInvoice.totalAmount,
        discountAmount: createdInvoice.discountAmount,
        finalAmount: createdInvoice.finalAmount,
        paymentMethod: createdInvoice.paymentMethod,
        createdAt: createdInvoice.createdAt,
        customer: createdInvoice.customer
          ? { ...createdInvoice.customer, membershipTier: tierUpgrade.newTier }
          : null,
        branch: createdInvoice.branch,
        appointment: createdInvoice.appointment,
      },
    };
  });
}
