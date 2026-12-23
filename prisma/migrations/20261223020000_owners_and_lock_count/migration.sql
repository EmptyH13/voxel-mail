-- AlterTable
ALTER TABLE "Admin" ADD COLUMN "lockCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Mailbox" ADD COLUMN "adminId" UUID;
ALTER TABLE "Account" ADD COLUMN "adminId" UUID;

-- Everything that already exists belongs to the first admin.
UPDATE "Mailbox" SET "adminId" = (SELECT "id" FROM "Admin" ORDER BY "createdAt" LIMIT 1);
UPDATE "Account" SET "adminId" = (SELECT "id" FROM "Admin" ORDER BY "createdAt" LIMIT 1);

ALTER TABLE "Mailbox" ALTER COLUMN "adminId" SET NOT NULL;
ALTER TABLE "Account" ALTER COLUMN "adminId" SET NOT NULL;

-- CreateIndex
CREATE INDEX "Mailbox_adminId_idx" ON "Mailbox"("adminId");
CREATE INDEX "Account_adminId_idx" ON "Account"("adminId");

-- AddForeignKey
ALTER TABLE "Mailbox" ADD CONSTRAINT "Mailbox_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Account" ADD CONSTRAINT "Account_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
