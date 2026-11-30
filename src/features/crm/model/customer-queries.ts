import { prisma } from "@/shared/lib/prisma";

export async function fetchCustomersForCrm(filters?: {
  search?: string;
  tier?: string;
}) {
  const where: any = { role: "CUSTOMER" };

  if (filters?.tier && filters.tier !== "ALL") {
    where.membershipTier = filters.tier;
  }

  if (filters?.search) {
    where.OR = [
      { name: { contains: filters.search } },
      { phone: { contains: filters.search } },
      { email: { contains: filters.search } },
    ];
  }

  return await prisma.user.findMany({
    where,
    include: {
      customerPackages: {
        where: { status: { not: "PENDING_PAYMENT" } },
        include: { service: true },
      },
      customerAppointments: {
        take: 3,
        orderBy: { startTime: "desc" },
        include: { service: true, therapist: true },
      },
      _count: {
        select: {
          customerAppointments: true,
          customerPackages: { where: { status: { not: "PENDING_PAYMENT" } } },
          invoices: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function fetchCustomerDetailForCrm(id: string) {
  return await prisma.user.findUnique({
    where: { id },
    include: {
      customerPackages: {
        where: { status: { not: "PENDING_PAYMENT" } },
        include: { service: true },
        orderBy: { createdAt: "desc" },
      },
      customerAppointments: {
        include: {
          service: true,
          therapist: true,
          roomBed: true,
          invoice: true,
        },
        orderBy: { startTime: "desc" },
      },
      invoices: {
        orderBy: { createdAt: "desc" },
        take: 10,
      },
      _count: {
        select: {
          customerAppointments: true,
          customerPackages: { where: { status: { not: "PENDING_PAYMENT" } } },
          invoices: true,
        },
      },
    },
  });
}
