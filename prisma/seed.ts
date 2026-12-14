// Adds the two Site 2 cameras. Safe to run again (updates instead of duplicating).
import { config } from "dotenv";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "../lib/generated/prisma/client";
import { CAMERA_INSTRUCTIONS } from "../lib/camera-instructions";

config({ path: ".env.local" });

const prisma = new PrismaClient({
  adapter: new PrismaNeon({ connectionString: process.env.DATABASE_URL }),
});

const cameras = [
  {
    name: "sales 1",
    site: "kavach-site2",
    channel: 3,
    mediamtxPath: "kavach-site2/ch3",
    aiInstructions: CAMERA_INSTRUCTIONS["kavach-site2/ch3"],
  },
  {
    name: "ws reception",
    site: "kavach-site2",
    channel: 8,
    mediamtxPath: "kavach-site2/ch8",
    aiInstructions: CAMERA_INSTRUCTIONS["kavach-site2/ch8"],
  },
];

async function main() {
  for (const cam of cameras) {
    await prisma.camera.upsert({
      where: { mediamtxPath: cam.mediamtxPath },
      update: cam,
      create: cam,
    });
    console.log(`Seeded camera: ${cam.name} (${cam.mediamtxPath})`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
