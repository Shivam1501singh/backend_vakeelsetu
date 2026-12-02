import prisma from '../lib/prisma.js';
import { CONSULTANCY_PACKAGES } from '../config/consultancyPricing.js';

export const COUPON_ERROR_CODES = {
  INVALID: 'COUPON_INVALID',
  INACTIVE: 'COUPON_INACTIVE',
  LIMIT_REACHED: 'COUPON_LIMIT_REACHED',
  NOT_APPLICABLE: 'COUPON_NOT_APPLICABLE'
};

export const COUPON_ERROR_MESSAGES = {
  [COUPON_ERROR_CODES.INVALID]: 'This coupon code is not valid.',
  [COUPON_ERROR_CODES.INACTIVE]: 'This coupon is no longer active.',
  [COUPON_ERROR_CODES.LIMIT_REACHED]: 'You have already used this coupon the maximum number of times.',
  [COUPON_ERROR_CODES.NOT_APPLICABLE]: "This coupon can't be applied to this package."
};

const MIN_PAYABLE_PAISE = 100; // ₹1 minimum for Razorpay

/**
 * Normalize coupon code: trim whitespace and convert to uppercase.
 */
export const normalizeCode = (code) => {
  if (typeof code !== 'string') return '';
  return code.trim().toUpperCase();
};

/**
 * Format a paise integer into clean rupee display (e.g. 20000 -> 200, 19950 -> 199.5).
 */
const paiseToRupees = (paise) => (paise != null ? paise / 100 : null);

/**
 * Human-readable label for a coupon, e.g. "50% off (up to ₹200)" or "₹100 off".
 */
export const couponLabel = (coupon) => {
  if (!coupon) return '';
  if (coupon.discountType === 'PERCENT') {
    const base = `${coupon.percentOff}% off`;
    if (coupon.maxDiscountPaise != null && coupon.maxDiscountPaise > 0) {
      return `${base} (up to ₹${paiseToRupees(coupon.maxDiscountPaise)})`;
    }
    return base;
  }
  return `₹${paiseToRupees(coupon.flatAmountPaise)} off`;
};

/**
 * Calculate discount and final payable amount in paise for a given package price.
 * Enforces minimum ₹1 (100 paise) payable.
 */
export const calculateDiscount = (coupon, pricePaise) => {
  if (!coupon || !Number.isInteger(pricePaise) || pricePaise < MIN_PAYABLE_PAISE) {
    return {
      applicable: false,
      discountPaise: 0,
      finalPaise: pricePaise,
      reason: COUPON_ERROR_CODES.NOT_APPLICABLE
    };
  }

  let discountPaise = 0;

  if (coupon.discountType === 'PERCENT') {
    if (!coupon.percentOff || coupon.percentOff < 1 || coupon.percentOff > 99) {
      return {
        applicable: false,
        discountPaise: 0,
        finalPaise: pricePaise,
        reason: COUPON_ERROR_CODES.NOT_APPLICABLE
      };
    }
    discountPaise = Math.floor((pricePaise * coupon.percentOff) / 100);
    if (coupon.maxDiscountPaise != null && coupon.maxDiscountPaise > 0) {
      discountPaise = Math.min(discountPaise, coupon.maxDiscountPaise);
    }
  } else if (coupon.discountType === 'FLAT') {
    if (!coupon.flatAmountPaise || coupon.flatAmountPaise <= 0) {
      return {
        applicable: false,
        discountPaise: 0,
        finalPaise: pricePaise,
        reason: COUPON_ERROR_CODES.NOT_APPLICABLE
      };
    }
    discountPaise = coupon.flatAmountPaise;
  } else {
    return {
      applicable: false,
      discountPaise: 0,
      finalPaise: pricePaise,
      reason: COUPON_ERROR_CODES.NOT_APPLICABLE
    };
  }

  const finalPaise = pricePaise - discountPaise;
  if (discountPaise <= 0 || finalPaise < MIN_PAYABLE_PAISE) {
    return {
      applicable: false,
      discountPaise: 0,
      finalPaise: pricePaise,
      reason: COUPON_ERROR_CODES.NOT_APPLICABLE
    };
  }

  return {
    applicable: true,
    discountPaise,
    finalPaise,
    reason: null
  };
};

/**
 * Validate a coupon code for a specific user and package price (in paise).
 */
