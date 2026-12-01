import prisma from '../lib/prisma.js';
import { generateHelpReferenceId } from '../utils/idFormat.js';

/**
 * Creates a public help concern request.
 * Generates a unique reference ID.
 */
export const createHelpRequest = async ({ name, email, phoneNumber, concern, userId = null, advocateId = null }) => {
  let referenceId;
  let exists = true;
  let attempts = 0;
  const maxAttempts = 10;

  // Collision safety loop (up to 10 attempts)
  while (exists && attempts < maxAttempts) {
    attempts++;
    referenceId = generateHelpReferenceId();
    const existing = await prisma.helpRequest.findUnique({
      where: { referenceId },
      select: { id: true }
    });
    if (!existing) {
      exists = false;
    }
  }

  if (exists) {
    const errorMsg = `Failed to generate a unique help reference ID after ${maxAttempts} collision attempts.`;
    console.error(`[Help Service Error] ${errorMsg}`);
    const err = new Error('Unable to create help request at this time. Please try again.');
    err.statusCode = 500;
    throw err;
  }

  const data = {
    referenceId,
    name: name.trim(),
    email: email.toLowerCase().trim(),
    phoneNumber: phoneNumber.trim(),
    concern: concern.trim(),
    status: 'OPEN'
  };

  if (userId) {
    data.userId = userId;
  } else if (advocateId) {
    data.advocateId = advocateId;
  }

  return await prisma.helpRequest.create({ data });
};

/**
 * Look up a public help request by reference ID and email.
 * This checks matching email to prevent enumeration blocks.
 * Strictly excludes responder audit fields to protect internal staff identity.
 */
export const lookupHelpRequest = async ({ referenceId, email }) => {
  const cleanRef = referenceId.trim();
  const cleanEmail = email.toLowerCase().trim();

  const helpRequest = await prisma.helpRequest.findUnique({
    where: { referenceId: cleanRef }
  });

  if (!helpRequest || helpRequest.email !== cleanEmail) {
    const err = new Error('Help request not found.');
    err.statusCode = 404;
    throw err;
  }

  // Remove responder audit fields from public output
  const { respondedById, respondedByType, respondedByName, ...publicHelpRequest } = helpRequest;
  return publicHelpRequest;
};

/**
 * Get details for admin by database ID.
 */
export const getHelpRequestAdmin = async (id) => {
  const helpRequest = await prisma.helpRequest.findUnique({
    where: { id }
  });

  if (!helpRequest) {
    const err = new Error('Help request not found.');
    err.statusCode = 404;
    throw err;
  }

  return helpRequest;
};

/**
 * Admin: List and filter help requests with pagination, status counts, and optional search.
 */
export const listAllHelpRequestsAdmin = async ({ page = 1, limit = 20, status, email, referenceId, search }) => {
  let parsedPage = parseInt(page, 10);
  if (isNaN(parsedPage) || parsedPage < 1) {
    parsedPage = 1;
  }

  let parsedLimit = parseInt(limit, 10);
  if (isNaN(parsedLimit) || parsedLimit < 1) {
    parsedLimit = 20;
  }
  if (parsedLimit > 100) {
    parsedLimit = 100;
  }

  const skip = (parsedPage - 1) * parsedLimit;
  const take = parsedLimit;

  const where = {};
  if (status) where.status = status;
  if (email) where.email = { contains: email.toLowerCase().trim(), mode: 'insensitive' };
  if (referenceId) where.referenceId = referenceId.trim();

  if (search && typeof search === 'string' && search.trim()) {
    const s = search.trim();
    where.OR = [
      { name: { contains: s, mode: 'insensitive' } },
      { email: { contains: s, mode: 'insensitive' } },
      { phoneNumber: { contains: s, mode: 'insensitive' } },
      { referenceId: { contains: s, mode: 'insensitive' } },
      { concern: { contains: s, mode: 'insensitive' } }
    ];
  }

  const [total, helpRequests, statusGroups] = await prisma.$transaction([
    prisma.helpRequest.count({ where }),
    prisma.helpRequest.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: 'desc' }
    }),
    prisma.helpRequest.groupBy({
      by: ['status'],
      _count: {
        _all: true
      }
    })
  ]);

  const counts = {
    OPEN: 0,
    IN_PROGRESS: 0,
    RESOLVED: 0,
    CLOSED: 0,
    total: 0
  };

  statusGroups.forEach((group) => {
    const countVal = group._count._all || 0;
    if (Object.prototype.hasOwnProperty.call(counts, group.status)) {
      counts[group.status] = countVal;
    }
    counts.total += countVal;
  });

  return {
    helpRequests,
    counts,
    pagination: {
      total,
      page: parsedPage,
      limit: take,
      totalPages: Math.ceil(total / take)
    }
  };
};

