#!/usr/bin/env node
/**
 * One-shot Qdrant memory maintenance: payload indexes + duplicate summaries.
 * Usage: node scripts/memory-dedupe.mjs [--dry-run]
 */
import { QdrantRest, dedupeSummaries, ensureMemoryIndexes } from "./knowledge-lib.mjs";

const dryRun = process.argv.includes("--dry-run");
const url = process.env.QDRANT_URL || "http://qdrant:6333";
const rest = new QdrantRest({
  url,
  collection: process.env.MEMORY_COLLECTION || "agent-memory",
});
const log = (message) => console.log(message);

await ensureMemoryIndexes(rest);
const result = await dedupeSummaries(rest, { dryRun, log });
console.log(
  `scanned=${result.scanned} groups=${result.groups} duplicates=${result.removed}${dryRun ? " (dry run)" : ""}`,
);
