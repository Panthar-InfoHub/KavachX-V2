-- CreateEnum
CREATE TYPE "AiEngine" AS ENUM ('VIDEODB', 'WATCHER');

-- CreateEnum
CREATE TYPE "CameraEngine" AS ENUM ('FOLLOW', 'VIDEODB', 'WATCHER');

-- AlterEnum
ALTER TYPE "ClipSource" ADD VALUE 'watcher';

-- AlterTable
ALTER TABLE "Camera" ADD COLUMN     "aiEngine" "CameraEngine" NOT NULL DEFAULT 'FOLLOW',
ADD COLUMN     "watcherLastSeenAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Alert" ADD COLUMN     "source" "AiEngine" NOT NULL DEFAULT 'VIDEODB';

-- AlterTable
ALTER TABLE "StoredClip" ADD COLUMN     "expiresAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Setting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "Description" (
    "id" TEXT NOT NULL,
    "cameraId" TEXT NOT NULL,
    "capturedAt" TIMESTAMP(3) NOT NULL,
    "text" TEXT NOT NULL,
    "peopleCount" INTEGER,
    "objects" TEXT[],
    "colours" TEXT[],
    "isNight" BOOLEAN NOT NULL DEFAULT false,
    "model" TEXT NOT NULL,
    "ruleHits" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Description_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiUsage" (
    "id" TEXT NOT NULL,
    "cameraId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "framesSeen" INTEGER NOT NULL DEFAULT 0,
    "framesSkipped" INTEGER NOT NULL DEFAULT 0,
    "aiCalls" INTEGER NOT NULL DEFAULT 0,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "estCostUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiUsage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Description_cameraId_capturedAt_idx" ON "Description"("cameraId", "capturedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AiUsage_cameraId_date_key" ON "AiUsage"("cameraId", "date");

-- AddForeignKey
ALTER TABLE "Description" ADD CONSTRAINT "Description_cameraId_fkey" FOREIGN KEY ("cameraId") REFERENCES "Camera"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiUsage" ADD CONSTRAINT "AiUsage_cameraId_fkey" FOREIGN KEY ("cameraId") REFERENCES "Camera"("id") ON DELETE CASCADE ON UPDATE CASCADE;

