# Proceed Plan: Consultancy Coupon Codes

**Database Host:** `ep-weathered-hat-b47xszyr-pooler.c-6.us-east-2.aws.neon.tech`

> [!IMPORTANT]
> **Production DB Safety:** No test records will be created on the shared Neon database. All unit tests will stub Prisma and Razorpay. Migration will only run after explicit "OK" on the SQL below (post `pg_dump` backup).

---

## 1. Codebase Findings (`file:line`)

1. **Consultancy Package Pricing & Amount Computation**
   - `src/config/consultancyPricing.js:13-22`: `CONSULTANCY_PACKAGES` defines prices in INR: `CALL` (`15` → ₹199, `30` → ₹499) and `VIDEO_CALL` (`15` → ₹499, `30` → ₹899).
   - `src/config/consultancyPricing.js:32-48`: `getConsultancyPrice(callType, duration)` validates and returns the INR price.
   - `src/controllers/payment.controller.js:44`: Checkout computes `amountInPaise = getConsultancyPrice(validated.callType, validated.duration) * 100`.

2. **`POST /api/user/consultancy/checkout`**
   - Route: `src/routes/payment.routes.js:15-21` (`requireAuth`, `requireRole('USER')`, `generalLimiter`) mounted at `/api/user/consultancy/checkout` (`src/server.js:148`).
   - Body validation: `src/controllers/payment.controller.js:43` uses `createConsultancyRequestSchema` (`src/validators/consultancy.validator.js:4-16`: `{ callType, duration, phoneNumber, email }` with `.strict()`).
   - Order reuse on retry: `src/controllers/payment.controller.js:48-115` queries `prisma.payment.findFirst` for `{ userId, callType, duration, status: { in: ['CREATED', 'PROCESSING', 'FAILED'] }, expiresAt: { gt: now } }`, calls `syncPaymentFromRazorpay`, and:
     - `PAID` (`:63-71`) → returns 200 `ALREADY_PAID`
     - `PROCESSING` (`:73-80`) → returns 409 `PAYMENT_PROCESSING`
     - `CREATED` or `FAILED` (`:82-114`) → updates `phoneNumber`/`email` and returns 200 reusing `razorpayOrderId`.

3. **`Payment` Model**
   - `prisma/schema.prisma:778-814`: `amount Int` (paise), `currency String @default("INR")`, `purpose PaymentPurpose @default(CONSULTANCY)`, `callType ConsultancyCallType?`, `duration Int?`, `phoneNumber String`, `email String`, `status PaymentStatus @default(CREATED)`, `razorpayOrderId String @unique`, `consultancyRequestId String? @unique`, `advocateBookingId String? @unique`.

4. **`syncPaymentFromRazorpay` (Consultancy PAID & `ConsultancyRequest` creation)**
   - `src/services/payment.service.js:114-543`: Fetches Razorpay attempts, upserts `PaymentAttempt`, locks `Payment` row (`SELECT ... FOR UPDATE` at `:204-208`).
   - Consultancy PAID branch (`:325-355`): Creates `ConsultancyRequest` via `createConsultancyWithUniqueBookingId` with `price: Number(currentPayment.amount) / 100`, computes `refundEligibleAt`, and updates `Payment` to `PAID` with `consultancyRequestId`.
   - Duplicate captured attempts (`:360-383`): Auto-refunds `capturedAttempts.slice(1)` and marks attempt `DUPLICATE_REFUNDED`.
   - Email trigger (`:522-540`): Calls `sendConsultancyConfirmationEmail(freshPayment.consultancyRequestId)`.

5. **Consultancy Refund Path**
   - `src/controllers/payment.controller.js:572-731`: `adminRefundPayment` checks eligibility (`COMPLETED` blocked, 7-working-day SLA unless Main Admin `force: true`) and refunds `amount: payment.amount` (`:678`) via `rzpClient.payments.refund(...)`. It already refunds the actual charged amount.

6. **Response Builders (My Bookings / My Payments / Admin Payments)**
   - My Bookings: `src/services/myBookings.service.js:6-94` (`formatConsultancyBooking`) and `:99-147` (`formatProcessingPaymentBooking`) — `payment.amount` is in rupees (`payment.amount / 100`).
   - My Payments: `src/controllers/payment.controller.js:295-341` (`getUserPayments`) uses `formatPayment` (`src/services/payment.service.js:85-96`), which spreads `...payment` (`amount` in paise) and adds `amountRupees`.
   - Admin Payments: `src/controllers/payment.controller.js:347-502` (`adminListPayments`) and `:508-566` (`adminGetPaymentById`) both use `formatPayment`.

