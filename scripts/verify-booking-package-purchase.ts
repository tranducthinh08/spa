import { PrismaClient } from "@prisma/client";
import { createBookingAction } from "../src/features/booking/actions/booking-actions";
import {
  linkPackageToAppointmentTransaction,
  transitionAppointmentStatusTransaction,
} from "../src/features/appointments/model/appointment-lifecycle";
import {
  fetchCustomerDetailForCrm,
  fetchCustomersForCrm,
} from "../src/features/crm/model/customer-queries";

const prisma = new PrismaClient();

function buildFutureVNWindow(daysAhead: number, startHour: number, durationMinutes: number) {
  const now = new Date();
  const future = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);
  const dateStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(future);

  const pad = (n: number) => String(n).padStart(2, "0");
  const start = new Date(`${dateStr}T${pad(startHour)}:00:00+07:00`);
  const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
  return { startTime: start.toISOString(), endTime: end.toISOString() };
}

async function run() {
  const uniqueSuffix = `${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const testPhone = `090${uniqueSuffix.slice(-7)}`;
  const testEmail = `test.pkg.${uniqueSuffix}@plumeria.test`;
  const testCustomerName = `Khach Test Pkg ${uniqueSuffix}`;

  const createdAppointmentIds: string[] = [];
  const createdPackageIds: string[] = [];
  let createdNoPkgServiceId: string | null = null;
  let createdCustomerId: string | null = null;

  const failures: string[] = [];
  const assert = (condition: boolean, label: string, detail?: string) => {
    if (condition) {
      console.log(`PASS: ${label}`);
    } else {
      const msg = detail ? `${label} -> ${detail}` : label;
      console.error(`FAIL: ${msg}`);
      failures.push(msg);
    }
  };

  try {
    console.log("=== Task 1 Verification: Booking Package Purchase, Lifecycle & CRM Isolation ===");

    const branch = await prisma.branch.findFirst({ where: { status: "ACTIVE" } });
    const service = await prisma.service.findFirst({
      where: { packagePrice: { gt: 0 } },
      orderBy: { createdAt: "asc" },
    });
    if (!branch || !service) {
      throw new Error("Missing active branch or packaged service in database.");
    }

    const therapist = await prisma.user.findFirst({
      where: {
        role: "THERAPIST",
        status: "ACTIVE",
        OR: [{ branchId: branch.id }, { branchId: null }],
      },
    });
    const roomBed = await prisma.roomBed.findFirst({
      where: {
        branchId: branch.id,
        status: { not: "MAINTENANCE" },
        ...(service.requiresAiCabin ? { type: "AI_CABIN" } : {}),
      },
    });
    if (!therapist || !roomBed) {
      throw new Error("Missing active therapist or compatible roomBed in database.");
    }

    // Create a temporary customer with 1 pre-existing ACTIVE package (to test Test 2 & Test 4)
    const testCustomer = await prisma.user.create({
      data: {
        name: testCustomerName,
        phone: testPhone,
        email: testEmail,
        role: "CUSTOMER",
        membershipTier: "SILVER",
      },
    });
    createdCustomerId = testCustomer.id;

    const existingActivePkg = await prisma.customerPackage.create({
      data: {
        code: `PKG-TEST-ACT-${uniqueSuffix}`,
        customerId: testCustomer.id,
        serviceId: service.id,
        totalSessions: service.packageSessions || 10,
        usedSessions: 0,
        remainingSessions: service.packageSessions || 10,
        expiryDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
        status: "ACTIVE",
      },
    });
    createdPackageIds.push(existingActivePkg.id);

    // Create a temporary service with packagePrice: null for Test 3
    const noPkgService = await prisma.service.create({
      data: {
        categoryId: service.categoryId,
        code: `SRV-TEST-NOPKG-${uniqueSuffix}`,
        name: `Test Single Only ${uniqueSuffix}`,
        durationMinutes: service.durationMinutes,
        singlePrice: 500000,
        packageSessions: 1,
        packagePrice: null,
        requiresAiCabin: service.requiresAiCabin,
      },
    });
    createdNoPkgServiceId = noPkgService.id;

    // 1. Test 1: createBookingAction with purchasePackage: true creates Appointment linked to PENDING_PAYMENT package
    const slot1 = buildFutureVNWindow(45, 10, service.durationMinutes);
    const res1 = await createBookingAction({
      branchId: branch.id,
      serviceId: service.id,
      therapistId: therapist.id,
      roomBedId: roomBed.id,
      startTime: slot1.startTime,
      endTime: slot1.endTime,
      customerName: testCustomerName,
      customerPhone: testPhone,
      customerEmail: testEmail,
      purchasePackage: true,
    });

    assert(Boolean(res1.success && res1.data?.id), "1a. createBookingAction(purchasePackage: true) succeeds", res1.error);

    let apt1Id: string | undefined = res1.data?.id;
    let pendingPkg1Id: string | null = null;
    if (apt1Id) {
      createdAppointmentIds.push(apt1Id);
      const apt1Db = await prisma.appointment.findUnique({
        where: { id: apt1Id },
        include: { customerPackage: true, invoice: true },
      });
      pendingPkg1Id = apt1Db?.customerPackageId || null;
      if (pendingPkg1Id) createdPackageIds.push(pendingPkg1Id);

      assert(Boolean(apt1Db?.customerPackageId), "1b. Appointment is linked to a CustomerPackage");
      assert(
        apt1Db?.customerPackage?.status === "PENDING_PAYMENT",
        "1c. Created CustomerPackage has status === PENDING_PAYMENT",
        `got ${apt1Db?.customerPackage?.status}`
      );
      assert(
        apt1Db?.customerPackage?.usedSessions === 0 &&
          apt1Db?.customerPackage?.remainingSessions === (service.packageSessions || 10),
        "1d. Created CustomerPackage has usedSessions === 0 and remainingSessions === service.packageSessions",
        `used=${apt1Db?.customerPackage?.usedSessions}, remaining=${apt1Db?.customerPackage?.remainingSessions}`
      );
      assert(
        Boolean(res1.data?.purchasedPackageCode) &&
          res1.data?.packageSessions === (service.packageSessions || 10) &&
          res1.data?.packagePrice === service.packagePrice,
        "1e. Return data includes purchasedPackageCode, packageSessions, packagePrice",
        JSON.stringify(res1.data)
      );
      assert(!apt1Db?.invoice, "1f. No invoice is created on /booking package purchase");
    }

    // 2. Test 2: purchasePackage: true + customerPackageId is rejected
    const slot2 = buildFutureVNWindow(46, 10, service.durationMinutes);
    const res2 = await createBookingAction({
      branchId: branch.id,
      serviceId: service.id,
      therapistId: therapist.id,
      roomBedId: roomBed.id,
      startTime: slot2.startTime,
      endTime: slot2.endTime,
      customerName: testCustomerName,
      customerPhone: testPhone,
      customerEmail: testEmail,
      purchasePackage: true,
      customerPackageId: existingActivePkg.id,
    });
    if (res2.data?.id) createdAppointmentIds.push(res2.data.id);
    assert(res2.success === false, "2. Rejects simultaneous purchasePackage + customerPackageId", JSON.stringify(res2));

    // 3. Test 3: purchasePackage: true on service with packagePrice: null is rejected
    const slot3 = buildFutureVNWindow(47, 10, noPkgService.durationMinutes);
    const res3 = await createBookingAction({
      branchId: branch.id,
      serviceId: noPkgService.id,
      therapistId: therapist.id,
      roomBedId: roomBed.id,
      startTime: slot3.startTime,
      endTime: slot3.endTime,
      customerName: testCustomerName,
      customerPhone: testPhone,
      customerEmail: testEmail,
      purchasePackage: true,
    });
    if (res3.data?.id) createdAppointmentIds.push(res3.data.id);
    assert(res3.success === false, "3. Rejects purchasePackage on service with packagePrice === null", JSON.stringify(res3));

    // 4. Test 4: CRM queries exclude PENDING_PAYMENT packages from customerPackages and _count.customerPackages
    const totalDbPkgs = await prisma.customerPackage.count({ where: { customerId: testCustomer.id } });
    assert(totalDbPkgs === 2, "4.0 Precondition: customer has 2 packages in DB (1 ACTIVE + 1 PENDING_PAYMENT)", `got ${totalDbPkgs}`);
    const crmList = await fetchCustomersForCrm({ search: testPhone });
    const crmCust = crmList.find((c) => c.id === testCustomer.id);
    const crmDetail = await fetchCustomerDetailForCrm(testCustomer.id);

    assert(
      Boolean(crmCust) &&
        crmCust!.customerPackages.every((p) => p.status !== "PENDING_PAYMENT") &&
        crmCust!.customerPackages.length === 1,
      "4a. fetchCustomersForCrm excludes PENDING_PAYMENT from customerPackages",
      `count=${crmCust?.customerPackages.length}, statuses=${crmCust?.customerPackages.map((p) => p.status).join(",")}`
    );
    assert(
      crmCust?._count.customerPackages === 1,
      "4b. fetchCustomersForCrm excludes PENDING_PAYMENT from _count.customerPackages",
      `got ${crmCust?._count.customerPackages}`
    );
    assert(
      Boolean(crmDetail) &&
        crmDetail!.customerPackages.every((p) => p.status !== "PENDING_PAYMENT") &&
        crmDetail!.customerPackages.length === 1,
      "4c. fetchCustomerDetailForCrm excludes PENDING_PAYMENT from customerPackages",
      `count=${crmDetail?.customerPackages.length}, statuses=${crmDetail?.customerPackages.map((p) => p.status).join(",")}`
    );
    assert(
      crmDetail?._count.customerPackages === 1,
      "4d. fetchCustomerDetailForCrm excludes PENDING_PAYMENT from _count.customerPackages",
      `got ${crmDetail?._count.customerPackages}`
    );

    // 5. Test 5: Cancelling the appointment removes the orphan PENDING_PAYMENT package from DB
    if (apt1Id && pendingPkg1Id) {
      await transitionAppointmentStatusTransaction({
        appointmentId: apt1Id,
        newStatus: "CANCELLED",
      });
      const aptAfterCancel = await prisma.appointment.findUnique({ where: { id: apt1Id } });
      const pkgAfterCancel = await prisma.customerPackage.findUnique({ where: { id: pendingPkg1Id } });

      assert(
        aptAfterCancel?.status === "CANCELLED" && aptAfterCancel.customerPackageId === null,
        "5a. Cancelled appointment unlinks customerPackageId"
      );
      assert(
        pkgAfterCancel === null,
        "5b. Cancelling appointment deletes orphan PENDING_PAYMENT CustomerPackage",
        pkgAfterCancel ? `still exists with status ${pkgAfterCancel.status}` : undefined
      );
    } else {
      assert(false, "5. Cancelling appointment removes orphan PENDING_PAYMENT package", "Skipped because Test 1 did not create PENDING_PAYMENT package");
    }

    // 6. Test 6 (extra): Replacing/unlinking PENDING_PAYMENT package via linkPackageToAppointmentTransaction deletes orphan PENDING_PAYMENT
    const slot6 = buildFutureVNWindow(48, 10, service.durationMinutes);
    const res6 = await createBookingAction({
      branchId: branch.id,
      serviceId: service.id,
      therapistId: therapist.id,
      roomBedId: roomBed.id,
      startTime: slot6.startTime,
      endTime: slot6.endTime,
      customerName: testCustomerName,
      customerPhone: testPhone,
      customerEmail: testEmail,
      purchasePackage: true,
    });
    if (res6.data?.id) {
      createdAppointmentIds.push(res6.data.id);
      const apt6Db = await prisma.appointment.findUnique({ where: { id: res6.data.id } });
      const pendingPkg6Id = apt6Db?.customerPackageId || null;
      if (pendingPkg6Id) {
        createdPackageIds.push(pendingPkg6Id);
        await linkPackageToAppointmentTransaction(res6.data.id, existingActivePkg.id);
        const pkg6AfterLink = await prisma.customerPackage.findUnique({ where: { id: pendingPkg6Id } });
        assert(
          pkg6AfterLink === null,
          "6. Re-linking appointment to another package deletes orphan PENDING_PAYMENT CustomerPackage"
        );
      } else {
        assert(false, "6. Re-linking appointment deletes orphan PENDING_PAYMENT package", "No PENDING_PAYMENT package created");
      }
    } else {
      assert(false, "6. Re-linking appointment deletes orphan PENDING_PAYMENT package", res6.error || "Booking failed");
    }

    if (failures.length > 0) {
      console.error(`\nFAILED (${failures.length} assertions):\n - ${failures.join("\n - ")}`);
      process.exitCode = 1;
    } else {
      console.log("\nALL TASK 1 VERIFICATION ASSERTIONS PASSED!");
    }
  } finally {
    // Cleanup all test records
    if (createdAppointmentIds.length > 0) {
      await prisma.staffCommission.deleteMany({
        where: { appointmentId: { in: createdAppointmentIds } },
      });
      await prisma.invoice.deleteMany({
        where: { appointmentId: { in: createdAppointmentIds } },
      });
      await prisma.appointment.deleteMany({
        where: { id: { in: createdAppointmentIds } },
      });
    }
    if (createdPackageIds.length > 0) {
      await prisma.customerPackage.deleteMany({
        where: { id: { in: createdPackageIds } },
      });
    }
    if (createdCustomerId) {
      await prisma.user.deleteMany({ where: { id: createdCustomerId } });
    }
    if (createdNoPkgServiceId) {
      await prisma.service.deleteMany({ where: { id: createdNoPkgServiceId } });
    }
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error("Verification script crashed:", err);
  process.exit(1);
});
