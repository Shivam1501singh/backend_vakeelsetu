-- AlterTable
ALTER TABLE "HelpRequest" ADD COLUMN     "advocateId" TEXT,
ADD COLUMN     "inProgressAt" TIMESTAMP(3),
ADD COLUMN     "resolvedAt" TIMESTAMP(3),
ADD COLUMN     "userId" TEXT;

-- CreateIndex
CREATE INDEX "HelpRequest_userId_idx" ON "HelpRequest"("userId");

-- CreateIndex
CREATE INDEX "HelpRequest_advocateId_idx" ON "HelpRequest"("advocateId");

