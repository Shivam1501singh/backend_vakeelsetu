import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import * as cloudinaryService from '../src/services/cloudinary.service.js';
import * as advocateProfileController from '../src/controllers/advocate.profile.controller.js';
import * as adminController from '../src/controllers/admin.controller.js';
import * as advocateService from '../src/services/advocate.service.js';
import { finalizeAdvocateDeletion } from '../src/services/advocateDeletion.service.js';

const createMockRes = () => ({
  statusCode: 200,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(payload) { this.body = payload; return this; }
});

const baseAdvocate = (overrides = {}) => ({
  id: 'adv-uuid-1',
  fullName: 'Advocate Test',
  email: 'adv@example.com',
  phone: '9876543210',
  barCouncilId: 'D/1234/2020',
  profilePhotoUrl: 'https://cdn.example.com/photo.jpg',
  profilePhotoPublicId: 'advocates/photo-1',
  officePhotoUrl: 'https://cdn.example.com/office.jpg',
  officePhotoPublicId: 'advocates/office-1',
  officeAddress: '123 Court Road',
  officeLatitude: 28.61,
  officeLongitude: 77.2,
  officeLocationUpdatedAt: new Date('2026-12-01T10:00:00.000Z'),
  bestPracticeArea: 'Criminal Law',
  practiceAreas: ['Criminal Law'],
  experienceYears: 5,
  about: 'Experienced criminal lawyer.',
  city: 'New Delhi',
  state: 'Delhi',
  pincode: '110001',
  passwordHash: 'hashed',
  aadhaarNumber: '123456789012',
  isActive: true,
  status: 'ACTIVE',
  approvalStatus: 'PENDING',
  deletionStatus: 'NONE',
  callAvailability: true,
  isOnline: false,
  lastSeenAt: null,
  voiceCallPricePer15Min: null,
  videoCallPricePer15Min: null,
  offlineVisitingFee: null,
  officeVisitDurationMinutes: null,
  pendingOfficeChange: null,
  pendingProfileChange: null,
  profileChangeStatus: null,
  barCouncilIdCardPublicId: null,
  barCouncilIdCardFormat: null,
  barCouncilIdCardUploadedAt: null,
  enrollmentCertificatePublicId: null,
  enrollmentCertificateFormat: null,
  enrollmentCertificateUploadedAt: null,
  createdAt: new Date('2026-12-01T10:00:00.000Z'),
  updatedAt: new Date('2026-12-01T10:00:00.000Z'),
  ...overrides
});

const createStubCloudinary = (calls = { uploads: [], destroys: [], signed: [] }) => ({
  uploader: {
    upload_stream(options, cb) {
      calls.uploads.push(options);
      return {
        end() {
          const n = calls.uploads.length;
          cb(null, { public_id: `${options.folder}/asset_${n}`, format: 'png' });
        }
      };
    },
    async destroy(publicId, options) {
      calls.destroys.push({ publicId, options });
      return { result: 'ok' };
    }
  },
  utils: {
    private_download_url(publicId, format, options) {
      calls.signed.push({ publicId, format, options });
      return `https://api.cloudinary.com/v1_1/test/image/download?public_id=${encodeURIComponent(publicId)}&format=${format}&expires_at=${options.expires_at}`;
    }
  }
});