export const validateCouponForUser = async ({ code, userId, pricePaise }, db = prisma) => {
  const normalized = normalizeCode(code);
  if (!normalized) {
    return {
      valid: false,
      code: COUPON_ERROR_CODES.INVALID,
      message: COUPON_ERROR_MESSAGES[COUPON_ERROR_CODES.INVALID]
    };
  }

  const coupon = await db.coupon.findUnique({
    where: { code: normalized }
  });

  if (!coupon || coupon.deletedAt) {
    return {
      valid: false,
      code: COUPON_ERROR_CODES.INVALID,
      message: COUPON_ERROR_MESSAGES[COUPON_ERROR_CODES.INVALID]
    };
  }

  if (!coupon.isActive) {
    return {
      valid: false,
      code: COUPON_ERROR_CODES.INACTIVE,
      message: COUPON_ERROR_MESSAGES[COUPON_ERROR_CODES.INACTIVE]
    };
  }

  const usedCount = await db.couponRedemption.count({
    where: {
      couponId: coupon.id,
      userId
    }
  });

  if (usedCount >= coupon.perUserLimit) {
    return {
      valid: false,
      code: COUPON_ERROR_CODES.LIMIT_REACHED,
      message: COUPON_ERROR_MESSAGES[COUPON_ERROR_CODES.LIMIT_REACHED]
    };
  }

  const calc = calculateDiscount(coupon, pricePaise);
  if (!calc.applicable) {
    return {
      valid: false,
      code: COUPON_ERROR_CODES.NOT_APPLICABLE,
      message: COUPON_ERROR_MESSAGES[COUPON_ERROR_CODES.NOT_APPLICABLE]
    };
  }

  return {
    valid: true,
    coupon,
    discountPaise: calc.discountPaise,
    finalPaise: calc.finalPaise,
    label: couponLabel(coupon)
  };
};

/**
 * Return all consultancy package prices in paise.
 */
const getAllPackagePricesPaise = () => {
  const prices = [];
  for (const durations of Object.values(CONSULTANCY_PACKAGES)) {
    for (const inr of Object.values(durations)) {
      prices.push(inr * 100);
    }
  }
  return prices;
};

/**
 * User: List active, non-deleted offers the user can still use and that apply to at least one package.
 */
export const listAvailableOffersForUser = async (userId, db = prisma) => {
  const coupons = await db.coupon.findMany({
    where: {
      isActive: true,
      deletedAt: null
    },
    orderBy: { createdAt: 'desc' }
  });

  if (coupons.length === 0) return [];

  const redemptions = await db.couponRedemption.groupBy({
    by: ['couponId'],
    where: {
      userId,
      couponId: { in: coupons.map((c) => c.id) }
    },
    _count: { id: true }
  });

  const usedMap = new Map(redemptions.map((r) => [r.couponId, r._count.id]));
  const packagePricesPaise = getAllPackagePricesPaise();

  const offers = [];
  for (const coupon of coupons) {
    const used = usedMap.get(coupon.id) || 0;
    const remainingUses = Math.max(0, coupon.perUserLimit - used);
    if (remainingUses <= 0) continue;

    const applicableToAny = packagePricesPaise.some((p) => calculateDiscount(coupon, p).applicable);
    if (!applicableToAny) continue;

    offers.push({
      code: coupon.code,
      description: coupon.description || null,
      label: couponLabel(coupon),
      discountType: coupon.discountType,
      percentOff: coupon.discountType === 'PERCENT' ? coupon.percentOff : null,
      flatAmount: coupon.discountType === 'FLAT' ? paiseToRupees(coupon.flatAmountPaise) : null,
      maxDiscount: coupon.discountType === 'PERCENT' && coupon.maxDiscountPaise != null
        ? paiseToRupees(coupon.maxDiscountPaise)
        : null,
      remainingUses
    });
  }

  return offers;
};

/**
 * Format coupon for admin list/detail responses.
 */
const formatAdminCoupon = (coupon, stats = { timesUsed: 0, totalDiscountPaise: 0 }) => ({
  id: coupon.id,
  code: coupon.code,
  description: coupon.description || null,
  label: couponLabel(coupon),
  discountType: coupon.discountType,
  percentOff: coupon.percentOff ?? null,
  flatAmount: paiseToRupees(coupon.flatAmountPaise),
  maxDiscount: paiseToRupees(coupon.maxDiscountPaise),
  perUserLimit: coupon.perUserLimit,
  isActive: coupon.isActive,
  timesUsed: stats.timesUsed,
  totalDiscountGiven: paiseToRupees(stats.totalDiscountPaise) || 0,
  createdAt: coupon.createdAt,
  updatedAt: coupon.updatedAt
});

/**
 * Admin: List coupons with status filter, search, and pagination.
 */
