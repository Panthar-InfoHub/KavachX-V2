// Adds the two Site 2 cameras. Safe to run again (updates instead of duplicating).
import { config } from "dotenv";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "../lib/generated/prisma/client";

config({ path: ".env.local" });

const prisma = new PrismaClient({
  adapter: new PrismaNeon({ connectionString: process.env.DATABASE_URL }),
});

const baseInstructions = (place: string) =>
  [
    `This is a CCTV camera at ${place}.`,
    "Describe only what is clearly visible: people, what they are doing, and where they are.",
    "Mention a person only if you are sure it is a person. Never mistake boxes, bikes, mannequins, reflections or shadows for people.",
    "If no people are visible, say exactly: \"empty, no people\".",
    "Do not guess or imagine details you cannot see.",
  ].join(" ");

const cameras = [
  {
    name: "sales 1",
    site: "kavach-site2",
    channel: 3,
    mediamtxPath: "kavach-site2/ch3",
    aiInstructions: baseInstructions(
      "a busy bike showroom sales floor with many bikes on display"
    ),
  },
  {
    name: "ws reception",
    site: "kavach-site2",
    channel: 8,
    mediamtxPath: "kavach-site2/ch8",
    aiInstructions: baseInstructions(
      "a workshop reception desk with stairs nearby"
    ),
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
