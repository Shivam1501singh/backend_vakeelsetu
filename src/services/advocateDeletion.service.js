import prisma from '../lib/prisma.js';
import { createOtp, verifyOtp } from './otp.service.js';
import { sendOtpSms } from './sms.service.js';
import { deleteImageFolder } from './imageStorage.service.js';
import { deletePrivateImageFromCloudinary } from './cloudinary.service.js';

/**
 * Request OTP for Advocate account deletion
 */
export const requestAdvocateDeleteAccountOtp = async ({ advocateId }) => {
  const advocate = await prisma.advocate.findUnique({
    where: { id: advocateId }
  });

  if (!advocate || !advocate.isActive) {
    const err = new Error('Advocate account not found or deactivated.');
    err.statusCode = 404;
    throw err;
  }

  if (advocate.deletionStatus === 'PENDING') {
    const err = new Error('Your account deletion request is already pending.');
    err.statusCode = 400;
    throw err;
  }

  const { plainOtp, expiryMinutes } = await createOtp({
    registrationId: null,
    accountType: 'ADVOCATE',
    purpose: 'ACCOUNT_DELETION',
    target: advocate.phone
  });

  await sendOtpSms({
    mobile: advocate.phone,
    otp: plainOtp,
    expiryMinutes
  });

  return {
    success: true,
    message: 'OTP has been sent to your registered phone number.'
  };
};

/**
 * Verify OTP for Advocate account deletion and mark deletionStatus as PENDING
 */
export const verifyAdvocateDeleteAccountOtp = async ({ advocateId, otp }) => {
  const advocate = await prisma.advocate.findUnique({
    where: { id: advocateId }
  });

  if (!advocate || !advocate.isActive) {
    const err = new Error('Advocate account not found or deactivated.');
    err.statusCode = 404;
    throw err;
  }

  if (advocate.deletionStatus === 'PENDING') {
    const err = new Error('Your account deletion request is already pending.');
    err.statusCode = 400;
    throw err;
  }

  // Verify OTP
  await verifyOtp({
    registrationId: null,
    target: advocate.phone,
    purpose: 'ACCOUNT_DELETION',
    otp
  });

  const now = new Date();
  const scheduledDeletionAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  const updatedAdvocate = await prisma.advocate.update({
    where: { id: advocateId },
    data: {
      deletionStatus: 'PENDING',
      deletionRequestedAt: now,
      scheduledDeletionAt
    }
  });

  return {
    success: true,
    message: 'Your account deletion request has been submitted for admin review.',
    scheduledDeletionAt: updatedAdvocate.scheduledDeletionAt
  };
};

/**
 * Transaction-safe permanent deletion of Advocate account.
 * Moves advocate data to DeletedAdvocate table and removes original Advocate record.
 */