/**
 * Support/Admin response submission.
 */
export const respondToHelpRequest = async (id, { response, status, responder = null }) => {
  const helpRequest = await prisma.helpRequest.findUnique({
    where: { id }
  });

  if (!helpRequest) {
    const err = new Error('Help request not found.');
    err.statusCode = 404;
    throw err;
  }

  const now = new Date();
  const updateData = {
    response: response.trim(),
    status,
    respondedAt: now
  };

  if (status === 'IN_PROGRESS' && !helpRequest.inProgressAt) {
    updateData.inProgressAt = now;
  }
  if ((status === 'RESOLVED' || status === 'CLOSED') && !helpRequest.resolvedAt) {
    updateData.resolvedAt = now;
  }

  if (responder) {
    if (responder.id !== undefined) updateData.respondedById = responder.id;
    if (responder.type !== undefined) updateData.respondedByType = responder.type;
    if (responder.name !== undefined) updateData.respondedByName = responder.name;
  }

  return await prisma.helpRequest.update({
    where: { id },
    data: updateData
  });
};

/**
 * Map internal HelpRequestStatus enum values to user-facing status & label.
 */
export const mapHelpStatus = (rawStatus) => {
  switch (rawStatus) {
    case 'OPEN':
      return { status: 'RECEIVED', label: 'Received' };
    case 'IN_PROGRESS':
      return { status: 'IN_PROGRESS', label: 'In progress' };
    case 'RESOLVED':
    case 'CLOSED':
      return { status: 'RESOLVED', label: 'Resolved' };
    default:
      console.warn(`[Help Service] Unknown HelpRequestStatus "${rawStatus}", defaulting to RECEIVED.`);
      return { status: 'RECEIVED', label: 'Received' };
  }
};

const buildStatusTimeline = (helpRequest, mappedStatus) => [
  {
    status: 'RECEIVED',
    label: 'Received',
    reached: true,
    at: helpRequest.createdAt
  },
  {
    status: 'IN_PROGRESS',
    label: 'In progress',
    reached: mappedStatus === 'IN_PROGRESS' || mappedStatus === 'RESOLVED',
    at: helpRequest.inProgressAt || null
  },
  {
    status: 'RESOLVED',
    label: 'Resolved',
    reached: mappedStatus === 'RESOLVED',
    at: helpRequest.resolvedAt || null
  }
];

/**
 * Whitelist formatter for list items (excludes internal/staff/other-owner fields).
 */
export const formatMyHelpRequestListItem = (helpRequest) => {
  const mapped = mapHelpStatus(helpRequest.status);
  return {
    referenceId: helpRequest.referenceId,
    submittedAt: helpRequest.createdAt,
    status: mapped.status,
    statusLabel: mapped.label,
    hasResponse: Boolean(helpRequest.response && helpRequest.response.trim().length > 0),
    lastUpdatedAt: helpRequest.updatedAt
  };
};

/**
 * Whitelist formatter for single request details (excludes internal/staff/other-owner fields).
 */
export const formatMyHelpRequestDetail = (helpRequest) => {
  const mapped = mapHelpStatus(helpRequest.status);
  const hasResponse = Boolean(helpRequest.response && helpRequest.response.trim().length > 0);

  return {
    referenceId: helpRequest.referenceId,
    submittedAt: helpRequest.createdAt,
    concern: helpRequest.concern,
    status: mapped.status,
    statusLabel: mapped.label,
    timeline: buildStatusTimeline(helpRequest, mapped.status),
    response: hasResponse
      ? {
          from: 'VakeelSetu Support',
          message: helpRequest.response,
          respondedAt: helpRequest.respondedAt || null
        }
      : null,
    lastUpdatedAt: helpRequest.updatedAt
  };
};

/**
 * Resolve authenticated USER/ADVOCATE owner identity and verified email.
 */
