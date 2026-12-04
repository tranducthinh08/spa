export type MembershipTier = "SILVER" | "GOLD" | "ROYAL_VIP";

export interface TierUpgradeResult {
  upgraded: boolean;
  previousTier: MembershipTier;
  newTier: MembershipTier;
  loyaltyPoints: number;
  totalPaidSpend: number;
}

export interface NextTierProgress {
  currentTier: MembershipTier;
  nextTier: MembershipTier | null;
  isMaxTier: boolean;
  readyForUpgrade: boolean;
  loyaltyPoints: number;
  totalPaidSpend: number;
  targetPoints: number | null;
  targetSpendVnd: number | null;
  pointsRemaining: number;
  spendRemaining: number;
  pointsPercent: number;
  spendPercent: number;
  overallPercent: number;
}

export const VALID_MEMBERSHIP_TIERS: readonly MembershipTier[] = [
  "SILVER",
  "GOLD",
  "ROYAL_VIP",
] as const;

export const TIER_RANK: Record<MembershipTier, number> = {
  SILVER: 1,
  GOLD: 2,
  ROYAL_VIP: 3,
};

export const TIER_THRESHOLDS = {
  GOLD: {
    minPoints: 1000,
    minSpendVnd: 15_000_000,
  },
  ROYAL_VIP: {
    minPoints: 3000,
    minSpendVnd: 50_000_000,
  },
} as const;

export const TIER_META: Record<
  MembershipTier,
  {
    label: string;
    discountPercent: number;
    badgeClass: string;
    accentClass: string;
  }
> = {
  SILVER: {
    label: "SILVER",
    discountPercent: 5,
    badgeClass: "bg-stone-200 text-stone-800 border border-stone-300/80",
    accentClass: "text-stone-700",
  },
  GOLD: {
    label: "GOLD",
    discountPercent: 10,
    badgeClass: "bg-amber-100 text-amber-900 border border-amber-300",
    accentClass: "text-amber-800",
  },
  ROYAL_VIP: {
    label: "ROYAL_VIP",
    discountPercent: 15,
    badgeClass: "bg-[#FED488] text-[#775A19] border border-[#C5A059]",
    accentClass: "text-[#775A19]",
  },
};

export function normalizeMembershipTier(tier?: string | null): MembershipTier {
  if (tier === "ROYAL_VIP" || tier === "GOLD") {
    return tier;
  }
  return "SILVER";
}

export function isValidMembershipTier(tier: string): tier is MembershipTier {
  return (VALID_MEMBERSHIP_TIERS as readonly string[]).includes(tier);
}

export function getTierDiscountPercent(tier?: string | null): number {
  const normalized = normalizeMembershipTier(tier);
  return TIER_META[normalized].discountPercent / 100;
}

/**
 * Evaluates eligible tier based on loyaltyPoints OR cumulative PAID spending.
 * Upgrades are monotonic: never automatically downgrades an existing higher tier.
 */
export function resolveQualifiedTier(
  currentTier: string | null | undefined,
  loyaltyPoints: number,
  totalPaidSpend: number
): MembershipTier {
  const normalizedCurrent = normalizeMembershipTier(currentTier);

  let qualified: MembershipTier = "SILVER";
  if (
    loyaltyPoints >= TIER_THRESHOLDS.ROYAL_VIP.minPoints ||
    totalPaidSpend >= TIER_THRESHOLDS.ROYAL_VIP.minSpendVnd
  ) {
    qualified = "ROYAL_VIP";
  } else if (
    loyaltyPoints >= TIER_THRESHOLDS.GOLD.minPoints ||
    totalPaidSpend >= TIER_THRESHOLDS.GOLD.minSpendVnd
  ) {
    qualified = "GOLD";
  }

  return TIER_RANK[qualified] > TIER_RANK[normalizedCurrent]
    ? qualified
    : normalizedCurrent;
}

export function getNextTierProgress(
  currentTier: string | null | undefined,
  loyaltyPoints: number,
  totalPaidSpend: number
): NextTierProgress {
  const normalized = normalizeMembershipTier(currentTier);
  const safePoints = Math.max(0, Number.isFinite(loyaltyPoints) ? loyaltyPoints : 0);
  const safeSpend = Math.max(0, Number.isFinite(totalPaidSpend) ? totalPaidSpend : 0);

  if (normalized === "ROYAL_VIP") {
    return {
      currentTier: normalized,
      nextTier: null,
      isMaxTier: true,
      readyForUpgrade: false,
      loyaltyPoints: safePoints,
      totalPaidSpend: safeSpend,
      targetPoints: null,
      targetSpendVnd: null,
      pointsRemaining: 0,
      spendRemaining: 0,
      pointsPercent: 100,
      spendPercent: 100,
      overallPercent: 100,
    };
  }

  const nextTier: MembershipTier = normalized === "SILVER" ? "GOLD" : "ROYAL_VIP";
  const threshold = TIER_THRESHOLDS[nextTier];
  const pointsRemaining = Math.max(0, threshold.minPoints - safePoints);
  const spendRemaining = Math.max(0, threshold.minSpendVnd - safeSpend);
  const pointsPercent = Math.min(
    100,
    Math.round((safePoints / threshold.minPoints) * 100)
  );
  const spendPercent = Math.min(
    100,
    Math.round((safeSpend / threshold.minSpendVnd) * 100)
  );

  return {
    currentTier: normalized,
    nextTier,
    isMaxTier: false,
    readyForUpgrade: pointsRemaining === 0 || spendRemaining === 0,
    loyaltyPoints: safePoints,
    totalPaidSpend: safeSpend,
    targetPoints: threshold.minPoints,
    targetSpendVnd: threshold.minSpendVnd,
    pointsRemaining,
    spendRemaining,
    pointsPercent,
    spendPercent,
    overallPercent: Math.max(pointsPercent, spendPercent),
  };
}
