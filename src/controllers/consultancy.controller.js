import * as consultancyService from '../services/consultancy.service.js';
import * as couponService from '../services/coupon.service.js';
import { getConsultancyPrice } from '../config/consultancyPricing.js';
import { isPaymentsEnabled } from '../config/razorpay.js';
import {
  createConsultancyRequestSchema,
  adminUpdateConsultancyStatusSchema,
  adminConsultancyQuerySchema,
  userConsultancyQuerySchema,
  couponPreviewSchema
} from '../validators/consultancy.validator.js';

/**
 * User: Create consultancy request
 * POST /api/user/consultancy
 */
export const createUserRequest = async (req, res, next) => {
  try {
    if (isPaymentsEnabled()) {
      return res.status(400).json({
        success: false,
        code: 'PAYMENT_REQUIRED',
        message: 'Please complete payment to book a consultancy. Use POST /api/user/consultancy/checkout.'
      });
    }

    const validated = createConsultancyRequestSchema.parse(req.body);

    const data = await consultancyService.createConsultancyRequest({
      userId: req.user.id,
      callType: validated.callType,
      duration: validated.duration,
      phoneNumber: validated.phoneNumber,
      email: validated.email
    });

    return res.status(201).json({
      success: true,
      message: 'Consultancy request submitted successfully',
      data
    });
  } catch (error) {
    next(error);
  }
};

/**
 * User: Get consultancy history
 * GET /api/user/consultancy
 */
export const getUserRequests = async (req, res, next) => {
  try {
    const query = userConsultancyQuerySchema.parse(req.query);

    const result = await consultancyService.getUserConsultancyHistory({
      userId: req.user.id,
      page: query.page,
      limit: query.limit
    });

    return res.status(200).json({
      success: true,
      data: result.requests,
      pagination: result.pagination
    });
  } catch (error) {
    next(error);
  }
};

/**
 * User: Get single consultancy request by ID
 * GET /api/user/consultancy/:id
 */
export const getUserRequestById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const data = await consultancyService.getUserConsultancyRequestById({
      userId: req.user.id,
      id
    });

    return res.status(200).json({
      success: true,
      data
    });
  } catch (error) {
    next(error);
  }
};

/**
 * User: List active consultancy offers available for this user
 * GET /api/user/consultancy/offers
 */
export const getAvailableOffers = async (req, res, next) => {
  try {
    const offers = await couponService.listAvailableOffersForUser(req.user.id);
    return res.status(200).json({
      success: true,
      data: offers
    });
  } catch (error) {
    next(error);
  }
};

/**
 * User: Preview a coupon code for a consultancy package
 * POST /api/user/consultancy/coupon/preview
 */
export const previewCoupon = async (req, res, next) => {
  try {
    const validated = couponPreviewSchema.parse(req.body);
    const originalPaise = getConsultancyPrice(validated.callType, validated.duration) * 100;

    const result = await couponService.validateCouponForUser({
      code: validated.couponCode,
      userId: req.user.id,
      pricePaise: originalPaise
    });

    if (!result.valid) {
      return res.status(400).json({
        success: false,
        valid: false,
        code: result.code,
        message: result.message
      });
    }

    return res.status(200).json({
      success: true,
      valid: true,
      coupon: {
        code: result.coupon.code,
        label: result.label
      },
      originalAmount: originalPaise / 100,
      discount: result.discountPaise / 100,
      finalAmount: result.finalPaise / 100
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Admin: List all consultancy requests with pagination and status filter
 * GET /api/admin/consultancy
 */
export const adminListRequests = async (req, res, next) => {
  try {
    const query = adminConsultancyQuerySchema.parse(req.query);

    const result = await consultancyService.listAdminConsultancyRequests({
      page: query.page,
      limit: query.limit,
      status: query.status,
      bookingId: query.bookingId,
      search: query.search
    });

    return res.status(200).json({
      success: true,
      data: result.requests,
      pagination: result.pagination
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Admin: Mark consultancy request as COMPLETED
 * PATCH /api/admin/consultancy/:id/status
 */
export const adminMarkCompleted = async (req, res, next) => {
  try {
    const { id } = req.params;
    adminUpdateConsultancyStatusSchema.parse(req.body);

    const data = await consultancyService.markConsultancyRequestCompleted(id);

    return res.status(200).json({
      success: true,
      message: 'Consultancy request marked as COMPLETED successfully',
      data
    });
  } catch (error) {
    next(error);
  }
};
