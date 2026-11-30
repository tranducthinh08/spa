# Booking Package Purchase Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable selecting and registering a treatment package (`Mua Thẻ Liệu Trình`) in `/booking` Step 2 together with booking Session 1, then activating the package and collecting payment seamlessly at `/admin/pos`.

**Architecture:** Extend `createBookingAction` to create a `CustomerPackage` in `"PENDING_PAYMENT"` status linked to the booked Session 1 `Appointment`. Update `completeAppointmentTransaction` and `PosCheckoutTerminal` so checking out an appointment linked to a `PENDING_PAYMENT` package collects `service.packagePrice` (via `BANK_TRANSFER`, `CASH`, or `CARD`), activates the card (`ACTIVE`), deducts Session 1 (`usedSessions: 1`, `remainingSessions: total - 1`), creates a `PAID` package invoice (`appointmentId: null`, preserving `metrics-actions.ts` package revenue tracking) alongside the Session 1 `PACKAGE_REDEMPTION` (`0 ₫`) invoice on `appointmentId`, while CRM and cancellation paths isolate/clean up unpaid `PENDING_PAYMENT` records.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript, Prisma ORM 6 (PostgreSQL), Tailwind CSS, Lucide Icons.

**Spec:** [2026-11-30-booking-package-purchase-design.md](file:///Users/vking34/Documents/VibeCode/spa/plumeria-spa/docs/superpowers/specs/2026-11-30-booking-package-purchase-design.md)

## Global Constraints

- `/booking` must never create `PAID` invoices or `ACTIVE` `CustomerPackage` records prior to POS payment.
- `CustomerPackage.status` values are `"ACTIVE" | "PENDING_PAYMENT" | "EXHAUSTED" | "EXPIRED"` (no Prisma schema column changes needed).
- `PACKAGE_REDEMPTION` (`0 ₫`) is strictly forbidden when the linked `CustomerPackage.status === "PENDING_PAYMENT"`.
- Existing single-session bookings (`SINGLE`), active-package redemptions (`REDEEM_PACKAGE`), `scripts/verify-e2e.ts`, and `scripts/verify-phase2.ts` must continue passing without regression.
- All UI copy must be natural Vietnamese matching Plumeria Spa by Royal styling (`#1B3B2B`, `#FED488`, `#C5A059`, `#FAF7F2`).

## Review Focus

1. **Unpaid package redemption bypass:** Attempting to complete or checkout a `PENDING_PAYMENT` appointment with `paymentMethod: "PACKAGE_REDEMPTION"` must throw/return a clear error rather than activating the card for `0 ₫`.
2. **Orphan unpaid packages on cancel or unlink:** Cancelling an appointment (`CANCELLED`), changing its linked package via `linkPackageToAppointmentAction`, or replacing it via `registerPackageAndLinkAction` while its linked package is `PENDING_PAYMENT` must delete that unpaid `CustomerPackage` when no other appointment references it.
3. **CRM & booking visibility isolation:** Unpaid `PENDING_PAYMENT` packages must not appear in `/admin/customers` active package counts/hero cards or in Step 2 `"Dùng Thẻ Có Sẵn"`.
4. **Discount boundary safety on POS package checkout:** Entering negative or oversized `customDiscount` values at POS must clamp `appliedDiscount` to `[0, packagePrice]` so `finalAmount` is never negative or greater than `packagePrice`.
5. **Single-session service guard:** Requesting `purchasePackage: true` for a service without a positive `packagePrice` (or combining `purchasePackage: true` with an existing `customerPackageId`) must fail inside `createBookingAction` validation.

---

### Task 1: Booking Action, Lifecycle Cleanup & CRM Isolation

**Files:**
- Modify: `src/features/booking/actions/booking-actions.ts:13-166`
- Modify: `src/features/appointments/actions/appointment-actions.ts:389-448,618-780`
- Modify: `src/features/crm/actions/customer-actions.ts:31-96`
- Test: `scripts/verify-booking-package-purchase.ts` (Create temporary or permanent verification script)

**Interfaces:**
- Produces in `src/features/booking/actions/booking-actions.ts`:
  - `CreateBookingInput.purchasePackage?: boolean`
  - `createBookingAction(input: CreateBookingInput)` returning `{ success: true, data: { ..., purchasedPackageCode?: string, packageSessions?: number, packagePrice?: number } }`
- Consumes: `prisma.$transaction`, `resolveBranch`, `checkBookingConflict`, `getVNDateString`

- [ ] **Step 1: Write failing verification test for Task 1 invariants**

Create `scripts/verify-booking-package-purchase.ts` testing:
1. `createBookingAction({ ..., purchasePackage: true })` creates an `Appointment` linked to a `CustomerPackage` with `status === "PENDING_PAYMENT"`, `usedSessions === 0`, `remainingSessions === service.packageSessions`.
2. `createBookingAction({ ..., purchasePackage: true, customerPackageId: "..." })` returns `{ success: false }`.
3. `createBookingAction({ ..., purchasePackage: true })` on a service with `packagePrice: null` returns `{ success: false }`.
4. `getCustomersAction` & `getCustomerDetailAction` exclude `PENDING_PAYMENT` packages from `customerPackages` and `_count.customerPackages`.
5. Cancelling (`updateAppointmentStatusAction(aptId, "CANCELLED")`) removes the orphan `PENDING_PAYMENT` package from DB.

- [ ] **Step 2: Run test to verify it fails before implementation**

Run: `cd plumeria-spa && npx tsx scripts/verify-booking-package-purchase.ts`
Expected: FAIL (because `purchasePackage` is ignored and `customerPackageId` is `null`).

- [ ] **Step 3: Implement `purchasePackage` creation in `createBookingAction`**

In `src/features/booking/actions/booking-actions.ts`:
- Add `purchasePackage?: boolean;` to `CreateBookingInput`.
- Inside `prisma.$transaction`:
  - Reject if `input.purchasePackage && input.customerPackageId` (`"Không thể vừa mua thẻ mới vừa dùng thẻ có sẵn trong cùng một yêu cầu."`).
  - If `input.purchasePackage`:
    - Verify `service.packagePrice && service.packagePrice > 0` (else throw `"Dịch vụ này chưa hỗ trợ đăng ký theo gói liệu trình."`).
    - Compute `totalSessions = service.packageSessions || 10`, `expiryDate` (+1 year), `pkgCode = \`PKG-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}\``.
    - Create `CustomerPackage` with `status: "PENDING_PAYMENT"`, `usedSessions: 0`, `remainingSessions: totalSessions`.
    - Set `resolvedCustomerPackageId = createdPkg.id`.
  - Pass `resolvedCustomerPackageId` when creating `Appointment` and return `purchasedPackageCode`, `packageSessions`, `packagePrice` in `data` when `input.purchasePackage`.

- [ ] **Step 4: Implement orphan `PENDING_PAYMENT` cleanup & CRM exclusion**

- In `src/features/appointments/actions/appointment-actions.ts`:
  - Add private helper `cleanupPendingPackageIfOrphaned(tx, packageId, excludeAppointmentId)` that checks if `pkg.status === "PENDING_PAYMENT"` and zero other appointments reference it, then deletes `CustomerPackage`.
  - Call it in `updateAppointmentStatusAction` when `newStatus === "CANCELLED"` (unlink `customerPackageId: null` on the cancelled appointment, then cleanup).
  - Call it in `linkPackageToAppointmentAction` when `apt.customerPackageId` is replaced or set to `null`.
  - Call it in `registerPackageAndLinkAction` if `apt.customerPackageId` previously pointed to a `PENDING_PAYMENT` package.
- In `src/features/crm/actions/customer-actions.ts`:
  - Filter `customerPackages` in `getCustomersAction` and `getCustomerDetailAction` with `where: { status: { not: "PENDING_PAYMENT" } }`.
  - Ensure `_count.customerPackages` counts `{ where: { status: { not: "PENDING_PAYMENT" } } }` (or query active/completed packages consistently).

- [ ] **Step 5: Run Task 1 verification test**

Run: `cd plumeria-spa && npx tsx scripts/verify-booking-package-purchase.ts`
Expected: PASS for all 5 Task 1 assertions (and clean up test records).

---

### Task 2: Transactional POS Activation & Session 1 Deduction

**Files:**
- Modify: `src/features/appointments/model/complete-session.ts:91-274`
- Modify: `src/features/pos/actions/pos-terminal-actions.ts:154-200`
- Test: `scripts/verify-booking-package-purchase.ts` (extend with Task 2 assertions)

**Interfaces:**
- Consumes: `CompleteSessionParams` (`appointmentId`, `paymentMethod`, `discountAmount`, `postSessionFeedback`, `rating`, `healthNotesUpdate`)
- Produces: `SessionCompletionResult` where:
  - `packageDeduction` reflects `{ packageId, usedSessions: 1, remainingSessions: totalSessions - 1, isExhausted }`
  - `invoice` reflects `packagePrice - clampedDiscount` and chosen `paymentMethod` (`CASH | BANK_TRANSFER | CARD`)

- [ ] **Step 1: Extend verification test with Task 2 cases**

Add assertions to `scripts/verify-booking-package-purchase.ts`:
1. Calling `completeAppointmentTransaction({ appointmentId, paymentMethod: "PACKAGE_REDEMPTION" })` on an appointment linked to a `PENDING_PAYMENT` package throws error containing `"chưa thanh toán"`.
2. Calling `completeAppointmentTransaction({ appointmentId, paymentMethod: "BANK_TRANSFER", discountAmount: 500000 })`:
   - Activates `CustomerPackage` to `status === "ACTIVE"`, `usedSessions === 1`, `remainingSessions === totalSessions - 1`.
   - Creates `PAID` package `Invoice` (`appointmentId: null`) with `totalAmount === service.packagePrice`, `discountAmount === 500000`, `finalAmount === service.packagePrice - 500000`, `paymentMethod === "BANK_TRANSFER"`, and returns it in `result.invoice`.
   - Creates `PAID` Session 1 redemption `Invoice` (`appointmentId: apt.id`) with `finalAmount === 0`, `paymentMethod === "PACKAGE_REDEMPTION"`.
   - Creates `StaffCommission` based on `service.singlePrice * rate`.
   - Deducts `ServiceConsumable` from `BranchInventory`.
   - Increments customer `loyaltyPoints` by `250`.
3. Passing `discountAmount: 999999999` or `-100` clamps `finalAmount` within `[0, packagePrice]`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd plumeria-spa && npx tsx scripts/verify-booking-package-purchase.ts`
Expected: FAIL on `PENDING_PAYMENT` check (currently throws `"Thẻ liệu trình liên kết đã hết buổi hoặc không còn hiệu lực"` regardless of payment method).

- [ ] **Step 3: Update `completeAppointmentTransaction` in `src/features/appointments/model/complete-session.ts`**

Inside `prisma.$transaction`:
- Detect `const isPendingPackagePurchase = resolvedPackage?.status === "PENDING_PAYMENT";`.
- When `isPendingPackagePurchase`:
  - If `!paymentMethod || paymentMethod === "PACKAGE_REDEMPTION"`, throw `new Error("Thẻ liệu trình này chưa thanh toán. Vui lòng chọn VietQR, Tiền mặt hoặc Quẹt thẻ để kích hoạt gói và hoàn tất buổi 1.")`.
  - Verify `apt.service.packagePrice && apt.service.packagePrice > 0` (else throw `"Dịch vụ không có đơn giá gói hợp lệ."`).
  - Set `newUsed = 1`, `newRemaining = Math.max(0, resolvedPackage.totalSessions - 1)`, `isExhausted = newRemaining === 0`, and update `CustomerPackage` with `status: isExhausted ? "EXHAUSTED" : "ACTIVE"`, `usedSessions: newUsed`, `remainingSessions: newRemaining`, `purchaseDate: new Date()`, `expiryDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)`.
  - Create Package Purchase `Invoice` (`appointmentId: null`, `invoiceNumber: \`INV-PKG-${...}\``, `totalAmount: packagePrice`, `discountAmount: clampedDiscount`, `finalAmount: packagePrice - clampedDiscount`, `paymentMethod`, `status: "PAID"`, `include: { customer: true, branch: true }`), preserving `metrics-actions.ts` `packageRevenue` aggregation (`appointmentId: null`).
  - Upsert Session 1 Redemption `Invoice` (`appointmentId: apt.id`, `invoiceNumber: \`INV-${...}\``, `totalAmount: serviceAmount`, `discountAmount: serviceAmount`, `finalAmount: 0`, `paymentMethod: "PACKAGE_REDEMPTION"`, `status: "PAID"`).
  - Return the Package Purchase `Invoice` fields (`id`, `invoiceNumber`, `totalAmount`, `discountAmount`, `finalAmount`, `paymentMethod`, `createdAt`, `customer`, `branch`) as `result.invoice` (and include full invoice fields for regular checkouts too so `PosReceiptModal` renders customer, branch, total/discount, and VietQR cleanly immediately on checkout).
  - Increment `loyaltyPoints` by `250` (200 package + 50 session 1).