export const listAdminCoupons = async ({ status = 'all', search, page = 1, limit = 10 } = {}, db = prisma) => {
  const parsedPage = Math.max(1, parseInt(page, 10) || 1);
  const parsedLimit = Math.max(1, Math.min(100, parseInt(limit, 10) || 10));
  const skip = (parsedPage - 1) * parsedLimit;

  const where = { deletedAt: null };
  if (status === 'active') where.isActive = true;
  if (status === 'inactive') where.isActive = false;

  if (search && search.trim()) {
    const s = search.trim();
    where.OR = [
      { code: { contains: s, mode: 'insensitive' } },
      { description: { contains: s, mode: 'insensitive' } }
    ];
  }

  const [total, coupons] = await db.$transaction([
    db.coupon.count({ where }),
    db.coupon.findMany({
      where,
      skip,
      take: parsedLimit,
      orderBy: { createdAt: 'desc' }
    })
  ]);

  let statsMap = new Map();
  if (coupons.length > 0) {
    const grouped = await db.couponRedemption.groupBy({
      by: ['couponId'],
      where: { couponId: { in: coupons.map((c) => c.id) } },
      _count: { id: true },
      _sum: { discountPaise: true }
    });
    statsMap = new Map(
      grouped.map((g) => [
        g.couponId,
        {
          timesUsed: g._count.id || 0,
          totalDiscountPaise: g._sum.discountPaise || 0
        }
      ])
    );
  }

  return {
    coupons: coupons.map((c) => formatAdminCoupon(c, statsMap.get(c.id))),
    pagination: {
      total,
      page: parsedPage,
      limit: parsedLimit,
      totalPages: Math.ceil(total / parsedLimit) || 1
    }
  };
};

/**
 * Admin: Create a new coupon.
 */
export const createAdminCoupon = async (payload, adminId, db = prisma) => {
  const code = normalizeCode(payload.code);

  const existing = await db.coupon.findUnique({ where: { code } });
  if (existing) {
    const err = new Error('Coupon code already exists.');
    err.statusCode = 409;
    throw err;
  }

  const isPercent = payload.discountType === 'PERCENT';
  const coupon = await db.coupon.create({
    data: {
      code,
      description: payload.description?.trim() || null,
      discountType: payload.discountType,
      percentOff: isPercent ? payload.percentOff : null,
      flatAmountPaise: !isPercent ? Math.round(payload.flatAmount * 100) : null,
      maxDiscountPaise:
        isPercent && payload.maxDiscount != null ? Math.round(payload.maxDiscount * 100) : null,
      perUserLimit: payload.perUserLimit ?? 1,
      isActive: payload.isActive ?? true,
      createdBy: adminId || null,
      updatedBy: adminId || null
    }
  });

  return formatAdminCoupon(coupon);
};

/**
 * Admin: Partially update a coupon. Code cannot be changed once used.
 */
export const updateAdminCoupon = async (id, payload, adminId, db = prisma) => {
  const existing = await db.coupon.findUnique({ where: { id } });
  if (!existing || existing.deletedAt) {
    const err = new Error('Coupon not found.');
    err.statusCode = 404;
    throw err;
  }

  const redemptionsCount = await db.couponRedemption.count({ where: { couponId: id } });

  const updateData = { updatedBy: adminId || null };

  if (payload.code !== undefined) {
    const nextCode = normalizeCode(payload.code);
    if (nextCode !== existing.code) {
      if (redemptionsCount > 0) {
        const err = new Error('Coupon code cannot be changed after it has been used.');
        err.statusCode = 409;
        throw err;
      }
      const duplicate = await db.coupon.findUnique({ where: { code: nextCode } });
      if (duplicate && duplicate.id !== id) {
        const err = new Error('Coupon code already exists.');
        err.statusCode = 409;
        throw err;
      }
      updateData.code = nextCode;
    }
  }

  if (payload.description !== undefined) {
    updateData.description = payload.description ? payload.description.trim() : null;
  }
  if (payload.perUserLimit !== undefined) {
    updateData.perUserLimit = payload.perUserLimit;
  }
  if (payload.isActive !== undefined) {
    updateData.isActive = payload.isActive;
  }

  const effectiveType = payload.discountType || existing.discountType;
  if (payload.discountType !== undefined) {
    updateData.discountType = payload.discountType;
  }

  if (effectiveType === 'PERCENT') {
    const nextPercentOff = payload.percentOff !== undefined ? payload.percentOff : existing.percentOff;
    if (!nextPercentOff || nextPercentOff < 1 || nextPercentOff > 99) {
      const err = new Error('percentOff must be a whole number between 1 and 99 for PERCENT coupons.');
      err.statusCode = 400;
      throw err;
    }
    updateData.percentOff = nextPercentOff;
    updateData.flatAmountPaise = null;
    if (payload.maxDiscount !== undefined) {
      updateData.maxDiscountPaise =
        payload.maxDiscount != null ? Math.round(payload.maxDiscount * 100) : null;
    }
  } else {
    const nextFlatPaise =
      payload.flatAmount !== undefined
        ? Math.round(payload.flatAmount * 100)
        : existing.flatAmountPaise;
    if (!nextFlatPaise || nextFlatPaise <= 0) {
      const err = new Error('flatAmount must be greater than 0 for FLAT coupons.');
      err.statusCode = 400;
      throw err;
    }
    updateData.flatAmountPaise = nextFlatPaise;
    updateData.percentOff = null;
    updateData.maxDiscountPaise = null;
  }

  const updated = await db.coupon.update({
    where: { id },
    data: updateData
  });

  const statsAgg = await db.couponRedemption.aggregate({
    where: { couponId: id },
    _count: { id: true },
    _sum: { discountPaise: true }
  });

  return formatAdminCoupon(updated, {
    timesUsed: statsAgg._count.id || 0,
    totalDiscountPaise: statsAgg._sum.discountPaise || 0
  });
};

