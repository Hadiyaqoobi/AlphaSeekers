ALTER TABLE "User" ADD COLUMN "announcementSubscribedEmail" TEXT;
ALTER TABLE "PublishedAnnouncement" ADD COLUMN "emailDeliveryDeadline" TIMESTAMP(3);
