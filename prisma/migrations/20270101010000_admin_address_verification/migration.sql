ALTER TABLE "User" ADD COLUMN "announcementAdminVerifiedEmail" TEXT,
ADD COLUMN "announcementAdminVerifiedAt" TIMESTAMP(3),
ADD COLUMN "announcementAdminVerifiedById" TEXT,
ADD COLUMN "announcementAdminVerificationRef" TEXT;
