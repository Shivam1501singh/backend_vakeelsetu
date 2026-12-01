# My Help Requests — Implementation Plan (`proceed.md`)

**Database Host:** `ep-weathered-hat-b47xszyr-pooler.c-6.us-east-2.aws.neon.tech`

> [!CAUTION]
> **Production DB Guardrail:** Do **not** create test records on the shared Neon database. All unit tests will use stubbed Prisma. Migration SQL will be generated via `prisma migrate diff` and shown for explicit `"OK"` before running `npx prisma migrate deploy`.

---

## 1. Codebase Findings (`file:line`)

### `HelpRequest` Model (`prisma/schema.prisma:364-390`)
- **Reference ID:** `referenceId String @unique` (`prisma/schema.prisma:366`)
- **Timestamps:** `createdAt DateTime @default(now())` (`prisma/schema.prisma:382`), `updatedAt DateTime @updatedAt` (`prisma/schema.prisma:383`)
- **Subject / Category:** **None** — `HelpRequest` does not have a `subject` or `category` column. Per spec, `subject` will be omitted from list and detail responses.
- **Concern (user text):** `concern String @db.Text` (`prisma/schema.prisma:371`)
- **Submitter fields:** `name String` (`:368`), `email String` (`:369`, already indexed via `@@index([email])` at `:386`), `phoneNumber String @default("")` (`:370`)
- **Status enum:** `status HelpRequestStatus @default(OPEN)` (`prisma/schema.prisma:374`); `enum HelpRequestStatus` (`prisma/schema.prisma:357-362`) has values `OPEN`, `IN_PROGRESS`, `RESOLVED`, `CLOSED`.
- **Staff response:** `response String? @db.Text` (`prisma/schema.prisma:372`), `respondedAt DateTime?` (`prisma/schema.prisma:384`). Responder audit fields: `respondedById`, `respondedByType`, `respondedByName` (`prisma/schema.prisma:376-378`).
- **Owner link:** **None** currently (`userId` and `advocateId` do not exist yet).

### Create Endpoint
- **Route:** `POST /api/help` (`src/routes/help.routes.js:10`, mounted at `/api/help` in `src/server.js:132`)
- **Auth:** Currently public with no auth middleware (`src/routes/help.routes.js:10`). `src/controllers/help.controller.js:9` already checks `validated.email || req.user?.email`, which will now be populated when a valid token is sent via `optionalAuth`.
- **Rate limit:** `helpLimiter` (`src/middleware/rate-limit.middleware.js:54-63`) — 5 requests per 15 minutes per IP.

### Staff / Admin Status Update & Response Paths
- **Single code path:**
  - Route: `PATCH /api/admin/help/:id` (`src/routes/help.routes.js:16`, mounted at `/api/admin/help` in `src/server.js:133`), protected by `requireAuth`, `requirePermission('help:respond')`, `generalLimiter`.
  - Controller: `submitAdminResponse` (`src/controllers/help.controller.js:101-145`).
  - Service: `respondToHelpRequest` (`src/services/help.service.js:171-198`).
- No other code paths modify `HelpRequest.status` or `HelpRequest.response` (the only other `prisma.helpRequest.update` / `updateMany` is in `src/services/email.service.js:826,869` for `acknowledgementEmailSentAt`).

### `User` and `Advocate` Email Verification Fields
- `User` (`prisma/schema.prisma:108-134`): `email String @unique` (`:111`), `emailVerified Boolean @default(true)` (`:116`).
- `Advocate` (`prisma/schema.prisma:220-324`): `email String @unique` (`:230`), `emailVerified Boolean @default(false)` (`:231`).
- **Note on `req.user`:** `getCurrentUserProfile` (`src/services/auth.service.js:839-973`) does **not** currently copy `emailVerified` onto `req.user` for `USER` or `ADVOCATE`. To keep changes strictly inside the help request files, `help.service.js` will read `req.user.emailVerified` if present and otherwise fetch `emailVerified` (and `email`) from `prisma.user` / `prisma.advocate` by `id`.

