// Pure-JS SHA-256 (FIPS 180-4) and Farming Journey Hash-Chain Verifier

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(n: number, x: number): number {
  return (x >>> n) | (x << (32 - n));
}

function utf8Encode(str: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c < 0x80) {
      bytes.push(c);
    } else if (c < 0x800) {
      bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    } else if (c < 0xd800 || c >= 0xe000) {
      bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    } else {
      i++;
      c = 0x10000 + (((c & 0x3ff) << 10) | (str.charCodeAt(i) & 0x3ff));
      bytes.push(
        0xf0 | (c >> 18),
        0x80 | ((c >> 12) & 0x3f),
        0x80 | ((c >> 6) & 0x3f),
        0x80 | (c & 0x3f)
      );
    }
  }
  return new Uint8Array(bytes);
}

export function sha256(message: string): string {
  const data = utf8Encode(message);
  const bitLen = data.length * 8;
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[data.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000) >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
      const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

export interface HashableActivity {
  id: string;
  cropId?: string;
  crop_id?: string;
  activityType?: string;
  activity_type?: string;
  title?: string;
  notes?: string;
  description?: string;
  dateIso?: string;
  date_iso?: string;
  created_at?: string;
  photoUrl?: string | null;
  photo_url?: string | null;
  photo_hash?: string | null;
  record_hash?: string | null;
  previous_hash?: string | null;
}

export type VerificationStatus = 'Verified' | 'Failed' | 'Incomplete';

export interface JourneyVerificationResult {
  status: VerificationStatus;
  rootHash: string;
  shortHash: string;
  verifiedCount: number;
  totalCount: number;
  brokenIndex?: number;
  reason?: string;
}

export function computeActivityHash(
  record: HashableActivity,
  previousHash: string
): string {
  const payload = JSON.stringify({
    id: record.id,
    cropId: record.cropId || record.crop_id || '',
    type: record.activityType || record.activity_type || '',
    title: record.title || '',
    notes: record.notes || record.description || '',
    date: record.dateIso || record.date_iso || record.created_at || '',
    photo: record.photoUrl || record.photo_url || '',
    photoHash: record.photo_hash || '',
    previousHash,
  });
  return sha256(payload);
}

export function verifyJourneyHashChain(
  records: HashableActivity[]
): JourneyVerificationResult {
  if (!records || records.length === 0) {
    return {
      status: 'Incomplete',
      rootHash: '0'.repeat(64),
      shortHash: '0x0000...0000',
      verifiedCount: 0,
      totalCount: 0,
      reason: 'No farming activities recorded yet.',
    };
  }

  let prevHash = 'GENESIS';
  let verifiedCount = 0;

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    if (rec.previous_hash && rec.previous_hash !== prevHash) {
      return {
        status: 'Failed',
        rootHash: prevHash,
        shortHash: `0x${prevHash.slice(0, 4).toUpperCase()}...${prevHash.slice(-4).toUpperCase()}`,
        verifiedCount,
        totalCount: records.length,
        brokenIndex: i,
        reason: `Chain link broken at activity #${i + 1} (reordered or deleted record).`,
      };
    }

    const expectedHash = computeActivityHash(rec, prevHash);

    if (rec.record_hash && rec.record_hash !== expectedHash) {
      return {
        status: 'Failed',
        rootHash: expectedHash,
        shortHash: `0x${expectedHash.slice(0, 4).toUpperCase()}...${expectedHash.slice(-4).toUpperCase()}`,
        verifiedCount,
        totalCount: records.length,
        brokenIndex: i,
        reason: `Hash mismatch at activity #${i + 1} (data modified).`,
      };
    }

    prevHash = expectedHash;
    verifiedCount++;
  }

  return {
    status: 'Verified',
    rootHash: prevHash,
    shortHash: `0x${prevHash.slice(0, 4).toUpperCase()}...${prevHash.slice(-4).toUpperCase()}`,
    verifiedCount,
    totalCount: records.length,
  };
}
