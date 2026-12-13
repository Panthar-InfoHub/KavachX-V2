-- CreateEnum
CREATE TYPE "AiState" AS ENUM ('off', 'starting', 'on', 'error');

-- AlterTable
ALTER TABLE "Camera" ADD COLUMN     "aiError" TEXT,
ADD COLUMN     "aiState" "AiState" NOT NULL DEFAULT 'off',
ADD COLUMN     "freshRetried" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "startingSince" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "StreamSession" ADD COLUMN     "offReason" TEXT,
ADD COLUMN     "videodbStreamId" TEXT;