describe('Advocate Documents (Stubbed Prisma & Cloudinary)', () => {
  describe('Task 2: Upload API (POST /api/advocate/profile/documents)', () => {
    it('rejects when no file is uploaded (400)', async () => {
      const req = { user: { id: 'adv-uuid-1', type: 'advocate' }, files: {} };
      const res = createMockRes();
      await advocateProfileController.uploadDocuments(req, res, (e) => { throw e; });
      assert.equal(res.statusCode, 400);
      assert.equal(res.body.message, 'Please upload at least one document.');
    });

    it('rejects wrong file type (PDF -> 400) and > 5 MB file (400)', async () => {
      const origFind = prisma.advocate.findUnique;
      try {
        prisma.advocate.findUnique = async () => baseAdvocate();

        const reqPdf = {
          user: { id: 'adv-uuid-1', type: 'advocate' },
          files: {
            barCouncilIdCard: [{ mimetype: 'application/pdf', size: 1024, buffer: Buffer.from('pdf') }]
          }
        };
        const resPdf = createMockRes();
        await advocateProfileController.uploadDocuments(reqPdf, resPdf, (e) => { throw e; });
        assert.equal(resPdf.statusCode, 400);
        assert.match(resPdf.body.message, /Bar Council ID card:/);

        const reqBig = {
          user: { id: 'adv-uuid-1', type: 'advocate' },
          files: {
            enrollmentCertificate: [{ mimetype: 'image/jpeg', size: 6 * 1024 * 1024, buffer: Buffer.from('big') }]
          }
        };
        const resBig = createMockRes();
        await advocateProfileController.uploadDocuments(reqBig, resBig, (e) => { throw e; });
        assert.equal(resBig.statusCode, 400);
        assert.match(resBig.body.message, /Enrollment certificate:/);
      } finally {
        prisma.advocate.findUnique = origFind;
      }
    });

    it('returns 409 when advocate profile is already APPROVED', async () => {
      const origFind = prisma.advocate.findUnique;
      try {
        prisma.advocate.findUnique = async () => baseAdvocate({ approvalStatus: 'APPROVED' });
        const req = {
          user: { id: 'adv-uuid-1', type: 'advocate' },
          files: {
            barCouncilIdCard: [{ mimetype: 'image/png', size: 1024, buffer: Buffer.from('img') }]
          }
        };
        const res = createMockRes();
        await advocateProfileController.uploadDocuments(req, res, (e) => { throw e; });
        assert.equal(res.statusCode, 409);
        assert.equal(res.body.message, "Documents can't be changed after your profile is approved.");
      } finally {
        prisma.advocate.findUnique = origFind;
      }
    });

    it('uploads both documents as private, updates DB, and deletes replaced old assets AFTER DB update', async () => {
      const origFind = prisma.advocate.findUnique;
      const origUpdate = prisma.advocate.update;
      const calls = { uploads: [], destroys: [], signed: [] };
      const eventOrder = [];

      try {
        cloudinaryService.setCloudinaryClient(createStubCloudinary(calls));
        prisma.advocate.findUnique = async () => baseAdvocate({
          barCouncilIdCardPublicId: 'advocates/documents/adv-uuid-1/old_id',
          barCouncilIdCardFormat: 'jpg'
        });
        prisma.advocate.update = async ({ data }) => {
          eventOrder.push('db_update');
          return baseAdvocate(data);
        };

        const origDestroy = calls;
        const stub = createStubCloudinary(origDestroy);
        const wrappedStub = {
          ...stub,
          uploader: {
            ...stub.uploader,
            async destroy(publicId, options) {
              eventOrder.push('delete_old');
              return stub.uploader.destroy(publicId, options);
            }
          }
        };
        cloudinaryService.setCloudinaryClient(wrappedStub);

        const req = {
          user: { id: 'adv-uuid-1', type: 'advocate' },
          files: {
            barCouncilIdCard: [{ mimetype: 'image/png', size: 2048, buffer: Buffer.from('id') }],
            enrollmentCertificate: [{ mimetype: 'image/jpeg', size: 2048, buffer: Buffer.from('cert') }]
          }
        };
        const res = createMockRes();
        await advocateProfileController.uploadDocuments(req, res, (e) => { throw e; });

        assert.equal(res.statusCode, 200);
        assert.equal(res.body.success, true);
        assert.equal(calls.uploads.length, 2);
        assert.equal(calls.uploads[0].type, 'private');
        assert.equal(calls.uploads[0].folder, 'advocates/documents/adv-uuid-1');
        assert.deepEqual(eventOrder, ['db_update', 'delete_old']);
        assert.equal(calls.destroys[0].publicId, 'advocates/documents/adv-uuid-1/old_id');
        assert.deepEqual(calls.destroys[0].options, { resource_type: 'image', type: 'private' });
        assert.equal(res.body.documents.barCouncilIdCard.uploaded, true);
        assert.equal(res.body.documents.enrollmentCertificate.uploaded, true);
        assert.equal(res.body.documents.canChange, true);
      } finally {
        cloudinaryService.setCloudinaryClient(null);
        prisma.advocate.findUnique = origFind;
        prisma.advocate.update = origUpdate;
      }
    });
  });

  describe('Task 3: Submit for Approval Requirement', () => {
    it('returns 400 with missingFields when one or both documents are missing', async () => {
      const origFind = prisma.advocate.findUnique;
      try {
        // Missing both documents + about
        prisma.advocate.findUnique = async () => baseAdvocate({
          approvalStatus: 'PENDING',
          submittedForApprovalAt: null,
          about: ''
        });
        const req1 = { user: { id: 'adv-uuid-1', type: 'advocate', role: 'ADVOCATE' } };
        const res1 = createMockRes();
        await advocateProfileController.submitForApproval(req1, res1, (e) => { throw e; });
        assert.equal(res1.statusCode, 400);
        assert.ok(res1.body.missingFields.includes('about'));
        assert.ok(res1.body.missingFields.includes('barCouncilIdCard'));
        assert.ok(res1.body.missingFields.includes('enrollmentCertificate'));

        // Missing only enrollmentCertificate
        prisma.advocate.findUnique = async () => baseAdvocate({
          approvalStatus: 'REJECTED',
          barCouncilIdCardPublicId: 'doc-1',
          barCouncilIdCardFormat: 'png',
          enrollmentCertificatePublicId: null
        });
        const res2 = createMockRes();
        await advocateProfileController.submitForApproval(req1, res2, (e) => { throw e; });
        assert.equal(res2.statusCode, 400);
        assert.deepEqual(res2.body.missingFields, ['enrollmentCertificate']);

        // checkIsProfileComplete remains unchanged (ignores documents)
        assert.equal(
          advocateProfileController.checkIsProfileComplete(baseAdvocate()),
          true
        );
      } finally {
        prisma.advocate.findUnique = origFind;
      }
    });
  });

  describe('Task 4: Formatter & Exposure Rules', () => {
    it('formatAdvocateDocuments generates ~10 min signed URLs and nulls when not uploaded', () => {
      const calls = { uploads: [], destroys: [], signed: [] };
      try {
        cloudinaryService.setCloudinaryClient(createStubCloudinary(calls));
        const formatted = advocateProfileController.formatAdvocateDocuments(baseAdvocate({
          approvalStatus: 'APPROVED',
          barCouncilIdCardPublicId: 'advocates/documents/adv-uuid-1/id',
          barCouncilIdCardFormat: 'png',
          barCouncilIdCardUploadedAt: new Date('2026-12-01T10:00:00.000Z'),
          enrollmentCertificatePublicId: null
        }));

        assert.equal(formatted.canChange, false);
        assert.equal(formatted.barCouncilIdCard.uploaded, true);
        assert.ok(formatted.barCouncilIdCard.viewUrl.includes('expires_at='));
        const expiresMs = new Date(formatted.barCouncilIdCard.viewUrlExpiresAt).getTime() - Date.now();
        assert.ok(expiresMs > 580_000 && expiresMs <= 605_000);
        assert.deepEqual(formatted.enrollmentCertificate, {
          uploaded: false,
          uploadedAt: null,
          viewUrl: null,
          viewUrlExpiresAt: null
        });
      } finally {
        cloudinaryService.setCloudinaryClient(null);
      }
    });

    it('admin detail includes documents; admin lists include only booleans; raw publicIds never leak', async () => {
      const origFindMany = prisma.advocate.findMany;
      const origCount = prisma.advocate.count;
      const calls = { uploads: [], destroys: [], signed: [] };

      try {
        cloudinaryService.setCloudinaryClient(createStubCloudinary(calls));
        const advRow = baseAdvocate({
          barCouncilIdCardPublicId: 'secret/id',
          barCouncilIdCardFormat: 'png',
          barCouncilIdCardUploadedAt: new Date('2026-12-01T10:00:00.000Z')
        });

        // Admin detail formatter
        const detail = adminController.formatAdvocateReviewData(advRow);
        assert.equal(detail.documents.barCouncilIdCard.uploaded, true);
        assert.ok(detail.documents.barCouncilIdCard.viewUrl);
        assert.equal(detail.barCouncilIdCardPublicId, undefined);
        assert.equal(detail.barCouncilIdCardFormat, undefined);
        assert.equal(detail.enrollmentCertificatePublicId, undefined);

        // Admin pending list
        prisma.advocate.findMany = async () => [advRow];
        const resPending = createMockRes();
        await adminController.listPendingAdvocates({}, resPending, (e) => { throw e; });
        assert.equal(resPending.statusCode, 200);
        assert.deepEqual(resPending.body.data[0].documentsUploaded, {
          barCouncilIdCard: true,
          enrollmentCertificate: false
        });
        assert.equal(resPending.body.data[0].documents, undefined);

        // Admin rejected list
        prisma.advocate.count = async () => 1;
        const resRejected = createMockRes();
        await adminController.listRejectedAdvocates({ query: {} }, resRejected, (e) => { throw e; });
        assert.equal(resRejected.statusCode, 200);
        assert.deepEqual(resRejected.body.data[0].documentsUploaded, {
          barCouncilIdCard: true,
          enrollmentCertificate: false
        });
        assert.equal(resRejected.body.data[0].documents, undefined);
      } finally {
        cloudinaryService.setCloudinaryClient(null);
        prisma.advocate.findMany = origFindMany;
        prisma.advocate.count = origCount;
      }
    });

    it('getProfile includes documents and strips raw document columns; public profile has NO document fields', async () => {
      const origFindUnique = prisma.advocate.findUnique;
      const origSaved = prisma.savedLawyer.findFirst;
      const origLiked = prisma.advocateLike.findFirst;
      const origTx = prisma.$transaction;
      const origTeamFind = prisma.advocateTeamMate.findMany;
      const calls = { uploads: [], destroys: [], signed: [] };

      try {
        cloudinaryService.setCloudinaryClient(createStubCloudinary(calls));
        const advRow = baseAdvocate({
          approvalStatus: 'APPROVED',
          barCouncilIdCardPublicId: 'secret/id',
          barCouncilIdCardFormat: 'png',
          barCouncilIdCardUploadedAt: new Date('2026-12-01T10:00:00.000Z')
        });
        prisma.advocate.findUnique = async () => advRow;

        const resOwn = createMockRes();
        await advocateProfileController.getProfile({ user: { id: 'adv-uuid-1', type: 'advocate' } }, resOwn, (e) => { throw e; });
        assert.equal(resOwn.statusCode, 200);
        assert.equal(resOwn.body.advocate.documents.barCouncilIdCard.uploaded, true);
        assert.equal(resOwn.body.advocate.barCouncilIdCardPublicId, undefined);
        assert.equal(resOwn.body.advocate.enrollmentCertificatePublicId, undefined);

        // Public profile
        prisma.advocateTeamMate.findMany = async () => [];
        prisma.$transaction = async () => [null, null];
        const publicProfile = await advocateService.getAdvocateDetailsPublic('adv-uuid-1', null);
        assert.equal(publicProfile.documents, undefined);
        assert.equal(publicProfile.documentsUploaded, undefined);
        assert.equal(publicProfile.barCouncilIdCardPublicId, undefined);
        assert.equal(publicProfile.enrollmentCertificatePublicId, undefined);
      } finally {
        cloudinaryService.setCloudinaryClient(null);
        prisma.advocate.findUnique = origFindUnique;
        prisma.savedLawyer.findFirst = origSaved;
        prisma.advocateLike.findFirst = origLiked;
        prisma.$transaction = origTx;
        prisma.advocateTeamMate.findMany = origTeamFind;
      }
    });
  });

  describe('Task 5: Account Deletion Cleanup', () => {
    it('deletes both private document assets on permanent advocate deletion', async () => {
      const origTx = prisma.$transaction;
      const calls = { uploads: [], destroys: [], signed: [] };

      try {
        cloudinaryService.setCloudinaryClient(createStubCloudinary(calls));
        prisma.$transaction = async (fn) => fn({
          advocate: {
            findUnique: async () => baseAdvocate({
              profilePhotoPublicId: null,
              officePhotoPublicId: null,
              barCouncilIdCardPublicId: 'advocates/documents/adv-uuid-1/id_1',
              enrollmentCertificatePublicId: 'advocates/documents/adv-uuid-1/cert_1'
            }),
            delete: async () => ({})
          },
          deletedAdvocate: {
            create: async ({ data }) => data
          }
        });

        await finalizeAdvocateDeletion('adv-uuid-1');
        assert.equal(calls.destroys.length, 2);
        assert.deepEqual(
          calls.destroys.map((d) => d.publicId),
          ['advocates/documents/adv-uuid-1/id_1', 'advocates/documents/adv-uuid-1/cert_1']
        );
        assert.deepEqual(calls.destroys[0].options, { resource_type: 'image', type: 'private' });
      } finally {
        cloudinaryService.setCloudinaryClient(null);
        prisma.$transaction = origTx;
      }
    });
  });
});
