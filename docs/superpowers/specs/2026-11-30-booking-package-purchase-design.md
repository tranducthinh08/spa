# Booking Package Purchase Design

**Date:** 2026-11-30  
**Status:** Approved for planning (Direction 1)

## Intent & Why

Currently, `/booking` Step 2 ([booking-wizard-step2-service.tsx](file:///Users/vking34/Documents/VibeCode/spa/plumeria-spa/src/features/booking/ui/booking-wizard-step2-service.tsx)) only allows customers or staff to book a single treatment session (`singlePrice`) or redeem an already-owned active `CustomerPackage`. Although each service card mentions `packageSessions` and `packagePrice`, there is no UI or backend booking path to select and purchase a treatment package during booking. Package sales currently exist only standalone in `/admin/pos` (`sellPackageAction`) or mid-session in `/admin/appointments` (`registerPackageAndLinkAction`).

Adding **"Mua Thẻ Liệu Trình"** directly into `/booking` Step 2 lets customers and receptionists select a multi-session package (e.g., 5, 10, or 16 sessions), reserve Session 1 in Step 3, and hand off seamlessly to `/admin/pos?appointmentId=...` for payment collection and package activation.

## Constraints

- `/booking` is publicly accessible without staff authentication; therefore, submitting a booking online **must never** emit a `PAID` invoice or activate a `CustomerPackage` with `status: "ACTIVE"`.
- Package purchase requires real payment at the POS cashier (`/admin/pos`) via `BANK_TRANSFER`, `CASH`, or `CARD` (`SUPER_ADMIN`, `BRANCH_MANAGER`, or `RECEPTIONIST` roles).
- Existing `prisma/schema.prisma` models `CustomerPackage.status` as a free `String` (`ACTIVE | EXPIRED | EXHAUSTED`), so introducing `"PENDING_PAYMENT"` requires no destructive schema migration.
- Existing `verify-e2e.ts`, `verify-phase2.ts`, and single-session/active-package checkouts must keep behaving identically.

## Approaches Considered

1. **Pending Package on Appointment + POS Activation (Chosen):** Step 2 adds a `"Mua Thẻ Liệu Trình"` tab. Booking creates a `CustomerPackage` with `status: "PENDING_PAYMENT"` linked to the Session 1 `Appointment`. At `/admin/pos?appointmentId=...`, POS detects `PENDING_PAYMENT`, charges `packagePrice` (minus optional discount), activates the package (`ACTIVE`), deducts Session 1 (`usedSessions: 1`, `remainingSessions: N - 1`), and issues one `PAID` `Invoice`.
   - *Trade-off:* Requires updating `completeAppointmentTransaction`, POS checkout UI, CRM package filters, and cancellation cleanup so unpaid `PENDING_PAYMENT` cards cannot be redeemed or counted as active revenue/inventory.
2. **Standalone Redirect / Lead Capture (Rejected):** Skip Step 3 and either redirect staff to `/admin/pos?tab=packages` or save a lead without booking Session 1. Forces two separate workflows whenever a guest wants to buy a package and start their first session immediately.
3. **Staff-Only Inline Payment at Step 4 (Rejected):** Only enable package purchases when staff is logged in and collect payment details inside `/booking`. Splits the experience between guest and staff and duplicates POS payment/receipt UI.

## Goals, Non-Goals & Anti-Goals

- **Goals:**
  - Customers/staff can choose `"Mua Thẻ Liệu Trình"` in `/booking` Step 2, review package pricing in Step 4, and book Session 1.
  - Staff flows from `/booking` straight into `/admin/pos?appointmentId=...` where POS clearly shows the package purchase + Session 1 checkout, activates the card on payment, and prints an accurate K80 receipt.
  - Cancelling or unlinking an unpaid package appointment cleans up the `PENDING_PAYMENT` card.
- **Non-Goals:** Online payment gateway integration (VNPay/MoMo webhook) during `/booking`; modifying `QuickDispatchModal` or `PlumeriaBookingModal` unless requested separately.
- **Anti-Goals:** Never allow `PACKAGE_REDEMPTION` (`0 ₫`) checkout on an unpaid `PENDING_PAYMENT` package; never surface `PENDING_PAYMENT` cards as active in CRM counts or dashboard KPIs.
