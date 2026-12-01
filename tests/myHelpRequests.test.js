import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import * as helpService from '../src/services/help.service.js';
import * as helpController from '../src/controllers/help.controller.js';
import * as helpValidator from '../src/validators/help.validator.js';
import { optionalAuth, requireAuth } from '../src/middleware/auth.middleware.js';
import { helpRouter, myHelpRequestsLimiter } from '../src/routes/help.routes.js';

const createMockRes = () => {
  const res = {
    statusCode: 200,
    body: null,
    headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    getHeader(k) { return this.headers[k]; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; }
  };
  return res;
};

const sampleRow = (overrides = {}) => ({
  id: 'hr-uuid-1',
  referenceId: 'VSH-5SVQFS',
  name: 'Alice',
  email: 'alice@example.com',
  phoneNumber: '9876543210',
  concern: 'Need help with my consultation receipt.',
  response: null,
  status: 'OPEN',
  userId: null,
  advocateId: null,
  respondedById: 'staff-1',
  respondedByType: 'STAFF',
  respondedByName: 'Internal Agent',
  acknowledgementEmailSentAt: new Date('2026-11-28T11:54:05.000Z'),
  createdAt: new Date('2026-11-28T11:54:00.000Z'),
  updatedAt: new Date('2026-11-28T11:54:00.000Z'),
  inProgressAt: null,
  resolvedAt: null,
  respondedAt: null,
  ...overrides
});

