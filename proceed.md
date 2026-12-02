# Advocate Documents — Implementation Plan (`proceed.md`)

**Database Host:** `ep-weathered-hat-b47xszyr-pooler.c-6.us-east-2.aws.neon.tech`
**Installed Cloudinary SDK:** `cloudinary@2.10.0`

> [!CAUTION]
> **Production DB & Storage Guardrails:**
> - Do **not** create test records on the shared Neon database.
> - Do **not** perform real Cloudinary uploads in tests (stub Cloudinary & Prisma).
> - Migration SQL will be generated via `prisma migrate diff` and shown for explicit `"OK"` before running `npx prisma migrate deploy`.

---

## 1. Codebase Findings (`file:line`)

### Complete Profile Flow (`src/controllers/advocate.profile.controller.js`, `src/routes/advocate.profile.routes.js`)
- **`GET /api/advocate/profile`** (`advocate.profile.routes.js:13`) → `getProfile` (`advocate.profile.controller.js:178-235`):
  - Destructures `passwordHash`, `aadhaarNumber`, `officePhotoPublicId`, `pendingOfficeChange`, `pendingProfileChange` out of `advocate` and spreads `...safeAdvocate`.
  - **Important:** Because it spreads `...safeAdvocate`, all 6 new document columns (`*PublicId`, `*Format`, `*UploadedAt`) must also be destructured out and replaced by the formatted `documents` object.
- **`PATCH /api/advocate/profile`** (`advocate.profile.routes.js:15-23`) → `updateProfile` (`advocate.profile.controller.js:582-888`): accepts JSON or `multipart/form-data` (`profilePhoto`, `officePhoto`).
- **`POST /api/advocate/profile/photo`** (`advocate.profile.routes.js:24`) → `uploadProfilePhoto` (`advocate.profile.controller.js:894-1030`): validates via `validateUploadedPhoto(req.file)`.
- **`POST /api/advocate/profile/submit-for-approval`** (`advocate.profile.routes.js:25`) → `submitForApproval` (`advocate.profile.controller.js:259-342`):
  - Checks `checkIsProfileComplete(advocate)` (`:240-253`). If incomplete, returns `400` `{ success: false, message: 'Please complete your Advocate profile before submitting it for approval' }`.
  - Existing `missingFields` convention in codebase (`src/services/auth.service.js:476`, `src/controllers/advocate.auth.controller.js:222-226`) returns `{ success: false, message, missingFields: [...] }`.
- **`validateUploadedPhoto(file)`** (`advocate.profile.controller.js:60-73`):
  - Allowed MIME types: `image/jpeg`, `image/jpg`, `image/png`, `image/webp`.
  - Max size: `5 * 1024 * 1024` (5 MB).

### Cloudinary Service & SDK Proof (`src/services/cloudinary.service.js`, `cloudinary@2.10.0`)
- `uploadBufferToCloudinary` (`cloudinary.service.js:16-43`) uses `cloudinary.uploader.upload_stream({ folder, resource_type: 'image' }, ...)`.
- `deleteFromCloudinary` (`cloudinary.service.js:50-57`) calls `cloudinary.uploader.destroy(publicId)`.
- **Private upload & 10-minute expiring signed URL proof from `cloudinary@2.10.0`:**
  - `node_modules/cloudinary/lib/utils/index.js:1212-1222`:
    ```js
    function private_download_url(public_id, format, options = {}) {
      let params = exports.sign_request({
        timestamp: options.timestamp || exports.timestamp(),
        public_id: public_id,
        format: format,
        type: options.type,
        attachment: options.attachment,
        expires_at: options.expires_at
      }, options);
      return exports.api_url("download", options) + "?" + querystring.stringify(params);
    }
    ```
  - `node_modules/cloudinary/types/index.d.ts:971-976`:
    `private_download_url(publicID: string, format: string, options: Partial<{ resource_type: ResourceType; type: DeliveryType; expires_at: number; attachment: boolean; }>)`
  - **Upload:** `cloudinary.uploader.upload_stream({ folder: \`advocates/documents/\${advocateId}\`, resource_type: 'image', type: 'private' }, ...)` returns `public_id` and `format`.
  - **View URL (10-min expiry):** `cloudinary.utils.private_download_url(publicId, format, { resource_type: 'image', type: 'private', expires_at: Math.floor(Date.now() / 1000) + 600 })`.
  - **Delete:** `cloudinary.uploader.destroy(publicId, { resource_type: 'image', type: 'private' })`.
  - **Open Question Answer:** Installed `cloudinary@2.10.0` natively supports `type: 'private'` uploads and `cloudinary.utils.private_download_url` with `expires_at` (no fallback proxy needed).