7. **Consultancy Confirmation Email**
   - Data loader: `src/services/email.service.js:348-427` (`sendConsultancyConfirmationEmail`) loads `consultancy` with `payment` and `user`.
   - Template: `src/templates/bookingEmail.template.js:348-452` (`consultancyBookedUserTemplate`) builds `detailRows` (`:388-394`) and `textLines` (`:432-447`) ending with `Amount paid`.

8. **RBAC Seed & `requirePermission`**
   - Seed: `prisma/seedRbac.js:3-87` (`DEFAULT_PERMISSIONS`).
   - Middleware: `src/middleware/auth.middleware.js:121-155` (`requirePermission`) grants immediate access if `ADMIN` (`:135`), otherwise checks `checkUserPermission(req.user.id, permissions, req.user.type)`.

---

## 2. Adapted Design

### Schema & Relations (`prisma/schema.prisma`)
- Add `Coupon` model (`id`, `code @unique`, `description?`, `discountType`, `percentOff?`, `flatAmountPaise?`, `maxDiscountPaise?`, `perUserLimit @default(1)`, `isActive @default(true)`, `deletedAt?`, `createdBy?`, `updatedBy?`, `createdAt`, `updatedAt`, `@@index([isActive, deletedAt])`) with relations `redemptions CouponRedemption[]` and `payments Payment[]`.
- Add `CouponRedemption` model (`id`, `couponId`, `userId`, `paymentId @unique`, `discountPaise`, `createdAt`, `@@index([couponId, userId])`) with relations to `Coupon`, `User`, and `Payment`.
- Add nullable fields on `Payment`: `originalAmountPaise Int?`, `discountPaise Int?`, `couponId String?`, `couponCode String?`, plus `coupon Coupon?`, `couponRedemption CouponRedemption?`, and `@@index([couponId])`.
- Add `couponRedemptions CouponRedemption[]` on `User`.

### `src/services/coupon.service.js` (Only new service file)
- `normalizeCode(code)`: `String(code || '').trim().toUpperCase()`.
- `calculateDiscount(coupon, pricePaise)`:
  - `PERCENT`: `Math.floor((pricePaise * coupon.percentOff) / 100)`, capped by `coupon.maxDiscountPaise` if set.
  - `FLAT`: `coupon.flatAmountPaise`.
  - If `pricePaise - discountPaise < 100` (₹1 minimum): `{ applicable: false, discountPaise: 0, finalPaise: pricePaise, reason: 'COUPON_NOT_APPLICABLE' }`.
  - Otherwise `{ applicable: true, discountPaise, finalPaise: pricePaise - discountPaise, reason: null }`.
- `validateCouponForUser({ code, userId, pricePaise })`:
  - Checks: exists & `deletedAt === null` (`COUPON_INVALID`), `isActive === true` (`COUPON_INACTIVE`), `CouponRedemption.count({ where: { couponId, userId } }) < perUserLimit` (`COUPON_LIMIT_REACHED`), and `calculateDiscount` applicable (`COUPON_NOT_APPLICABLE`).
- `couponLabel(coupon)`: e.g. `"50% off (up to ₹200)"`, `"50% off"`, or `"₹100 off"`.
- `listAvailableOffersForUser(userId)`: fetches active non-deleted coupons, counts user's redemptions, filters to `remainingUses > 0` AND applicable to at least one package in `CONSULTANCY_PACKAGES` (`[19900, 49900, 89900]`).
- Admin CRUD helpers: `listAdminCoupons`, `createAdminCoupon`, `updateAdminCoupon` (blocks `code` change with 409 if `redemptions` count > 0), `toggleAdminCouponStatus`, `softDeleteAdminCoupon`, `listAdminCouponRedemptions`.

