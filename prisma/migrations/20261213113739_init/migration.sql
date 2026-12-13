-- CreateEnum
CREATE TYPE "RuleStatus" AS ENUM ('active', 'paused', 'hidden');

-- CreateEnum
CREATE TYPE "AlertType" AS ENUM ('SOP', 'SYSTEM');

-- CreateEnum
CREATE TYPE "AlertReview" AS ENUM ('unreviewed', 'correct', 'false_alarm');

-- CreateEnum
CREATE TYPE "HealthStatus" AS ENUM ('healthy', 'warning', 'failed');

-- CreateTable
CREATE TABLE "Camera" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "site" TEXT NOT NULL,
    "channel" INTEGER NOT NULL,
    "mediamtxPath" TEXT NOT NULL,
    "videodbStreamId" TEXT,
    "videodbDescriptionId" TEXT,
    "aiInstructions" TEXT NOT NULL,
    "isOn" BOOLEAN NOT NULL DEFAULT false,
    "lastOnAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Camera_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Rule" (
    "id" TEXT NOT NULL,
    "cameraId" TEXT NOT NULL,
    "textAsTyped" TEXT NOT NULL,
    "strictText" TEXT NOT NULL,
    "videodbEventId" TEXT,
    "videodbAlertId" TEXT,
    "status" "RuleStatus" NOT NULL DEFAULT 'active',
    "cooldownMinutes" INTEGER NOT NULL DEFAULT 2,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Rule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Alert" (
    "id" TEXT NOT NULL,
    "type" "AlertType" NOT NULL,
    "ruleId" TEXT,
    "cameraId" TEXT NOT NULL,
    "startTime" TIMESTAMP(3) NOT NULL,
    "endTime" TIMESTAMP(3) NOT NULL,
    "confidence" DOUBLE PRECISION,
    "reason" TEXT NOT NULL,
    "clipUrl" TEXT,
    "review" "AlertReview" NOT NULL DEFAULT 'unreviewed',
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Alert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HealthCheck" (
    "id" TEXT NOT NULL,
    "cameraId" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "videoLive" BOOLEAN NOT NULL,
    "bytesGrowing" BOOLEAN NOT NULL,
    "videodbOn" BOOLEAN NOT NULL,
    "lastDescriptionAt" TIMESTAMP(3),
    "status" "HealthStatus" NOT NULL,
    "note" TEXT,

    CONSTRAINT "HealthCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StreamSession" (
    "id" TEXT NOT NULL,
    "cameraId" TEXT NOT NULL,
    "onAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "offAt" TIMESTAMP(3),
    "minutes" DOUBLE PRECISION,
    "estimatedCostUsd" DOUBLE PRECISION,

    CONSTRAINT "StreamSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Camera_mediamtxPath_key" ON "Camera"("mediamtxPath");

-- CreateIndex
CREATE UNIQUE INDEX "Rule_videodbAlertId_key" ON "Rule"("videodbAlertId");

-- CreateIndex
CREATE INDEX "Rule_cameraId_idx" ON "Rule"("cameraId");

-- CreateIndex
CREATE INDEX "Alert_receivedAt_idx" ON "Alert"("receivedAt");

-- CreateIndex
CREATE INDEX "Alert_cameraId_idx" ON "Alert"("cameraId");

-- CreateIndex
CREATE INDEX "HealthCheck_cameraId_checkedAt_idx" ON "HealthCheck"("cameraId", "checkedAt");

-- CreateIndex
CREATE INDEX "StreamSession_cameraId_onAt_idx" ON "StreamSession"("cameraId", "onAt");

-- AddForeignKey
ALTER TABLE "Rule" ADD CONSTRAINT "Rule_cameraId_fkey" FOREIGN KEY ("cameraId") REFERENCES "Camera"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "Rule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_cameraId_fkey" FOREIGN KEY ("cameraId") REFERENCES "Camera"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HealthCheck" ADD CONSTRAINT "HealthCheck_cameraId_fkey" FOREIGN KEY ("cameraId") REFERENCES "Camera"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StreamSession" ADD CONSTRAINT "StreamSession_cameraId_fkey" FOREIGN KEY ("cameraId") REFERENCES "Camera"("id") ON DELETE CASCADE ON UPDATE CASCADE;
