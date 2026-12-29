ALTER TABLE "PublishedAnnouncement" ADD COLUMN "withdrawnAt" TIMESTAMP(3);
ALTER TABLE "AnnouncementRecipient" ALTER COLUMN "userId" DROP NOT NULL;
ALTER TABLE "AnnouncementRecipient" ADD CONSTRAINT "AnnouncementRecipient_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "AnnouncementRecipient_userId_idx" ON "AnnouncementRecipient"("userId");
