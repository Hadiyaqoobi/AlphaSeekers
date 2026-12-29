CREATE TABLE "LibraryCompletedBook" (
  "id" TEXT NOT NULL,
  "readingMonth" VARCHAR(7) NOT NULL,
  "bookTitle" VARCHAR(200) NOT NULL,
  "completionDate" DATE NOT NULL,
  "guestFirstName" VARCHAR(80) NOT NULL,
  "guestLastName" VARCHAR(80) NOT NULL,
  "guestProfession" VARCHAR(160) NOT NULL,
  "recordingUrl" VARCHAR(100),
  "photo" BYTEA,
  "photoContentType" VARCHAR(30),
  "publishedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LibraryCompletedBook_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LibraryCompletedBook_month_date_match" CHECK ("readingMonth" = to_char("completionDate", 'YYYY-MM')),
  CONSTRAINT "LibraryCompletedBook_photo_pair" CHECK (("photo" IS NULL AND "photoContentType" IS NULL) OR ("photo" IS NOT NULL AND "photoContentType" IS NOT NULL AND "photoContentType" = 'image/png' AND octet_length("photo") BETWEEN 1 AND 524288))
);
CREATE UNIQUE INDEX "LibraryCompletedBook_readingMonth_key" ON "LibraryCompletedBook"("readingMonth");
CREATE INDEX "LibraryCompletedBook_publishedAt_completionDate_idx" ON "LibraryCompletedBook"("publishedAt", "completionDate" DESC);