- Keep existing `ACTIVE` package deduction (`0 ₫`, `PACKAGE_REDEMPTION`) and single-session billing (`apt.service.singlePrice`) paths unchanged.
- In `src/features/pos/actions/pos-terminal-actions.ts` (`checkoutAppointmentAction`): verify `PACKAGE_REDEMPTION` guard rejects `PENDING_PAYMENT` packages early too, and include `customerPackage: { include: { service: true } }` in `getPosTerminalDataAction` appointment includes.

- [ ] **Step 4: Run verification script & existing E2E scripts**

Run: `cd plumeria-spa && npx tsx scripts/verify-booking-package-purchase.ts && npx tsx scripts/verify-e2e.ts`
Expected: Both scripts exit 0 with PASS across all checks.

---

### Task 3: Booking Wizard Step 2, Step 4 & Container UI

**Files:**
- Modify: `src/features/booking/ui/booking-wizard-step2-service.tsx`
- Modify: `src/features/booking/ui/booking-wizard-step4-confirm.tsx`
- Modify: `src/widgets/booking/booking-wizard-container.tsx`

**Interfaces:**
- Consumes: `createBookingAction` (`purchasePackage?: boolean`) from Task 1
- Produces:
  - `BookingMode = "SINGLE" | "BUY_PACKAGE" | "REDEEM_PACKAGE"`
  - `Step2Props`: adds optional `bookingMode?: BookingMode` and `onSelectBookingMode?: (mode: BookingMode, serviceId: string, packageId?: string | null) => void` (preserving backward compatibility with existing `onSelectService` callback)
  - `Step4Props.summary`: adds optional `isPackagePurchase?: boolean`, `packageSessions?: number`, `packagePrice?: number`

