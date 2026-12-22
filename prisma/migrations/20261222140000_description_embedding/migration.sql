-- Phase 7: search on our own descriptions. pgvector's half-precision vectors (768 numbers ≈ 1.5 KB a row).
CREATE EXTENSION IF NOT EXISTS vector;

ALTER TABLE "Description" ADD COLUMN "embedding" halfvec(768);