### Admin Advocate Review Endpoints (`src/routes/admin.routes.js`, `src/controllers/admin.controller.js`)
- `GET /api/admin/advocates` (`admin.routes.js:29`, perm `advocates:view`) → `listAdvocates` (`admin.controller.js:669-727`)
- `GET /api/admin/advocates/pending` (`admin.routes.js:26`, perm `advocates:view`) → `listPendingAdvocates` (`admin.controller.js:733-795`)
- `GET /api/admin/advocates/rejected` (`admin.routes.js:27`, perm `advocates:view`) → `listRejectedAdvocates` (`admin.controller.js:962-1054`)
- `GET /api/admin/advocates/:advocateId` (`admin.routes.js:30`, perm `advocates:view`) → `getAdvocateReviewProfile` (`admin.controller.js:1060-1097`) via `formatAdvocateReviewData` (`admin.controller.js:894-956`)
- `PATCH /api/admin/advocates/:advocateId/approve` (`admin.routes.js:35`, perm `advocates:approve`)
- `PATCH /api/admin/advocates/:advocateId/reject` (`admin.routes.js:36`, perm `advocates:reject`)

### Public Profile/List & Account Deletion
- **Public list/detail** (`src/services/advocate.service.js:132-702`): `listAdvocates` uses explicit `select: selectFields`; `getAdvocateDetailsPublic` returns an explicit object literal. Neither exposes raw columns.
- **Deletion cleanup** (`src/services/advocateDeletion.service.js:152-192`): `finalizeAdvocateDeletion` wraps each `deleteImageFolder(...)` in `try/catch` inside the transaction without failing deletion on cleanup errors.

---

## 2. Design Overview

### Task 1 — Schema (`prisma/schema.prisma`)
Add 6 nullable columns to `model Advocate`:
```prisma
  barCouncilIdCardPublicId        String?
  barCouncilIdCardFormat          String?
  barCouncilIdCardUploadedAt      DateTime?
  enrollmentCertificatePublicId   String?
  enrollmentCertificateFormat     String?
  enrollmentCertificateUploadedAt DateTime?
```

### Task 2 — Upload Endpoint (`POST /api/advocate/profile/documents`)
- Route in `src/routes/advocate.profile.routes.js`:
  `router.post('/documents', generalLimiter, upload.fields([{ name: 'barCouncilIdCard', maxCount: 1 }, { name: 'enrollmentCertificate', maxCount: 1 }]), advocateProfileController.uploadDocuments);`
- Controller `uploadDocuments`:
  1. Require `req.user?.type === 'advocate'` (else `403`).
  2. Require at least one of `barCouncilIdCard` or `enrollmentCertificate` in `req.files` (else `400` `"Please upload at least one document."`).
  3. Fetch advocate; if not found → `404`.
  4. If `advocate.approvalStatus === 'APPROVED'` → `409` `"Documents can't be changed after your profile is approved."`.
  5. Validate each provided file with `validateUploadedPhoto(file)`; on failure return `400` with field-specific message (e.g. `Bar Council ID card: ...` / `Enrollment certificate: ...`).
  6. Upload each provided file via `uploadPrivateImageToCloudinary(file.buffer, advocate.id)` into `advocates/documents/${advocate.id}`.
  7. In one `prisma.advocate.update`, save `*PublicId`, `*Format`, `*UploadedAt` for the uploaded field(s).
  8. **After** DB update succeeds, delete replaced previous private asset(s) via `deletePrivateImageFromCloudinary(oldPublicId)` (best-effort, errors logged without failing request and without logging `publicId` or URLs).
  9. Return `200` `{ success: true, message: 'Documents uploaded.', documents: formatAdvocateDocuments(updatedAdvocate) }`.

### Task 3 — Submit for Approval (`submitForApproval`)
- Keep `checkIsProfileComplete(advocate)` untouched.
- In `submitForApproval` (for non-APPROVED advocates):
  - Compute `missingFields` across profile completeness fields + `barCouncilIdCard` (`!advocate.barCouncilIdCardPublicId`) + `enrollmentCertificate` (`!advocate.enrollmentCertificatePublicId`).
  - If `missingFields.length > 0`, return `400` `{ success: false, message: 'Please complete your Advocate profile before submitting it for approval', missingFields }`.

### Task 4 — Viewing (`formatAdvocateDocuments`)
- Shared helper `formatAdvocateDocuments(advocate)` (exported from `advocate.profile.controller.js` and reused in `admin.controller.js`):
  - For each document (`barCouncilIdCard`, `enrollmentCertificate`):
    - If `publicId` & `format` exist: generate 10-min signed URL (`expires_at = Math.floor(Date.now() / 1000) + 600`, `viewUrlExpiresAt = new Date(expiresAt * 1000).toISOString()`).
    - Else: `{ uploaded: false, uploadedAt: null, viewUrl: null, viewUrlExpiresAt: null }`.
  - `canChange: advocate.approvalStatus !== 'APPROVED'`.