/**
 * Admin: Toggle coupon active/inactive status.
 */
export const toggleAdminCouponStatus = async (id, isActive, adminId, db = prisma) => {
  const existing = await db.coupon.findUnique({ where: { id } });
  if (!existing || existing.deletedAt) {
    const err = new Error('Coupon not found.');
    err.statusCode = 404;
    throw err;
  }

  const updated = await db.coupon.update({
    where: { id },
    data: { isActive, updatedBy: adminId || null }
  });

  const statsAgg = await db.couponRedemption.aggregate({
    where: { couponId: id },
    _count: { id: true },
    _sum: { discountPaise: true }
  });

  return formatAdminCoupon(updated, {
    timesUsed: statsAgg._count.id || 0,
    totalDiscountPaise: statsAgg._sum.discountPaise || 0
  });
};

/**
 * Admin: Soft delete a coupon (keeps history, hides from offers & list).
 */
export const softDeleteAdminCoupon = async (id, adminId, db = prisma) => {
  const existing = await db.coupon.findUnique({ where: { id } });
  if (!existing || existing.deletedAt) {
    const err = new Error('Coupon not found.');
    err.statusCode = 404;
    throw err;
  }

  await db.coupon.update({
    where: { id },
    data: {
      deletedAt: new Date(),
      isActive: false,
      updatedBy: adminId || null
    }
  });

  return { id, deleted: true };
};

/**
 * Admin: List redemptions for a coupon with pagination.
 */
export const listAdminCouponRedemptions = async (id, { page = 1, limit = 10 } = {}, db = prisma) => {
  const existing = await db.coupon.findUnique({ where: { id } });
  if (!existing) {
    const err = new Error('Coupon not found.');
    err.statusCode = 404;
    throw err;
  }

  const parsedPage = Math.max(1, parseInt(page, 10) || 1);
  const parsedLimit = Math.max(1, Math.min(100, parseInt(limit, 10) || 10));
  const skip = (parsedPage - 1) * parsedLimit;

  const [total, items] = await db.$transaction([
    db.couponRedemption.count({ where: { couponId: id } }),
    db.couponRedemption.findMany({
      where: { couponId: id },
      skip,
      take: parsedLimit,
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: { id: true, fullName: true, email: true }
        },
        payment: {
          select: {
            id: true,
            razorpayOrderId: true,
            amount: true,
            originalAmountPaise: true,
            consultancyRequest: {
              select: { id: true, bookingId: true }
            }
          }
        }
      }
    })
  ]);

  return {
    coupon: {
      id: existing.id,
      code: existing.code,
      deletedAt: existing.deletedAt
    },
    redemptions: items.map((r) => ({
      id: r.id,
      user: r.user
        ? { id: r.user.id, fullName: r.user.fullName, email: r.user.email }
        : null,
      paymentId: r.paymentId,
      razorpayOrderId: r.payment?.razorpayOrderId || null,
      bookingId: r.payment?.consultancyRequest?.bookingId || null,
      consultancyRequestId: r.payment?.consultancyRequest?.id || null,
      discount: paiseToRupees(r.discountPaise) || 0,
      amountPaid: r.payment?.amount != null ? paiseToRupees(r.payment.amount) : null,
      redeemedAt: r.createdAt
    })),
    pagination: {
      total,
      page: parsedPage,
      limit: parsedLimit,
      totalPages: Math.ceil(total / parsedLimit) || 1
    }
  };
};
