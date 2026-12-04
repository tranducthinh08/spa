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

  const customers = await prisma.user.findMany({
    where,
    omit: { password: true },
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

  if (customers.length === 0) return [];

  const spendGroups = await prisma.invoice.groupBy({
    by: ["customerId"],
    where: {
      customerId: { in: customers.map((c) => c.id) },
      status: "PAID",
    },
    _sum: { finalAmount: true },
  });

  const spendByCustomer = new Map<string, number>(
    spendGroups.map((g) => [g.customerId, g._sum.finalAmount ?? 0])
  );

  return customers.map((cust) => ({
    ...cust,
    totalPaidSpend: spendByCustomer.get(cust.id) ?? 0,
  }));
}

export async function fetchCustomerDetailForCrm(id: string) {
  const [customer, paidAgg] = await Promise.all([
    prisma.user.findUnique({
      where: { id },
      omit: { password: true },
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
    }),
    prisma.invoice.aggregate({
      where: { customerId: id, status: "PAID" },
      _sum: { finalAmount: true },
    }),
  ]);

  if (!customer) return null;

  return {
    ...customer,
    totalPaidSpend: paidAgg._sum.finalAmount ?? 0,
  };
}