- **Where used:**
  - `GET /api/advocate/profile` (and `updateProfile` / `uploadProfilePhoto` safe responses): strip raw 6 document columns, include `documents: formatAdvocateDocuments(advocate)`.
  - `GET /api/admin/advocates/:advocateId` (`formatAdvocateReviewData`): strip raw 6 document columns, include `documents: formatAdvocateDocuments(advocate)`.
  - `GET /api/admin/advocates/pending` & `GET /api/admin/advocates/rejected`: include `documentsUploaded: { barCouncilIdCard: Boolean(adv.barCouncilIdCardPublicId), enrollmentCertificate: Boolean(adv.enrollmentCertificatePublicId) }` (no URLs).
  - Public profile/list & booking endpoints: untouched, never include any document fields.
- Never log `publicId`s or signed URLs.

### Task 5 — Deletion Cleanup (`src/services/advocateDeletion.service.js`)
- In `finalizeAdvocateDeletion`, after `tx.advocate.delete`, delete `advocate.barCouncilIdCardPublicId` and `advocate.enrollmentCertificatePublicId` via `deletePrivateImageFromCloudinary` with `try/catch` (never fail deletion on cleanup error, never log `publicId`).

---

## 3. Migration SQL

Target folder: `prisma/migrations/20261202124000_add_advocate_documents/migration.sql` (generated via `prisma migrate diff`).

Expected SQL:
```sql
-- AlterTable
ALTER TABLE "Advocate" ADD COLUMN "barCouncilIdCardFormat" TEXT,
ADD COLUMN "barCouncilIdCardPublicId" TEXT,
ADD COLUMN "barCouncilIdCardUploadedAt" TIMESTAMP(3),
ADD COLUMN "enrollmentCertificateFormat" TEXT,
ADD COLUMN "enrollmentCertificatePublicId" TEXT,
ADD COLUMN "enrollmentCertificateUploadedAt" TIMESTAMP(3);
```

---

## 4. Files to Change

- `prisma/schema.prisma` — add 6 nullable document columns to `Advocate`.
- `prisma/migrations/20261202124000_add_advocate_documents/migration.sql` — additive migration SQL.
- `src/services/cloudinary.service.js` — add `uploadPrivateImageToCloudinary`, `getPrivateDocumentSignedUrl`, `deletePrivateImageFromCloudinary` (with optional client injection for unit tests).
- `src/routes/advocate.profile.routes.js` — add `POST /documents` route with `generalLimiter` and `upload.fields(...)`.
- `src/controllers/advocate.profile.controller.js` — add `formatAdvocateDocuments`, `uploadDocuments`, strip raw document columns in profile responses, add `documents` to `getProfile`, and enforce required documents + `missingFields` in `submitForApproval`.
- `src/controllers/admin.controller.js` — strip raw document columns & add `documents` in `formatAdvocateReviewData`; add `documentsUploaded` booleans in `listPendingAdvocates` and `listRejectedAdvocates`.
- `src/services/advocateDeletion.service.js` — clean up both private document assets on permanent advocate deletion.
- `README.md` — add **"Advocate Documents (Bar Council ID card + Enrollment certificate)"** section.
- `tests/advocateDocuments.test.js` — stubbed Prisma + Cloudinary unit tests.

---

## 5. Request / Response Samples

### `POST /api/advocate/profile/documents` (`multipart/form-data`)
**Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Documents uploaded.",
  "documents": {
    "barCouncilIdCard": {
      "uploaded": true,
      "uploadedAt": "2026-12-02T07:10:00.000Z",
      "viewUrl": "https://api.cloudinary.com/v1_1/...",
      "viewUrlExpiresAt": "2026-12-02T07:20:00.000Z"
    },
    "enrollmentCertificate": {
      "uploaded": false,
      "uploadedAt": null,
      "viewUrl": null,
      "viewUrlExpiresAt": null
    },
    "canChange": true
  }
}
```

### `POST /api/advocate/profile/submit-for-approval` (missing documents)
**Response (`400 Bad Request`):**
```json
{
  "success": false,
  "message": "Please complete your Advocate profile before submitting it for approval",
  "missingFields": ["barCouncilIdCard", "enrollmentCertificate"]
}
```

### `POST /api/advocate/profile/documents` (when already `APPROVED`)
**Response (`409 Conflict`):**
```json
{
  "success": false,
  "message": "Documents can't be changed after your profile is approved."
}
```

---

## 6. Risks & Mitigations

1. **`...safeAdvocate` spread leaks:** Both `getProfile` and `formatAdvocateReviewData` spread `...safeAdvocate`. Mitigation: explicitly destructure all 6 document columns out before spreading, and assert in unit tests that none of them appear in responses.
2. **Legacy `APPROVED` advocates without documents:** `submitForApproval` only checks documents for non-`APPROVED` advocates; `checkIsProfileComplete` is unchanged. Existing `APPROVED` advocates are unaffected.
3. **Production DB & real Cloudinary uploads:** Unit tests stub both Prisma and Cloudinary; no DB writes or real uploads occur during testing.