export const resolveOwnerContext = async (actor) => {
  const actorType = (actor?.role || actor?.type || '').toUpperCase();
  if (!actor?.id || (actorType !== 'USER' && actorType !== 'ADVOCATE')) {
    const err = new Error('Access forbidden. Only users and advocates can access their help requests.');
    err.statusCode = 403;
    throw err;
  }

  let email = actor.email || null;
  let emailVerified = typeof actor.emailVerified === 'boolean' ? actor.emailVerified : null;

  if (emailVerified === null) {
    const account = actorType === 'USER'
      ? await prisma.user.findUnique({ where: { id: actor.id }, select: { email: true, emailVerified: true } })
      : await prisma.advocate.findUnique({ where: { id: actor.id }, select: { email: true, emailVerified: true } });

    email = account?.email || email;
    emailVerified = Boolean(account?.emailVerified);
  }

  const verifiedEmail = emailVerified && email ? email.toLowerCase().trim() : null;

  return {
    actorType,
    id: actor.id,
    verifiedEmail
  };
};

/**
 * Build Prisma ownership filter for USER or ADVOCATE.
 */
export const buildOwnerWhere = ({ actorType, id, verifiedEmail }) => {
  const ownerField = actorType === 'USER' ? 'userId' : 'advocateId';

  if (!verifiedEmail) {
    return { [ownerField]: id };
  }

  return {
    OR: [
      { [ownerField]: id },
      {
        userId: null,
        advocateId: null,
        email: { equals: verifiedEmail, mode: 'insensitive' }
      }
    ]
  };
};

/**
 * Lazily link unowned guest help requests whose email matches the account's verified email.
 */
export const linkGuestRequestsByVerifiedEmail = async ({ actorType, id, verifiedEmail }) => {
  if (!verifiedEmail) {
    return 0;
  }

  const result = await prisma.helpRequest.updateMany({
    where: {
      userId: null,
      advocateId: null,
      email: { equals: verifiedEmail, mode: 'insensitive' }
    },
    data: actorType === 'USER' ? { userId: id } : { advocateId: id }
  });

  return result?.count || 0;
};

/**
 * List logged-in user's or advocate's own help requests.
 */
export const listMyHelpRequests = async (actor, { status = 'ALL', search, page = 1, limit = 10 } = {}) => {
  const owner = await resolveOwnerContext(actor);
  await linkGuestRequestsByVerifiedEmail(owner);

  const ownerWhere = buildOwnerWhere(owner);
  const andClauses = [ownerWhere];

  if (status === 'RECEIVED') {
    andClauses.push({ status: 'OPEN' });
  } else if (status === 'IN_PROGRESS') {
    andClauses.push({ status: 'IN_PROGRESS' });
  } else if (status === 'RESOLVED') {
    andClauses.push({ status: { in: ['RESOLVED', 'CLOSED'] } });
  }

  if (search) {
    andClauses.push({
      referenceId: { startsWith: search, mode: 'insensitive' }
    });
  }

  const where = andClauses.length === 1 ? andClauses[0] : { AND: andClauses };
  const parsedPage = Math.max(parseInt(page, 10) || 1, 1);
  const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 50);
  const skip = (parsedPage - 1) * parsedLimit;

  const [total, rows, statusGroups] = await prisma.$transaction([
    prisma.helpRequest.count({ where }),
    prisma.helpRequest.findMany({
      where,
      skip,
      take: parsedLimit,
      orderBy: { createdAt: 'desc' }
    }),
    prisma.helpRequest.groupBy({
      by: ['status'],
      where: ownerWhere,
      _count: { _all: true }
    })
  ]);

  const counts = {
    ALL: 0,
    RECEIVED: 0,
    IN_PROGRESS: 0,
    RESOLVED: 0
  };

  statusGroups.forEach((group) => {
    const countVal = group._count?._all || 0;
    const mapped = mapHelpStatus(group.status).status;
    counts[mapped] += countVal;
    counts.ALL += countVal;
  });

  const totalPages = Math.ceil(total / parsedLimit);

  return {
    requests: rows.map(formatMyHelpRequestListItem),
    counts,
    pagination: {
      page: parsedPage,
      limit: parsedLimit,
      total,
      totalPages,
      hasNextPage: parsedPage < totalPages
    }
  };
};

/**
 * Get a single help request owned by the logged-in user or advocate.
 */
export const getMyHelpRequestByReferenceId = async (actor, referenceId) => {
  const owner = await resolveOwnerContext(actor);
  await linkGuestRequestsByVerifiedEmail(owner);

  const ownerWhere = buildOwnerWhere(owner);
  const helpRequest = await prisma.helpRequest.findFirst({
    where: {
      AND: [ownerWhere, { referenceId }]
    }
  });

  if (!helpRequest) {
    const err = new Error('Request not found.');
    err.statusCode = 404;
    throw err;
  }

  return formatMyHelpRequestDetail(helpRequest);
};