- [ ] **Step 1: Add `"Mua Thẻ Liệu Trình"` tab to `BookingWizardStep2Service`**

In `src/features/booking/ui/booking-wizard-step2-service.tsx`:
- Add 3rd tab button `"Mua Thẻ Liệu Trình"` (`BUY_PACKAGE`) with `Sparkles`/`Crown` icon alongside `"Liệu Trình Mới"` (`SINGLE`) and `"Dùng Thẻ Có Sẵn (${customerPackages.length})"` (`REDEEM_PACKAGE`).
- Filter `packageServices = allServices.filter((s) => s.packagePrice && s.packagePrice > 0)`.
- In `"BUY_PACKAGE"` tab, render each package service card showing:
  - Package title, `Gói ${srv.packageSessions} Buổi` badge, `Cabin AI` badge if `requiresAiCabin`
  - Package total price (`formatVND(srv.packagePrice)`), calculated per-session effective price (`formatVND(Math.round(srv.packagePrice / srv.packageSessions))`), and percentage savings badge (`Tiết kiệm ${Math.round((1 - srv.packagePrice / (srv.singlePrice * srv.packageSessions)) * 100)}%`)
  - Selection state (`Đã Chọn Gói ✓` vs `Chọn Mua Thẻ`) calling `onSelectBookingMode?.("BUY_PACKAGE", srv.id, null)` (or falling back cleanly).