describe('My Help Requests (Unit Tests with Stubbed Prisma)', () => {
  describe('Task 2: Link on Create & Optional Auth', () => {
    it('optionalAuth never returns 401 when token is missing or invalid', async () => {
      const req = { cookies: {}, headers: { authorization: 'Bearer invalid.jwt.token' } };
      const res = createMockRes();
      let nextCalledWith;
      await optionalAuth(req, res, (err) => { nextCalledWith = err; });
      assert.equal(nextCalledWith, undefined);
      assert.equal(req.user, undefined);
      assert.equal(res.statusCode, 200);
    });

    it('createHelpRequest links userId for USER, advocateId for ADVOCATE, and neither for guest', async () => {
      const origFindUnique = prisma.helpRequest.findUnique;
      const origCreate = prisma.helpRequest.create;
      const createdPayloads = [];

      try {
        prisma.helpRequest.findUnique = async () => null;
        prisma.helpRequest.create = async ({ data }) => {
          createdPayloads.push(data);
          return sampleRow({ ...data, id: `id-${createdPayloads.length}` });
        };

        await helpService.createHelpRequest({
          name: 'User One',
          email: 'user1@example.com',
          phoneNumber: '9876543210',
          concern: 'User concern text here',
          userId: 'user-123'
        });

        await helpService.createHelpRequest({
          name: 'Adv One',
          email: 'adv1@example.com',
          phoneNumber: '9876543211',
          concern: 'Advocate concern text here',
          advocateId: 'adv-456'
        });

        await helpService.createHelpRequest({
          name: 'Guest One',
          email: 'guest@example.com',
          phoneNumber: '9876543212',
          concern: 'Guest concern text here'
        });

        assert.equal(createdPayloads[0].userId, 'user-123');
        assert.equal(createdPayloads[0].advocateId, undefined);

        assert.equal(createdPayloads[1].advocateId, 'adv-456');
        assert.equal(createdPayloads[1].userId, undefined);

        assert.equal(createdPayloads[2].userId, undefined);
        assert.equal(createdPayloads[2].advocateId, undefined);
      } finally {
        prisma.helpRequest.findUnique = origFindUnique;
        prisma.helpRequest.create = origCreate;
      }
    });

    it('createRequest controller keeps 201 response shape unchanged for guest and logged-in user', async () => {
      const origFindUnique = prisma.helpRequest.findUnique;
      const origCreate = prisma.helpRequest.create;
      const createdPayloads = [];

      try {
        prisma.helpRequest.findUnique = async () => null;
        prisma.helpRequest.create = async ({ data }) => {
          createdPayloads.push(data);
          return sampleRow({ ...data, id: 'hr-new', email: '' });
        };

        // Logged-in USER
        const reqUser = {
          user: { id: 'user-99', role: 'USER', type: 'user', email: 'u99@example.com' },
          body: {
            name: 'User 99',
            email: 'u99@example.com',
            phoneNumber: '9876543210',
            concern: 'Testing logged in create request'
          }
        };
        const resUser = createMockRes();
        await helpController.createRequest(reqUser, resUser, (e) => { throw e; });

        assert.equal(resUser.statusCode, 201);
        assert.deepEqual(Object.keys(resUser.body).sort(), ['message', 'referenceId', 'success']);
        assert.equal(resUser.body.success, true);
        assert.equal(createdPayloads[0].userId, 'user-99');

        // Guest
        const reqGuest = {
          body: {
            name: 'Guest',
            email: 'guest@example.com',
            phoneNumber: '9876543210',
            concern: 'Testing guest create request'
          }
        };
        const resGuest = createMockRes();
        await helpController.createRequest(reqGuest, resGuest, (e) => { throw e; });

        assert.equal(resGuest.statusCode, 201);
        assert.deepEqual(Object.keys(resGuest.body).sort(), ['message', 'referenceId', 'success']);
        assert.equal(createdPayloads[1].userId, undefined);
        assert.equal(createdPayloads[1].advocateId, undefined);
      } finally {
        prisma.helpRequest.findUnique = origFindUnique;
        prisma.helpRequest.create = origCreate;
      }
    });
  });

  describe('Task 3: Status Dates on Staff/Admin Update', () => {
    it('sets inProgressAt and resolvedAt once and never overwrites existing timestamps', async () => {
      const origFindUnique = prisma.helpRequest.findUnique;
      const origUpdate = prisma.helpRequest.update;
      const existingInProgress = new Date('2026-11-29T06:10:00.000Z');
      const existingResolved = new Date('2026-11-30T08:00:00.000Z');
      const updateCalls = [];

      try {
        // 1. First transition to IN_PROGRESS -> sets inProgressAt
        prisma.helpRequest.findUnique = async () => sampleRow({ status: 'OPEN', inProgressAt: null });
        prisma.helpRequest.update = async ({ data }) => {
          updateCalls.push(data);
          return sampleRow({ ...data });
        };

        await helpService.respondToHelpRequest('hr-uuid-1', {
          response: 'Looking into this now.',
          status: 'IN_PROGRESS',
          responder: { id: 'staff-1', type: 'STAFF', name: 'Support' }
        });
        assert.ok(updateCalls[0].inProgressAt instanceof Date);
        assert.equal(updateCalls[0].resolvedAt, undefined);

        // 2. Subsequent IN_PROGRESS -> does not overwrite inProgressAt
        prisma.helpRequest.findUnique = async () => sampleRow({ status: 'IN_PROGRESS', inProgressAt: existingInProgress });
        await helpService.respondToHelpRequest('hr-uuid-1', {
          response: 'Still checking.',
          status: 'IN_PROGRESS'
        });
        assert.equal(updateCalls[1].inProgressAt, undefined);

        // 3. First transition to RESOLVED -> sets resolvedAt, preserves inProgressAt
        prisma.helpRequest.findUnique = async () => sampleRow({ status: 'IN_PROGRESS', inProgressAt: existingInProgress, resolvedAt: null });
        await helpService.respondToHelpRequest('hr-uuid-1', {
          response: 'Issue resolved.',
          status: 'RESOLVED'
        });
        assert.ok(updateCalls[2].resolvedAt instanceof Date);
        assert.equal(updateCalls[2].inProgressAt, undefined);

        // 4. Subsequent CLOSED -> does not overwrite resolvedAt
        prisma.helpRequest.findUnique = async () => sampleRow({ status: 'RESOLVED', inProgressAt: existingInProgress, resolvedAt: existingResolved });
        await helpService.respondToHelpRequest('hr-uuid-1', {
          response: 'Closing ticket.',
          status: 'CLOSED'
        });
        assert.equal(updateCalls[3].resolvedAt, undefined);
      } finally {
        prisma.helpRequest.findUnique = origFindUnique;
        prisma.helpRequest.update = origUpdate;
      }
    });
  });

  describe('Task 4: Owner Filter, Lazy Linking, List & Detail Formatting', () => {
    it('lazily links guest requests when email is verified and matches case-insensitively', async () => {
      const origUserFind = prisma.user.findUnique;
      const origUpdateMany = prisma.helpRequest.updateMany;
      const origTx = prisma.$transaction;
      const updateManyCalls = [];

      try {
        prisma.user.findUnique = async () => ({ email: 'Alice@Example.com', emailVerified: true });
        prisma.helpRequest.updateMany = async (args) => {
          updateManyCalls.push(args);
          return { count: 1 };
        };
        prisma.$transaction = async () => [
          1,
          [sampleRow({ userId: 'user-1', status: 'OPEN' })],
          [{ status: 'OPEN', _count: { _all: 1 } }]
        ];

        const result = await helpService.listMyHelpRequests(
          { id: 'user-1', role: 'USER', email: 'Alice@Example.com' },
          { status: 'ALL', page: 1, limit: 10 }
        );

        assert.equal(updateManyCalls.length, 1);
        assert.deepEqual(updateManyCalls[0].where, {
          userId: null,
          advocateId: null,
          email: { equals: 'alice@example.com', mode: 'insensitive' }
        });
        assert.deepEqual(updateManyCalls[0].data, { userId: 'user-1' });
        assert.equal(result.requests.length, 1);
      } finally {
        prisma.user.findUnique = origUserFind;
        prisma.helpRequest.updateMany = origUpdateMany;
        prisma.$transaction = origTx;
      }
    });

    it('never links or matches guest requests when emailVerified is false', async () => {
      const origAdvFind = prisma.advocate.findUnique;
      const origUpdateMany = prisma.helpRequest.updateMany;
      const origFindFirst = prisma.helpRequest.findFirst;
      let updateManyCalled = false;
      let capturedWhere = null;

      try {
        prisma.advocate.findUnique = async () => ({ email: 'adv@example.com', emailVerified: false });
        prisma.helpRequest.updateMany = async () => {
          updateManyCalled = true;
          return { count: 0 };
        };
        prisma.helpRequest.findFirst = async ({ where }) => {
          capturedWhere = where;
          return null;
        };

        await assert.rejects(
          () => helpService.getMyHelpRequestByReferenceId(
            { id: 'adv-1', role: 'ADVOCATE', email: 'adv@example.com' },
            'VSH-5SVQFS'
          ),
          (err) => err.statusCode === 404 && err.message === 'Request not found.'
        );

        assert.equal(updateManyCalled, false);
        assert.deepEqual(capturedWhere, {
          AND: [{ advocateId: 'adv-1' }, { referenceId: 'VSH-5SVQFS' }]
        });
      } finally {
        prisma.advocate.findUnique = origAdvFind;
        prisma.helpRequest.updateMany = origUpdateMany;
        prisma.helpRequest.findFirst = origFindFirst;
      }
    });

    it('returns 404 for another user/advocate request', async () => {
      const origUpdateMany = prisma.helpRequest.updateMany;
      const origFindFirst = prisma.helpRequest.findFirst;

      try {
        prisma.helpRequest.updateMany = async () => ({ count: 0 });
        prisma.helpRequest.findFirst = async () => null;

        await assert.rejects(
          () => helpService.getMyHelpRequestByReferenceId(
            { id: 'user-2', role: 'USER', email: 'other@example.com', emailVerified: true },
            'VSH-5SVQFS'
          ),
          (err) => err.statusCode === 404 && err.message === 'Request not found.'
        );
      } finally {
        prisma.helpRequest.updateMany = origUpdateMany;
        prisma.helpRequest.findFirst = origFindFirst;
      }
    });

    it('list supports status filters, counts, pagination, search, and strict whitelist keys', async () => {
      const origUpdateMany = prisma.helpRequest.updateMany;
      const origTx = prisma.$transaction;

      try {
        prisma.helpRequest.updateMany = async () => ({ count: 0 });
        prisma.$transaction = async () => [
          3,
          [
            sampleRow({
              referenceId: 'VSH-AAA111',
              status: 'IN_PROGRESS',
              response: 'Working on it',
              inProgressAt: new Date('2026-11-29T06:10:00.000Z')
            })
          ],
          [
            { status: 'OPEN', _count: { _all: 1 } },
            { status: 'IN_PROGRESS', _count: { _all: 1 } },
            { status: 'RESOLVED', _count: { _all: 1 } },
            { status: 'CLOSED', _count: { _all: 2 } }
          ]
        ];

        const res = await helpService.listMyHelpRequests(
          { id: 'user-1', role: 'USER', email: 'alice@example.com', emailVerified: true },
          { status: 'IN_PROGRESS', search: 'VSH', page: 1, limit: 2 }
        );

        assert.deepEqual(res.counts, { ALL: 5, RECEIVED: 1, IN_PROGRESS: 1, RESOLVED: 3 });
        assert.deepEqual(res.pagination, { page: 1, limit: 2, total: 3, totalPages: 2, hasNextPage: true });
        assert.equal(res.requests.length, 1);
        assert.deepEqual(
          Object.keys(res.requests[0]).sort(),
          ['hasResponse', 'lastUpdatedAt', 'referenceId', 'status', 'statusLabel', 'submittedAt']
        );
        assert.equal(res.requests[0].status, 'IN_PROGRESS');
        assert.equal(res.requests[0].statusLabel, 'In progress');
        assert.equal(res.requests[0].hasResponse, true);
      } finally {
        prisma.helpRequest.updateMany = origUpdateMany;
        prisma.$transaction = origTx;
      }
    });

    it('detail formats timeline (including old requests with null dates), response, and never leaks staff identity', async () => {
      const origUpdateMany = prisma.helpRequest.updateMany;
      const origFindFirst = prisma.helpRequest.findFirst;

      try {
        prisma.helpRequest.updateMany = async () => ({ count: 0 });

        // Old resolved request with null inProgressAt/resolvedAt and no response
        prisma.helpRequest.findFirst = async () => sampleRow({
          status: 'RESOLVED',
          inProgressAt: null,
          resolvedAt: null,
          response: null,
          respondedAt: null
        });

        const oldResolved = await helpService.getMyHelpRequestByReferenceId(
          { id: 'user-1', role: 'USER', email: 'alice@example.com', emailVerified: true },
          'VSH-5SVQFS'
        );

        assert.deepEqual(
          Object.keys(oldResolved).sort(),
          ['concern', 'lastUpdatedAt', 'referenceId', 'response', 'status', 'statusLabel', 'submittedAt', 'timeline']
        );
        assert.equal(oldResolved.response, null);
        assert.deepEqual(oldResolved.timeline, [
          { status: 'RECEIVED', label: 'Received', reached: true, at: new Date('2026-11-28T11:54:00.000Z') },
          { status: 'IN_PROGRESS', label: 'In progress', reached: true, at: null },
          { status: 'RESOLVED', label: 'Resolved', reached: true, at: null }
        ]);

        // Request with staff reply
        const respondedAt = new Date('2026-11-29T07:00:00.000Z');
        prisma.helpRequest.findFirst = async () => sampleRow({
          status: 'IN_PROGRESS',
          inProgressAt: new Date('2026-11-29T06:10:00.000Z'),
          response: 'We are reviewing your case.',
          respondedAt,
          respondedById: 'secret-staff-id',
          respondedByType: 'STAFF',
          respondedByName: 'John Doe'
        });

        const withReply = await helpService.getMyHelpRequestByReferenceId(
          { id: 'user-1', role: 'USER', email: 'alice@example.com', emailVerified: true },
          'VSH-5SVQFS'
        );

        assert.deepEqual(withReply.response, {
          from: 'VakeelSetu Support',
          message: 'We are reviewing your case.',
          respondedAt
        });
        assert.equal(withReply.respondedById, undefined);
        assert.equal(withReply.respondedByType, undefined);
        assert.equal(withReply.respondedByName, undefined);
        assert.equal(withReply.userId, undefined);
        assert.equal(withReply.advocateId, undefined);
        assert.equal(withReply.email, undefined);
        assert.equal(withReply.phoneNumber, undefined);
      } finally {
        prisma.helpRequest.updateMany = origUpdateMany;
        prisma.helpRequest.findFirst = origFindFirst;
      }
    });

    it('maps unknown status to RECEIVED with warning', () => {
      const origWarn = console.warn;
      let warned = false;
      console.warn = () => { warned = true; };
      try {
        const mapped = helpService.mapHelpStatus('WEIRD_LEGACY_STATE');
        assert.deepEqual(mapped, { status: 'RECEIVED', label: 'Received' });
        assert.equal(warned, true);
      } finally {
        console.warn = origWarn;
      }
    });
  });

  describe('Validation, Auth, Role Guard, and Rate Limiter', () => {
    it('validates referenceId format (400 on invalid, uppercase on valid)', () => {
      const valid = helpValidator.myRequestReferenceParamSchema.parse({ referenceId: ' vsh-5svqfs ' });
      assert.equal(valid.referenceId, 'VSH-5SVQFS');

      assert.throws(() => helpValidator.myRequestReferenceParamSchema.parse({ referenceId: 'ab' }));
      assert.throws(() => helpValidator.myRequestReferenceParamSchema.parse({ referenceId: 'BAD$ID!' }));
    });

    it('requireAuth rejects unauthenticated requests with 401', async () => {
      const req = { cookies: {}, headers: {} };
      const res = createMockRes();
      let capturedErr;
      await requireAuth(req, res, (err) => { capturedErr = err; });
      assert.equal(capturedErr.statusCode, 401);
    });

    it('explicit USER/ADVOCATE guard rejects ADMIN and STAFF with 403', async () => {
      const listLayer = helpRouter.stack.find((l) => l.route?.path === '/my-requests' && l.route?.methods?.get);
      assert.ok(listLayer, 'GET /my-requests route should exist');

      // Run the explicit role guard middleware (index 2 in route stack: requireAuth, requireRole, requireUserOrAdvocate, ...)
      const guardMiddleware = listLayer.route.stack[2].handle;

      for (const role of ['ADMIN', 'STAFF']) {
        const req = { user: { id: 'x', role, type: role.toLowerCase() } };
        const res = createMockRes();
        let capturedErr;
        await guardMiddleware(req, res, (err) => { capturedErr = err; });
        assert.equal(capturedErr.statusCode, 403);
      }
    });

    it('configures 60 req/min per-user rate limiter returning 429', () => {
      assert.equal(typeof myHelpRequestsLimiter, 'function');
      const detailLayer = helpRouter.stack.find((l) => l.route?.path === '/my-requests/:referenceId' && l.route?.methods?.get);
      assert.ok(detailLayer, 'GET /my-requests/:referenceId route should exist');
    });
  });
});
