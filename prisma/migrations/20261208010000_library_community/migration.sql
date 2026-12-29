CREATE TABLE "LibraryGuest" (
    "id" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "bookTitle" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LibraryGuest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "LibraryGuest_publishedAt_id_idx" ON "LibraryGuest"("publishedAt" DESC, "id" DESC);

CREATE TABLE "LibraryPrivateInvite" (
    "id" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LibraryPrivateInvite_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LibraryPrivateInvite_single_setting" CHECK ("id" = 'library-whatsapp')
);
