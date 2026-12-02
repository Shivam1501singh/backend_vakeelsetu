-- AlterTable
ALTER TABLE "Advocate" ADD COLUMN     "barCouncilIdCardFormat" TEXT,
ADD COLUMN     "barCouncilIdCardPublicId" TEXT,
ADD COLUMN     "barCouncilIdCardUploadedAt" TIMESTAMP(3),
ADD COLUMN     "enrollmentCertificateFormat" TEXT,
ADD COLUMN     "enrollmentCertificatePublicId" TEXT,
ADD COLUMN     "enrollmentCertificateUploadedAt" TIMESTAMP(3);