### Auth Middleware (`src/middleware/auth.middleware.js`)
- `optionalAuth` exists at `src/middleware/auth.middleware.js:50-72`: extracts `auth_token` cookie or `Authorization: Bearer <token>`, verifies JWT, loads `getCurrentUserProfile`, sets `req.user` if valid, and **never returns 401** on missing/invalid tokens.
- `requireAuth` (`src/middleware/auth.middleware.js:4-48`) and `requireRole` (`src/middleware/auth.middleware.js:76-110`):
  - **Important note on `requireRole`:** `requireRole` (`src/middleware/auth.middleware.js:90-92`) explicitly allows `ADMIN` through for any role list. To ensure `ADMIN` and `STAFF` receive `403` on `/api/help/my-requests*`, `help.routes.js` will pair `requireRole('USER', 'ADVOCATE')` with an explicit guard (or controller check) allowing only `USER` and `ADVOCATE`.

---

## 2. Design Overview

### Task 1 — Schema (`prisma/schema.prisma`)
Add nullable ownership and status-transition timestamp columns to `model HelpRequest` (`@@index([email])` already exists at line 386):
```prisma
  userId       String?
  advocateId   String?
  inProgressAt DateTime?
  resolvedAt   DateTime?

  @@index([userId])
  @@index([advocateId])
```
- No backfill of `inProgressAt` / `resolvedAt` for existing rows.

### Task 2 — Link on Create (`POST /api/help`)
- Add `optionalAuth` before `helpController.createRequest` in `src/routes/help.routes.js`.
- In `helpController.createRequest` and `helpService.createHelpRequest`:
  - If `req.user` has role/type `USER` -> set `userId = req.user.id`.
  - If `req.user` has role/type `ADVOCATE` -> set `advocateId = req.user.id`.
  - Otherwise (guest, invalid/missing token, or other roles) -> leave `userId` and `advocateId` as `null`.
- Create request validation and `201` response remain unchanged.

### Task 3 — Status Dates (`respondToHelpRequest` in `src/services/help.service.js`)
- In `respondToHelpRequest(id, { response, status, responder })`:
  - If `status === 'IN_PROGRESS'` and `helpRequest.inProgressAt == null`, set `updateData.inProgressAt = new Date()`.
  - If `(status === 'RESOLVED' || status === 'CLOSED')` and `helpRequest.resolvedAt == null`, set `updateData.resolvedAt = new Date()`.
  - Never overwrite existing `inProgressAt` or `resolvedAt`.
  - All other behaviour and response shapes of `PATCH /api/admin/help/:id` remain unchanged.

### Task 4 — User/Advocate Endpoints (`src/routes/help.routes.js`, `help.controller.js`, `help.service.js`, `help.validator.js`)
- **Auth & Role Guard:** `requireAuth`, `requireRole('USER', 'ADVOCATE')`, plus explicit check rejecting non-`USER`/`ADVOCATE` (e.g., `ADMIN`, `STAFF`) with `403`.
- **Rate Limit:** Per-user `express-rate-limit` (`60` requests per `60_000` ms, keyed by `${role}:${userId}`) returning `429` in `src/routes/help.routes.js`.
- **Owner Filter & Lazy Linking:**
  - Resolve `{ actorType, id, verifiedEmail }`: `verifiedEmail` is non-null only when the account's `emailVerified === true`.
  - `buildOwnerWhere`:
    - `USER`: `userId = id` OR (`userId IS NULL AND advocateId IS NULL AND email = verifiedEmail` case-insensitive) — if `verifiedEmail` is null, only `userId = id`.
    - `ADVOCATE`: same with `advocateId = id`.
  - `linkGuestRequestsByVerifiedEmail`: if `verifiedEmail` is present, run `prisma.helpRequest.updateMany` setting `userId` (or `advocateId`) where `userId: null, advocateId: null, email: { equals: verifiedEmail, mode: 'insensitive' }` on list/detail calls.
