import express from 'express';
import * as adminController from '../controllers/admin.controller.js';
import { requireAuth, requirePermission } from '../middleware/auth.middleware.js';
import { generalLimiter } from '../middleware/rate-limit.middleware.js';
import rbacRoutes from './rbac.routes.js';

const router = express.Router();

// Admin Authentication (Public)
router.post('/login', generalLimiter, adminController.loginAdmin);

// Staff Management (New preferred endpoints)
router.post('/staff', requireAuth, requirePermission('content_creators:create'), generalLimiter, adminController.createStaffAccount);
router.get('/staff', requireAuth, requirePermission('content_creators:view'), generalLimiter, adminController.listStaffAccounts);
router.get('/staff/:id', requireAuth, requirePermission('content_creators:view'), generalLimiter, adminController.getStaffAccountDetails);
router.put('/staff/:id/roles', requireAuth, requirePermission('roles:manage'), generalLimiter, adminController.updateStaffRoles);

// Content Creator Staff Management (Deprecated legacy aliases)
router.post('/content-creators', requireAuth, requirePermission('content_creators:create'), generalLimiter, adminController.createContentCreator);
router.get('/content-creators', requireAuth, requirePermission('content_creators:view'), generalLimiter, adminController.listContentCreators);
router.get('/content-creators/:id', requireAuth, requirePermission('content_creators:view'), generalLimiter, adminController.getContentCreatorDetails);
router.put('/content-creators/:id/roles', requireAuth, requirePermission('roles:manage'), generalLimiter, adminController.updateStaffRoles);

// Advocate Management (Protected by fine-grained RBAC permissions; Admin has full access)
router.get('/advocates/deletion-requests', requireAuth, requirePermission('advocates:view'), generalLimiter, adminController.listPendingAdvocateDeletionRequests);
router.get('/advocates/pending', requireAuth, requirePermission('advocates:view'), generalLimiter, adminController.listPendingAdvocates);
router.get('/advocates/rejected', requireAuth, requirePermission('advocates:view'), generalLimiter, adminController.listRejectedAdvocates);
router.get('/advocates/profile-changes', requireAuth, requirePermission('advocates:edit'), generalLimiter, adminController.listProfileChangeRequests);
router.get('/advocates', requireAuth, requirePermission('advocates:view'), generalLimiter, adminController.listAdvocates);
router.get('/advocates/:advocateId', requireAuth, requirePermission('advocates:view'), generalLimiter, adminController.getAdvocateReviewProfile);
router.get('/advocates/:advocateId/profile-change', requireAuth, requirePermission('advocates:edit'), generalLimiter, adminController.getAdvocateProfileChangeDetails);
router.post('/advocates/:advocateId/profile-change/approve', requireAuth, requirePermission('advocates:edit'), generalLimiter, adminController.approveAdvocateProfileChange);
router.post('/advocates/:advocateId/profile-change/reject', requireAuth, requirePermission('advocates:edit'), generalLimiter, adminController.rejectAdvocateProfileChange);
router.patch('/advocates/:advocateId/profile', requireAuth, requirePermission('advocates:edit'), generalLimiter, adminController.updateAdvocateProfileByAdmin);
router.patch('/advocates/:advocateId/approve', requireAuth, requirePermission('advocates:approve'), generalLimiter, adminController.approveAdvocate);
router.patch('/advocates/:advocateId/reject', requireAuth, requirePermission('advocates:reject'), generalLimiter, adminController.rejectAdvocate);
router.patch('/advocates/:advocateId/status', requireAuth, requirePermission('advocates:update_status'), generalLimiter, adminController.updateAdvocateStatus);
router.patch('/advocates/:advocateId/call-availability', requireAuth, requirePermission('advocates:update_status'), generalLimiter, adminController.updateAdvocateCallAvailability);
router.patch('/advocates/:advocateId/cancel-deletion', requireAuth, requirePermission('advocates:delete'), generalLimiter, adminController.cancelAdvocateDeletion);
router.delete('/advocates/:advocateId/permanent', requireAuth, requirePermission('advocates:delete'), generalLimiter, adminController.permanentDeleteAdvocate);
router.get('/advocates/:advocateId/test-attempts', requireAuth, requirePermission('advocates:view', 'tests:manage'), generalLimiter, adminController.getAdvocateTestAttempts);

// Advocate Qualification Test Question Bank (tests:manage)
router.get('/test-questions', requireAuth, requirePermission('tests:manage'), generalLimiter, adminController.listTestQuestions);
router.post('/test-questions', requireAuth, requirePermission('tests:manage'), generalLimiter, adminController.createTestQuestion);
router.patch('/test-questions/:id', requireAuth, requirePermission('tests:manage'), generalLimiter, adminController.updateTestQuestion);
router.delete('/test-questions/:id', requireAuth, requirePermission('tests:manage'), generalLimiter, adminController.deleteTestQuestion);

// Advocate Withdrawals & Payouts Management
router.get('/withdrawals', requireAuth, requirePermission('payouts:view'), generalLimiter, adminController.listAdminWithdrawals);
router.get('/withdrawals/:id', requireAuth, requirePermission('payouts:view'), generalLimiter, adminController.getAdminWithdrawalDetails);
router.post('/withdrawals/:id/approve', requireAuth, requirePermission('payouts:manage'), generalLimiter, adminController.approveWithdrawal);
router.post('/withdrawals/:id/mark-paid', requireAuth, requirePermission('payouts:manage'), generalLimiter, adminController.markWithdrawalPaid);
router.post('/withdrawals/:id/reject', requireAuth, requirePermission('payouts:manage'), generalLimiter, adminController.rejectWithdrawal);
router.get('/advocates/:advocateId/earnings', requireAuth, requirePermission('payouts:view'), generalLimiter, adminController.getAdminAdvocateEarnings);

// Consultancy Coupons Management (coupons:manage)
router.get('/coupons', requireAuth, requirePermission('coupons:manage'), generalLimiter, adminController.adminListCoupons);
router.post('/coupons', requireAuth, requirePermission('coupons:manage'), generalLimiter, adminController.adminCreateCoupon);
router.patch('/coupons/:id', requireAuth, requirePermission('coupons:manage'), generalLimiter, adminController.adminUpdateCoupon);
router.patch('/coupons/:id/status', requireAuth, requirePermission('coupons:manage'), generalLimiter, adminController.adminToggleCouponStatus);
router.delete('/coupons/:id', requireAuth, requirePermission('coupons:manage'), generalLimiter, adminController.adminDeleteCoupon);
router.get('/coupons/:id/redemptions', requireAuth, requirePermission('coupons:manage'), generalLimiter, adminController.adminListCouponRedemptions);

// RBAC Management Routes (Roles, Permissions, User Role Assignments, Users List)
router.use('/', rbacRoutes);

export default router;
