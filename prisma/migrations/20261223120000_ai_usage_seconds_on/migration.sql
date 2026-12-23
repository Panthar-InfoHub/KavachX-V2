-- Hours watched per camera per day (new engine), for "total cost · hours" on the Cameras page.
ALTER TABLE "AiUsage" ADD COLUMN "secondsOn" INTEGER NOT NULL DEFAULT 0;

-- Days before this column: the watcher took 1 picture every 10 s, so seconds watched = pictures × 10.
UPDATE "AiUsage" SET "secondsOn" = "framesSeen" * 10;
