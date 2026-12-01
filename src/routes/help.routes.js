import express from 'express';
import rateLimit from 'express-rate-limit';
import * as helpController from '../controllers/help.controller.js';
import { helpLimiter, generalLimiter } from '../middleware/rate-limit.middleware.js';
import { optionalAuth, requireAuth, requirePermission, requireRole } from '../middleware/auth.middleware.js';

export const helpRouter = express.Router();
export const adminHelpRouter = express.Router();

export const myHelpRequestsLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 60, // 60 requests per minute per user
  skip: () => process.env.NODE_ENV === 'test',
  keyGenerator: (req) => {
    if (req.user?.id) {
      const role = (req.user.role || req.user.type || 'USER').toUpperCase();
      return `${role}:${req.user.id}`;
    }
    return req.ip || 'unknown';
  },
  message: {
    success: false,
    message: 'Too many requests. Please try again in a minute.'
  },
  standardHeaders: true,
  legacyHeaders: false
});

const requireUserOrAdvocate = (req, res, next) => {
  const role = (req.user?.role || req.user?.type || '').toUpperCase();
  if (role !== 'USER' && role !== 'ADVOCATE') {
    const err = new Error('Access forbidden. Only users and advocates can access their help requests.');
    err.statusCode = 403;
    return next(err);
  }
  return next();
};

// Publicly accessible endpoints (optionalAuth links valid USER/ADVOCATE tokens on create)
helpRouter.post('/', helpLimiter, optionalAuth, helpController.createRequest);
helpRouter.post('/lookup', helpLimiter, helpController.lookupRequest);

// Logged-in User / Advocate "My Help Requests" tracking endpoints
helpRouter.get('/my-requests', requireAuth, requireRole('USER', 'ADVOCATE'), requireUserOrAdvocate, myHelpRequestsLimiter, helpController.listMyRequests);
helpRouter.get('/my-requests/:referenceId', requireAuth, requireRole('USER', 'ADVOCATE'), requireUserOrAdvocate, myHelpRequestsLimiter, helpController.getMyRequestDetails);

// Protected Admin / Support endpoints (Protected by RBAC permissions; Admin has full access)
adminHelpRouter.get('/', requireAuth, requirePermission('help:view'), generalLimiter, helpController.adminListRequests);
adminHelpRouter.get('/:id', requireAuth, requirePermission('help:view'), generalLimiter, helpController.adminGetDetails);
adminHelpRouter.patch('/:id', requireAuth, requirePermission('help:respond'), generalLimiter, helpController.submitAdminResponse);