- Update Step 2 subtitle to mention single session, buying a multi-session package, or redeeming an existing card.

- [ ] **Step 2: Update `BookingWizardStep4Confirm` summary recap**

In `src/features/booking/ui/booking-wizard-step4-confirm.tsx`:
- Extend `summary` with `isPackagePurchase?: boolean`, `packageSessions?: number`, `packagePrice?: number`.
- When `summary.isPackagePurchase`:
  - Show badge `"Mua Thẻ ${summary.packageSessions} Buổi + Đặt Buổi 1"`.
  - Display `${formatVND(summary.packagePrice || 0)}` and helper note `"Thanh toán trọn gói & kích hoạt thẻ (còn ${Math.max(0, (summary.packageSessions || 1) - 1)} buổi sau buổi 1) tại Thu Ngân POS"`.

- [ ] **Step 3: Wire `bookingMode` state in `BookingWizardContainer`**

In `src/widgets/booking/booking-wizard-container.tsx`:
- Track `bookingMode: "SINGLE" | "BUY_PACKAGE" | "REDEEM_PACKAGE"` (default `"REDEEM_PACKAGE"` when `initialPackageId` is present, else `"SINGLE"`).
- When `bookingMode === "BUY_PACKAGE"`:
  - Ensure `selectedServiceId` points to a service with `packagePrice > 0` when switching into `"BUY_PACKAGE"` tab (auto-pick first `packageService` if current service has no `packagePrice`).
  - Pass `purchasePackage: true` and `customerPackageId: undefined` to `createBookingAction`.
  - Pass `isPackagePurchase: true`, `packageSessions: currentService?.packageSessions`, `packagePrice: currentService?.packagePrice` to `BookingWizardStep4Confirm`.
  - On confirmation screen (`bookingSuccessData`), display package purchase info (`Gói ${bookingSuccessData.packageSessions} buổi • Chờ thanh toán tại POS`) if `bookingSuccessData.purchasedPackageCode` is present.

