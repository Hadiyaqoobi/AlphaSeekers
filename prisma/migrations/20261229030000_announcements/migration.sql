ALTER TABLE "User" ADD COLUMN "announcementVerifiedEmail" TEXT;
CREATE TABLE "PublishedAnnouncement" (
"id" TEXT NOT NULL PRIMARY KEY, "title" TEXT NOT NULL, "body" TEXT NOT NULL, "kind" TEXT NOT NULL,
"link" TEXT, "meetingAt" TIMESTAMP(3), "createdById" TEXT NOT NULL,
"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "publishedAt" TIMESTAMP(3)
);
CREATE INDEX "PublishedAnnouncement_publishedAt_idx" ON "PublishedAnnouncement"("publishedAt");
CREATE TABLE "AnnouncementRecipient" (
"id" TEXT NOT NULL PRIMARY KEY, "announcementId" TEXT NOT NULL REFERENCES "PublishedAnnouncement"("id") ON DELETE CASCADE,
"userId" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'QUEUED', "attempts" INTEGER NOT NULL DEFAULT 0,
"nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "claimedAt" TIMESTAMP(3), "detail" TEXT, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "AnnouncementRecipient_announcementId_userId_key" ON "AnnouncementRecipient"("announcementId","userId");
CREATE INDEX "AnnouncementRecipient_status_nextAttemptAt_idx" ON "AnnouncementRecipient"("status","nextAttemptAt");
CREATE TABLE "AnnouncementEmailAttempt" ("id" TEXT NOT NULL PRIMARY KEY, "kind" TEXT NOT NULL DEFAULT 'BULK', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "AnnouncementEmailAttempt_createdAt_idx" ON "AnnouncementEmailAttempt"("createdAt");