### User Endpoints
1. `GET /api/user/consultancy/offers` (`consultancy.routes.js` → `consultancy.controller.js`)
2. `POST /api/user/consultancy/coupon/preview` (`consultancy.routes.js` → `consultancy.controller.js`, with `couponPreviewLimiter`: 20 req/min keyed by `req.user?.id || req.ip`)
3. `POST /api/user/consultancy/checkout` (`payment.controller.js`):
   - Accepts optional `couponCode` (extended on `createConsultancyRequestSchema`).
   - Checks `existingActivePayment` for `PAID` (200 `ALREADY_PAID`) and `PROCESSING` (409 `PAYMENT_PROCESSING`).
   - Computes `originalAmountPaise` from `getConsultancyPrice` (ignores any client amounts).
   - If `couponCode` provided, validates via `validateCouponForUser` (returns 400 `{ success: false, valid: false, code, message }` on failure).
   - Reuse check: if `existingActivePayment` is `CREATED` or `FAILED` AND `(synced.couponCode || null) === (appliedCouponCode || null)` AND `synced.amount === finalPaise`, reuse order and update contact fields.
   - Otherwise, if `synced?.status === 'CREATED'` and `synced.attempts?.length === 0`, mark old `Payment` as `EXPIRED`, then create a new Razorpay order with `amount: finalPaise` and store `originalAmountPaise`, `discountPaise`, `couponId`, `couponCode` on `Payment`.
   - Response `checkout` adds `originalAmount`, `discount`, `couponCode` (rupees, `null`/`0` when no coupon).

### Redemption on PAID & Refunds
- In `syncPaymentFromRazorpay` (`src/services/payment.service.js`), inside the `CONSULTANCY` PAID transaction:
  - If `currentPayment.couponId` is set, count existing `CouponRedemption` for `(couponId, userId)`; if `>= perUserLimit`, log `console.warn` and still honour the payment.
  - Create `CouponRedemption` (catching `P2002` on `paymentId` for idempotency across verify/webhook/cron).
- Duplicate attempts (`DUPLICATE_REFUNDED`) do not create redemptions.
- Refunds (`adminRefundPayment`) refund `payment.amount` (already the discounted amount) and do not delete `CouponRedemption`.

### Displays & Email
- `formatPayment` (`src/services/payment.service.js`): keep all existing fields (`amount` in paise, `amountRupees` in rupees) and add `originalAmount` (rupees, `originalAmountPaise / 100` or `null`), `discount` (rupees, `discountPaise / 100` or `0`), `couponCode` (`couponCode || null`).
- `myBookings.service.js` (`formatConsultancyBooking`, `formatProcessingPaymentBooking`): add `originalAmount`, `discount`, `couponCode` (rupees, `null`/`0` when no coupon) to `payment`.
- `consultancyBookedUserTemplate` (`src/templates/bookingEmail.template.js`): when `payment?.discountPaise > 0 && payment?.couponCode`, insert `"Package price"` and `"Coupon (<code>)"` (`−₹X.XX`) rows before `"Amount paid"`.

### Admin Endpoints (`coupons:manage`)
- Seed `coupons:manage` in `prisma/seedRbac.js`.
- Mount in `src/routes/admin.routes.js` with `requireAuth, requirePermission('coupons:manage'), generalLimiter`:
  - `GET /api/admin/coupons`
  - `POST /api/admin/coupons`
  - `PATCH /api/admin/coupons/:id`
  - `PATCH /api/admin/coupons/:id/status`
  - `DELETE /api/admin/coupons/:id`
  - `GET /api/admin/coupons/:id/redemptions`

---

## 3. Migration SQL (Additive Only)

Folder: `prisma/migrations/<YYYYMMDDHHMMSS>_add_consultancy_coupons/migration.sql`

```sql
-- CreateTable
CREATE TABLE "Coupon" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "discountType" TEXT NOT NULL,
    "percentOff" INTEGER,
    "flatAmountPaise" INTEGER,
    "maxDiscountPaise" INTEGER,
    "perUserLimit" INTEGER NOT NULL DEFAULT 1,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Coupon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CouponRedemption" (
    "id" TEXT NOT NULL,
    "couponId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "discountPaise" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CouponRedemption_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN "originalAmountPaise" INTEGER,
ADD COLUMN "discountPaise" INTEGER,
ADD COLUMN "couponId" TEXT,
ADD COLUMN "couponCode" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Coupon_code_key" ON "Coupon"("code");

-- CreateIndex
CREATE INDEX "Coupon_isActive_deletedAt_idx" ON "Coupon"("isActive", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CouponRedemption_paymentId_key" ON "CouponRedemption"("paymentId");

-- CreateIndex
CREATE INDEX "CouponRedemption_couponId_userId_idx" ON "CouponRedemption"("couponId", "userId");

-- CreateIndex
CREATE INDEX "Payment_couponId_idx" ON "Payment"("couponId");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CouponRedemption" ADD CONSTRAINT "CouponRedemption_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CouponRedemption" ADD CONSTRAINT "CouponRedemption_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CouponRedemption" ADD CONSTRAINT "CouponRedemption_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
```

