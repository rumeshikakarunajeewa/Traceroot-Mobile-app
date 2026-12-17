import "server-only";
import { createHash } from "node:crypto";

/**
 * Integrity checks for cultivation records, matching the mobile app:
 *   • integrity_hash must be a SHA-256 hex digest (frontend/src/lib/integrity.ts),
 *   • when records carry record_hash / previous_hash, the journey hash chain
 *     is re-computed exactly like frontend/src/utils/sha256.ts
 *     (verifyJourneyHashChain).
 */

export function isSha256(value: unknown): boolean {
  return typeof value === "string" && /^[0-9a-f]{64}$/i.test(value);
}

interface ChainRecord {
  id: string;
  harvest_id?: string | null;
  activity_type?: string | null;
  stage?: string | null;
  notes?: string | null;
  recorded_at?: Date | string | null;
  photo_url?: string | null;
  photo_hash?: string | null;
  record_hash?: string | null;
  previous_hash?: string | null;
}

export interface ChainResult {
  status: "Verified" | "Failed" | "Incomplete" | "Not chained";
  rootHash: string;
  verifiedCount: number;
  totalCount: number;
  brokenIndex?: number;
  reason?: string;
}

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function isoOf(v: Date | string | null | undefined): string {
  if (!v) return "";
  return v instanceof Date ? v.toISOString() : String(v);
}

export function verifyChain(records: ChainRecord[]): ChainResult {
  if (records.length === 0) {
    return { status: "Incomplete", rootHash: "0".repeat(64), verifiedCount: 0, totalCount: 0, reason: "No records yet." };
  }
  const chained = records.some((r) => r.record_hash || r.previous_hash);
  let prev = "GENESIS";
  let verified = 0;
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.previous_hash && r.previous_hash !== prev) {
      return {
        status: "Failed",
        rootHash: prev,
        verifiedCount: verified,
        totalCount: records.length,
        brokenIndex: i,
        reason: `Chain link broken at record #${i + 1} (reordered or deleted record).`,
      };
    }
    const expected = sha256(
      JSON.stringify({
        id: r.id,
        cropId: r.harvest_id ?? "",
        type: r.activity_type ?? "",
        title: r.activity_type || r.stage || "Activity",
        notes: r.notes ?? "",
        date: isoOf(r.recorded_at),
        photo: r.photo_url ?? "",
        photoHash: r.photo_hash ?? "",
        previousHash: prev,
      }),
    );
    if (r.record_hash && r.record_hash !== expected) {
      return {
        status: "Failed",
        rootHash: expected,
        verifiedCount: verified,
        totalCount: records.length,
        brokenIndex: i,
        reason: `Hash mismatch at record #${i + 1} (data modified).`,
      };
    }
    prev = expected;
    verified++;
  }
  return { status: chained ? "Verified" : "Not chained", rootHash: prev, verifiedCount: verified, totalCount: records.length };
}