export const finalizeAdvocateDeletion = async (advocateId) => {
  return await prisma.$transaction(async (tx) => {
    const advocate = await tx.advocate.findUnique({
      where: { id: advocateId }
    });

    if (!advocate) {
      return null;
    }

    // Move required data into DeletedAdvocate
    const deletedRecord = await tx.deletedAdvocate.create({
      data: {
        originalAdvocateId: advocate.id,
        fullName: advocate.fullName,
        email: advocate.email,
        phone: advocate.phone,
        barCouncilId: advocate.barCouncilId,
        gender: advocate.gender,
        aadhaarNumber: advocate.aadhaarNumber,
        state: advocate.state,
        city: advocate.city,
        pincode: advocate.pincode,
        experienceYears: advocate.experienceYears,
        casesHandled: advocate.casesHandled,
        bestPracticeArea: advocate.bestPracticeArea,
        about: advocate.about,
        courtPractice: advocate.courtPractice,
        languagesSpoken: advocate.languagesSpoken,
        // TODO: remove fallback after backfill-office-address --apply
        completeAddress: advocate.completeAddress || advocate.officeAddress || null,
        voiceCallPricePer15Min: advocate.voiceCallPricePer15Min,
        videoCallPricePer15Min: advocate.videoCallPricePer15Min,
        offlineVisitingFee: advocate.offlineVisitingFee,
        officeVisitDurationMinutes: advocate.officeVisitDurationMinutes,
        averageRating: advocate.averageRating,
        totalReviews: advocate.totalReviews,
        profileData: {
          profilePhotoUrl: advocate.profilePhotoUrl,
          officePhotoUrl: advocate.officePhotoUrl,
          phoneVerified: advocate.phoneVerified,
          emailVerified: advocate.emailVerified,
          topCourtPractised: advocate.topCourtPractised,
          practiceAreas: advocate.practiceAreas
        },
        approvalStatus: advocate.approvalStatus,
        deletionRequestedAt: advocate.deletionRequestedAt || new Date(),
        deletedAt: new Date()
      }
    });

    // Delete original Advocate record (cascades to dependent foreign key relationships)
    await tx.advocate.delete({
      where: { id: advocateId }
    });

    // Safely cleanup images (local or Cloudinary) if they exist
    if (advocate.profilePhotoPublicId) {
      try {
        await deleteImageFolder(advocate.profilePhotoPublicId);
      } catch (err) {
        console.error(`Failed to delete profile photo ${advocate.profilePhotoPublicId}:`, err.message);
      }
    }
    if (advocate.officePhotoPublicId) {
      try {
        await deleteImageFolder(advocate.officePhotoPublicId);
      } catch (err) {
        console.error(`Failed to delete office photo ${advocate.officePhotoPublicId}:`, err.message);
      }
    }
    if (advocate.pendingOfficeChange && advocate.pendingOfficeChange.officePhotoPublicId) {
      try {
        await deleteImageFolder(advocate.pendingOfficeChange.officePhotoPublicId);
      } catch (err) {
        console.error(`Failed to delete pending office photo ${advocate.pendingOfficeChange.officePhotoPublicId}:`, err.message);
      }
    }
    if (advocate.pendingProfileChange) {
      const draftProfilePhoto = advocate.pendingProfileChange.profilePhoto?.publicId;
      if (draftProfilePhoto) {
        try {
          await deleteImageFolder(draftProfilePhoto);
        } catch (err) {
          console.error(`Failed to delete draft profile photo ${draftProfilePhoto}:`, err.message);
        }
      }
      const draftOfficePhoto = advocate.pendingProfileChange.officePhoto?.publicId;
      if (draftOfficePhoto) {
        try {
          await deleteImageFolder(draftOfficePhoto);
        } catch (err) {
          console.error(`Failed to delete draft office photo ${draftOfficePhoto}:`, err.message);
        }
      }
    }
    if (advocate.barCouncilIdCardPublicId) {
      try {
        await deletePrivateImageFromCloudinary(advocate.barCouncilIdCardPublicId);
      } catch (err) {
        console.error('Failed to delete Bar Council ID card document:', err.message);
      }
    }
    if (advocate.enrollmentCertificatePublicId) {
      try {
        await deletePrivateImageFromCloudinary(advocate.enrollmentCertificatePublicId);
      } catch (err) {
        console.error('Failed to delete Enrollment certificate document:', err.message);
      }
    }

    return deletedRecord;
  });
};

/**
 * Scheduled job logic to process all Advocate accounts whose 30-day grace period has expired.
 */
export const processExpiredAdvocateAccountDeletions = async () => {
  const expiredAdvocates = await prisma.advocate.findMany({
    where: {
      deletionStatus: 'PENDING',
      scheduledDeletionAt: {
        lte: new Date()
      }
    }
  });

  const results = [];
  for (const advocate of expiredAdvocates) {
    try {
      const res = await finalizeAdvocateDeletion(advocate.id);
      results.push(res);
    } catch (error) {
      console.error(`Error processing final deletion for advocate ${advocate.id}:`, error);
    }
  }

  return results;
};
