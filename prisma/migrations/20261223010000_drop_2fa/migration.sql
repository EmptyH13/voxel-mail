-- AlterTable
ALTER TABLE "Admin" DROP COLUMN "lastTotpStep",
DROP COLUMN "totpEnabledAt",
DROP COLUMN "totpSecretEnc";