- [ ] **Step 4: Run TypeScript check**

Run: `cd plumeria-spa && npx tsc --noEmit`
Expected: Exit code 0 with 0 TypeScript errors.

---

### Task 4: POS Checkout, Receipt & Dispatch Inspector Integration

**Files:**
- Modify: `src/widgets/pos/pos-checkout-terminal.tsx`
- Modify: `src/widgets/pos/pos-receipt-modal.tsx`
- Modify: `src/widgets/appointments/appointment-inspector.tsx`

**Interfaces:**
- Consumes: `Appointment.customerPackage` (`status === "PENDING_PAYMENT"`), `checkoutAppointmentAction` from Task 2

- [ ] **Step 1: Update `PosCheckoutTerminal` for `PENDING_PAYMENT` packages**

In `src/widgets/pos/pos-checkout-terminal.tsx`:
- Detect `isPendingPackagePurchase = selectedApt?.customerPackage?.status === "PENDING_PAYMENT"`.
- Compute `billBaseAmount`: `isPendingPackagePurchase ? (selectedApt?.customerPackage?.service?.packagePrice || selectedApt?.service?.packagePrice || 0) : servicePrice`.
- In `getDefaultPaymentMethod(apt)`: if `apt?.customerPackage?.status === "PENDING_PAYMENT"`, default to `"BANK_TRANSFER"` (NOT `"PACKAGE_REDEMPTION"`).
- In `isEligibleForPackage`: return `false` when `isPendingPackagePurchase` so `"Trừ Thẻ Gói"` is disabled for unpaid packages.
- Compute `appliedDiscount`: when `isPendingPackagePurchase`, use `Math.min(billBaseAmount, Math.max(0, customDiscount))` and show a `"Chiết khấu khuyến mại gói (VND)"` input; otherwise preserve existing VIP auto-tier discount behavior.
- Show an amber/emerald callout card: `"Đăng Ký Mua Thẻ ${totalSessions} Buổi • Thu tiền kích hoạt gói & trừ Buổi 1 (Còn ${totalSessions - 1} buổi)"`.
- On left-hand appointment cards, display `formatVND(apt.service.packagePrice)` and badge `"Mua Gói + Buổi 1"` when `apt.customerPackage?.status === "PENDING_PAYMENT"`.