- **`GET /api/help/my-requests`:**
  - Query params validated by Zod: `status` (`ALL | RECEIVED | IN_PROGRESS | RESOLVED`, default `ALL`), `search` (trimmed & uppercased; exact or prefix match on `referenceId` via `startsWith` within owner filter), `page` (int >= 1, default `1`), `limit` (int 1..50, default `10`).
  - `counts`: `{ ALL, RECEIVED, IN_PROGRESS, RESOLVED }` across the owner's requests.
  - Ordered by `createdAt: 'desc'`.
  - Whitelist formatter per item: `referenceId`, `submittedAt`, `status`, `statusLabel`, `hasResponse`, `lastUpdatedAt` (`subject` omitted as model has no `subject` field).
- **`GET /api/help/my-requests/:referenceId`:**
  - Param validated by Zod: trim + uppercase, must match `^[A-Z0-9-]{4,30}$`, else `400`.
  - Queried with owner filter + `referenceId`; if not found (including another user's request), return `404` `"Request not found."`.
  - Whitelist formatter: `referenceId`, `submittedAt`, `concern`, `status`, `statusLabel`, `timeline`, `response`, `lastUpdatedAt`.
  - `response`: `null` when `!helpRequest.response`; otherwise `{ from: 'VakeelSetu Support', message: helpRequest.response, respondedAt: helpRequest.respondedAt }`.
  - Never returns `respondedById`, `respondedByType`, `respondedByName`, `userId`, `advocateId`, `acknowledgementEmailSentAt`, `email`, `phoneNumber`, or `name`.

---

## 3. Status Mapping Table

| DB `HelpRequestStatus` | API `status` | API `statusLabel` | Timeline `reached` Steps |
|---|---|---|---|
| `OPEN` | `RECEIVED` | `"Received"` | `RECEIVED` (`true`) |
| `IN_PROGRESS` | `IN_PROGRESS` | `"In progress"` | `RECEIVED` (`true`), `IN_PROGRESS` (`true`) |
| `RESOLVED` | `RESOLVED` | `"Resolved"` | `RECEIVED` (`true`), `IN_PROGRESS` (`true`), `RESOLVED` (`true`) |
| `CLOSED` | `RESOLVED` | `"Resolved"` | `RECEIVED` (`true`), `IN_PROGRESS` (`true`), `RESOLVED` (`true`) |
| *Unknown / unexpected* | `RECEIVED` (+ `console.warn`) | `"Received"` | `RECEIVED` (`true`) |

Timeline `at` timestamps:
- `RECEIVED`: `helpRequest.createdAt`
- `IN_PROGRESS`: `helpRequest.inProgressAt ?? null`
- `RESOLVED`: `helpRequest.resolvedAt ?? null`

---

## 4. Migration SQL

Target migration folder: `prisma/migrations/20261201161000_add_help_request_owner_and_status_dates/migration.sql` (generated via `npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script`).

Expected SQL:
```sql
-- AlterTable
ALTER TABLE "HelpRequest" ADD COLUMN "userId" TEXT,
ADD COLUMN "advocateId" TEXT,
ADD COLUMN "inProgressAt" TIMESTAMP(3),
ADD COLUMN "resolvedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "HelpRequest_userId_idx" ON "HelpRequest"("userId");

-- CreateIndex
CREATE INDEX "HelpRequest_advocateId_idx" ON "HelpRequest"("advocateId");
```

---

## 5. Files to Change

- `prisma/schema.prisma` — add `userId`, `advocateId`, `inProgressAt`, `resolvedAt` and indexes on `userId`, `advocateId` to `HelpRequest`.
- `prisma/migrations/20261201161000_add_help_request_owner_and_status_dates/migration.sql` — additive migration SQL.
- `src/routes/help.routes.js` — add `optionalAuth` to `POST /`; add `GET /my-requests` and `GET /my-requests/:referenceId` with `requireAuth`, `requireRole('USER', 'ADVOCATE')`, explicit USER/ADVOCATE guard, and 60 req/min per-user rate limiter.
- `src/validators/help.validator.js` — add Zod schemas for `myRequestsQuerySchema` and `myRequestReferenceParamSchema`.
- `src/controllers/help.controller.js` — pass optional `userId` / `advocateId` on create; add `listMyRequests` and `getMyRequestDetails`.
- `src/services/help.service.js` — link owner on create; set `inProgressAt`/`resolvedAt` once in `respondToHelpRequest`; add owner filter, lazy verified-email linking, status mapping, timeline builder, whitelist formatters, `listMyHelpRequests`, and `getMyHelpRequestByReferenceId`.
- `README.md` — add **"My Help Requests (tracking)"** documentation & Postman flows.
- `tests/myHelpRequests.test.js` — stubbed Prisma unit tests (no DB writes).

---

## 6. Request / Response Samples

### `GET /api/help/my-requests?status=ALL&search=VSH&page=1&limit=10`
**Response (`200 OK`):**
```json
{
  "success": true,
  "requests": [
    {
      "referenceId": "VSH-5SVQFS",
      "submittedAt": "2026-11-28T11:54:00.000Z",
      "status": "IN_PROGRESS",
      "statusLabel": "In progress",
      "hasResponse": true,
      "lastUpdatedAt": "2026-11-29T06:10:00.000Z"
    }
  ],
  "counts": {
    "ALL": 3,
    "RECEIVED": 1,
    "IN_PROGRESS": 1,
    "RESOLVED": 1
  },
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1,
    "hasNextPage": false
  }
}
```

### `GET /api/help/my-requests/VSH-5SVQFS`
**Response (`200 OK`):**
```json
{
  "success": true,
  "request": {
    "referenceId": "VSH-5SVQFS",
    "submittedAt": "2026-11-28T11:54:00.000Z",
    "concern": "Unable to download payment receipt for my consultation.",
    "status": "IN_PROGRESS",
    "statusLabel": "In progress",
    "timeline": [
      {
        "status": "RECEIVED",
        "label": "Received",
        "reached": true,
        "at": "2026-11-28T11:54:00.000Z"
      },
      {
        "status": "IN_PROGRESS",
        "label": "In progress",
        "reached": true,
        "at": "2026-11-29T06:10:00.000Z"
      },
      {
        "status": "RESOLVED",
        "label": "Resolved",
        "reached": false,
        "at": null
      }
    ],
    "response": {
      "from": "VakeelSetu Support",
      "message": "We are reviewing your transaction and will update you shortly.",
      "respondedAt": "2026-11-29T06:10:00.000Z"
    },
    "lastUpdatedAt": "2026-11-29T06:10:00.000Z"
  }
}
```

### Error Responses
- `400 Bad Request`: invalid `referenceId` format (not `^[A-Z0-9-]{4,30}$`) or invalid query params.
- `401 Unauthorized`: missing or invalid auth token on `/my-requests*`.
- `403 Forbidden`: authenticated as `ADMIN` or `STAFF` (not `USER` or `ADVOCATE`).
- `404 Not Found`: `{ "success": false, "message": "Request not found." }` (missing or belongs to another owner).
- `429 Too Many Requests`: exceeds 60 requests/min per user.

---

## 7. Risks & Mitigations

1. **`requireRole('USER', 'ADVOCATE')` allows `ADMIN` by default:** `src/middleware/auth.middleware.js:90` bypasses role checks for `ADMIN`. Mitigation: add an explicit check after `requireRole('USER', 'ADVOCATE')` in `help.routes.js` so `ADMIN` and `STAFF` both receive `403`.
2. **`emailVerified` not on `req.user`:** `getCurrentUserProfile` omits `emailVerified`. Mitigation: `help.service.js` checks `req.user.emailVerified` if provided, and otherwise queries `prisma.user` / `prisma.advocate` for `emailVerified` before allowing email-based matching or lazy linking.
3. **Production Neon DB:** Never run integration tests or seed/test writes against the shared Neon DB. Unit tests will stub `prisma` methods cleanly. Migration will only run after `migrate diff` SQL is shown and explicitly approved.
4. **Old requests without `inProgressAt`/`resolvedAt`:** Handled by deriving `reached` from current `status` while keeping `at: null` when the timestamp is absent.
