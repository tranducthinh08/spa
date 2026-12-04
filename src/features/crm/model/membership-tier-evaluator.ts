import type { Prisma } from "@prisma/client";
import {
  TIER_RANK,
  TierUpgradeResult,
  normalizeMembershipTier,
  resolveQualifiedTier,
} from "./membership-tier";

/**
 * Re-evaluates a customer's membership tier inside an open Prisma transaction
 * after loyalty points or PAID invoices change, performing a monotonic upgrade if qualified.
 */
export async function evaluateAndUpgradeCustomerTier(
  tx: Prisma.TransactionClient,
  customerId: string
): Promise<TierUpgradeResult> {
  const [customer, paidAgg] = await Promise.all([
    tx.user.findUniqueOrThrow({
      where: { id: customerId },
      select: { membershipTier: true, loyaltyPoints: true },
    }),
    tx.invoice.aggregate({
      where: { customerId, status: "PAID" },
      _sum: { finalAmount: true },
    }),
  ]);

  const previousTier = normalizeMembershipTier(customer.membershipTier);
  const totalPaidSpend = paidAgg._sum.finalAmount ?? 0;
  const newTier = resolveQualifiedTier(
    previousTier,
    customer.loyaltyPoints,
    totalPaidSpend
  );

  const upgraded = TIER_RANK[newTier] > TIER_RANK[previousTier];
  if (upgraded) {
    await tx.user.update({
      where: { id: customerId },
      data: { membershipTier: newTier },
    });
  }

  return {
    upgraded,
    previousTier,
    newTier,
    loyaltyPoints: customer.loyaltyPoints,
    totalPaidSpend,
  };
}
