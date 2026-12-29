CREATE TABLE "LibraryManagerGrant" (
    "userId" TEXT NOT NULL,
    "grantedById" TEXT NOT NULL,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LibraryManagerGrant_pkey" PRIMARY KEY ("userId")
);
ALTER TABLE "LibraryManagerGrant" ADD CONSTRAINT "LibraryManagerGrant_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
