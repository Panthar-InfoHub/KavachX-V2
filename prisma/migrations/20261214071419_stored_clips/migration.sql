-- CreateEnum
CREATE TYPE "ClipSource" AS ENUM ('alert', 'search');

-- AlterTable
ALTER TABLE "Alert" ADD COLUMN     "storedClipId" TEXT;

-- CreateTable
CREATE TABLE "StoredClip" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "streamId" TEXT NOT NULL,
    "startS" INTEGER NOT NULL,
    "endS" INTEGER NOT NULL,
    "bytes" INTEGER NOT NULL,
    "source" "ClipSource" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoredClip_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StoredClip_key_key" ON "StoredClip"("key");

-- CreateIndex
CREATE UNIQUE INDEX "StoredClip_streamId_startS_endS_key" ON "StoredClip"("streamId", "startS", "endS");

-- CreateIndex
CREATE INDEX "Alert_storedClipId_idx" ON "Alert"("storedClipId");

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_storedClipId_fkey" FOREIGN KEY ("storedClipId") REFERENCES "StoredClip"("id") ON DELETE SET NULL ON UPDATE CASCADE;
