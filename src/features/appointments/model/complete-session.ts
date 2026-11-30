import crypto from "crypto";
import { prisma } from "@/shared/lib/prisma";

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
  invoice: {
    id: string;
    invoiceNumber: string;
    finalAmount: number;
    paymentMethod: string;
  };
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

    // c. Deduct Customer Package (if applicable)
    let packageDeductionResult;
    if (resolvedPackageId && resolvedPackage) {
      if (resolvedPackage.status !== "ACTIVE" || resolvedPackage.remainingSessions <= 0) {
        throw new Error(
          "Thẻ liệu trình liên kết đã hết buổi hoặc không còn hiệu lực. Vui lòng hủy liên kết thẻ trước khi hoàn tất."
        );
      }

      const newUsed = resolvedPackage.usedSessions + 1;
      const newRemaining = Math.max(0, resolvedPackage.remainingSessions - 1);
      const isExhausted = newRemaining === 0;

      await tx.customerPackage.update({
        where: { id: resolvedPackageId },
        data: {
          usedSessions: newUsed,
          remainingSessions: newRemaining,
          status: isExhausted ? "EXHAUSTED" : "ACTIVE",
        },
      });

      packageDeductionResult = {
        packageId: resolvedPackageId,
        usedSessions: newUsed,
        remainingSessions: newRemaining,
        isExhausted,
      };
    }

    // d. BOM Inventory Deductions
    const inventoryDeductions = [];
    for (const consumable of apt.service.consumables) {
      const currentInv = await tx.branchInventory.findUnique({
        where: {
          branchId_productId: {
            branchId: apt.branchId,
            productId: consumable.productId,
          },
        },
      });

      const currentQty = currentInv ? currentInv.quantity : 0;
      const newQty = currentQty - consumable.quantity;
      const reorderLvl = currentInv ? currentInv.reorderLevel : 10;
      const isLowStock = newQty <= reorderLvl;

      await tx.branchInventory.upsert({
        where: {
          branchId_productId: {
            branchId: apt.branchId,
            productId: consumable.productId,
          },
        },
        create: {
          branchId: apt.branchId,
          productId: consumable.productId,
          quantity: newQty,
          reorderLevel: reorderLvl,
        },
        update: {
          quantity: newQty,
        },
      });

      inventoryDeductions.push({
        productName: consumable.product.name,
        deductedQty: consumable.quantity,
        remainingQty: newQty,
        isLowStock,
      });
    }

    // e. Calculate and record Therapist Commission
    const commissionRate = apt.therapist.commissionRate || 0.1;
    const serviceAmount = apt.service.singlePrice;
    const commissionAmount = Math.round(serviceAmount * commissionRate);

    await tx.staffCommission.upsert({
      where: { appointmentId: apt.id },
      create: {
        therapistId: apt.therapistId,
        appointmentId: apt.id,
        serviceAmount,
        rate: commissionRate,
        commissionAmount,
        status: "APPROVED",
      },
      update: {
        serviceAmount,
        rate: commissionRate,
        commissionAmount,
      },
    });

    // f. Generate POS Invoice
    const isPackageRedeem = Boolean(resolvedPackageId);
    const chosenMethod = isPackageRedeem
      ? "PACKAGE_REDEMPTION"
      : paymentMethod || "CASH";
    const appliedDiscount = isPackageRedeem
      ? serviceAmount
      : Math.min(serviceAmount, Math.max(0, params.discountAmount || 0));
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
    });

    // g. Reward customer loyalty points (+50 pts)
    await tx.user.update({
      where: { id: apt.customerId },
      data: { loyaltyPoints: { increment: 50 } },
    });

    return {
      success: true,
      appointmentId: updatedApt.id,
      packageDeduction: packageDeductionResult,
      inventoryDeductions,
      commission: {
        therapistId: apt.therapistId,
        therapistName: apt.therapist.name,
        commissionAmount,
        rate: commissionRate,
      },
      invoice: {
        id: createdInvoice.id,
        invoiceNumber: createdInvoice.invoiceNumber,
        finalAmount: createdInvoice.finalAmount,
        paymentMethod: createdInvoice.paymentMethod,
      },
    };
  });
}