---

## 4. Files to Change

- **New:** `src/services/coupon.service.js`
- **New:** `prisma/migrations/<YYYYMMDDHHMMSS>_add_consultancy_coupons/migration.sql`
- **Modified:**
  - `prisma/schema.prisma`
  - `prisma/seedRbac.js`
  - `src/middleware/rate-limit.middleware.js`
  - `src/validators/consultancy.validator.js`
  - `src/validators/admin.validator.js`
  - `src/routes/consultancy.routes.js`
  - `src/controllers/consultancy.controller.js`
  - `src/controllers/payment.controller.js`
  - `src/services/payment.service.js`
  - `src/services/myBookings.service.js`
  - `src/templates/bookingEmail.template.js`
  - `src/routes/admin.routes.js`
  - `src/controllers/admin.controller.js`
  - `README.md`

---

## 5. Request / Response Samples

### `GET /api/user/consultancy/offers`
```json
{
  "success": true,
  "data": [
    {
      "code": "FIRST50",
      "description": "50% off your first consultation",
      "label": "50% off (up to ₹200)",
      "discountType": "PERCENT",
      "percentOff": 50,
      "flatAmount": null,
      "maxDiscount": 200,
      "remainingUses": 1
    }
  ]
}
```

### `POST /api/user/consultancy/coupon/preview`
Request:
```json
{ "callType": "VIDEO_CALL", "duration": 30, "couponCode": "first50" }
```
Response (200):
```json
{
  "success": true,
  "valid": true,
  "coupon": { "code": "FIRST50", "label": "50% off (up to ₹200)" },
  "originalAmount": 899,
  "discount": 200,
  "finalAmount": 699
}
```
Response (400):
```json
{
  "success": false,
  "valid": false,
  "code": "COUPON_LIMIT_REACHED",
  "message": "You have already used this coupon the maximum number of times."
}
```

### `POST /api/user/consultancy/checkout` (with `couponCode`)
Request:
```json
{
  "callType": "VIDEO_CALL",
  "duration": 30,
  "phoneNumber": "9876543210",
  "email": "user@example.com",
  "couponCode": "FIRST50"
}
```
Response (201):
```json
{
  "success": true,
  "checkout": {
    "checkoutId": "...",
    "razorpayOrderId": "order_...",
    "amount": 69900,
    "currency": "INR",
    "originalAmount": 899,
    "discount": 200,
    "couponCode": "FIRST50",
    "keyId": "rzp_...",
    "status": "CREATED",
    "expiresAt": "...",
    "package": { "callType": "VIDEO_CALL", "duration": 30, "price": 699 },
    "prefill": { "name": "...", "email": "user@example.com", "contact": "9876543210" }
  }
}
```

### `POST /api/admin/coupons`
Request:
```json
{
  "code": "FIRST50",
  "description": "50% off your first consultation",
  "discountType": "PERCENT",
  "percentOff": 50,
  "maxDiscount": 200,
  "perUserLimit": 1,
  "isActive": true
}
```

---

## 6. Risks & Mitigations

1. **Concurrent checkout race exceeding `perUserLimit`:** Two checkouts opened simultaneously before either is PAID could both validate `redemptions < perUserLimit`. Mitigation: On PAID in `syncPaymentFromRazorpay`, still honour the payment, create `CouponRedemption`, and log a warning.
2. **Idempotency across verify / webhook / cron:** `CouponRedemption.paymentId` is `@unique` and created inside the `FOR UPDATE` transaction; `P2002` is safely ignored if already created.
3. **Order reuse vs coupon change:** Expiring an old `CREATED` (no attempts) order only happens *after* the new coupon passes validation, preventing a failed coupon typo from invalidating an existing valid checkout.
4. **Production DB safety:** All migrations are strictly additive (`CREATE TABLE`, `ADD COLUMN`, `CREATE INDEX`, `ADD CONSTRAINT`). No `DROP` or `ALTER COLUMN`.
