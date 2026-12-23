-- AlterTable
ALTER TABLE "Admin" ADD COLUMN "owner" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "totpSecretEnc" TEXT,
ADD COLUMN "totpEnabledAt" TIMESTAMPTZ(3),
ADD COLUMN "lastTotpStep" INTEGER;

-- The first admin manages the others.
UPDATE "Admin" SET "owner" = true WHERE "id" = (SELECT "id" FROM "Admin" ORDER BY "createdAt" LIMIT 1);

-- CreateTable
CREATE TABLE "BlockedSender" (
    "id" UUID NOT NULL,
    "adminId" UUID NOT NULL,
    "pattern" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BlockedSender_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Backup" (
    "day" TEXT NOT NULL,
    "messages" INTEGER NOT NULL,
    "finishedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Backup_pkey" PRIMARY KEY ("day")
);

-- CreateIndex
CREATE UNIQUE INDEX "BlockedSender_adminId_pattern_key" ON "BlockedSender"("adminId", "pattern");

-- AddForeignKey
ALTER TABLE "BlockedSender" ADD CONSTRAINT "BlockedSender_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE CASCADE ON UPDATE CASCADE;