- [ ] **Step 2: Update `PosReceiptModal` and `AppointmentInspector`**

- In `src/widgets/pos/pos-receipt-modal.tsx`:
  - When `invoice.appointmentId == null` (package purchase invoice from either `sellPackageAction` or booking package activation), render `"Gói Liệu Trình Hoàng Gia"` (or `invoice.packageLabel` if attached) and show `discountAmount` with label `"Chiết khấu khuyến mại:"`.
- In `src/widgets/appointments/appointment-inspector.tsx`:
  - Detect `const isPendingPackage = linkedPackage?.status === "PENDING_PAYMENT";`.
  - When `isPendingPackage`, style the package card amber (`"Thẻ Chờ Thanh Toán Tại POS • ${formatVND(appointment.service?.packagePrice || 0)}"`) instead of `"Hóa đơn thu: 0 ₫"`.
  - In `handleStatusChange("COMPLETED")`, pass `linkedPackage && !isPendingPackage ? "PACKAGE_REDEMPTION" : paymentMethod` so inline completion of a pending package uses the cashier payment method instead of failing on `PACKAGE_REDEMPTION`.

- [ ] **Step 3: Run TypeScript check and production build**

Run: `cd plumeria-spa && npx tsc --noEmit && npm run build`
Expected: Both pass with exit code 0.

---

### Task 5: End-to-End Verification & Cleanup

**Files:**
- Test: `scripts/verify-booking-package-purchase.ts`
- Test: Live UI on local server (`http://localhost:3055`)

- [ ] **Step 1: Run full backend verification suite**

Run: `cd plumeria-spa && npx tsx scripts/verify-booking-package-purchase.ts && npx tsx scripts/verify-v2-auth-and-services.ts && npx tsx scripts/verify-e2e.ts`
Expected: All assertions pass and no orphan test data remains in DB.

- [ ] **Step 2: Run full typecheck & Next.js build**

Run: `cd plumeria-spa && npx tsc --noEmit && npm run build`
Expected: Exit code 0.

- [ ] **Step 3: Verify live UI flow via browser**

Walk through `/booking` → Bước 2 (`Mua Thẻ Liệu Trình`) → Bước 3 → Bước 4 → `Xác Nhận & Mở Thu Ngân POS` → `/admin/pos?appointmentId=...` → confirm `packagePrice`, `BANK_TRANSFER` checkout, receipt modal shows `Mua Gói ... (Đã gồm Buổi 1)`, `/admin/customers` shows active package with `1/N` used, then clean up test customer via Delete Customer UI.

- [ ] **Step 4: Commit cleanly**

Commit only verified source and plan files with clear commit message.
