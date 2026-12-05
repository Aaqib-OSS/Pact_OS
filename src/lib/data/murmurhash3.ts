/**
 * MurmurHash3 x86 32-bit Deterministic Hash Generator
 *
 * A fast, non-cryptographic hash with good avalanche properties, suitable for
 * hash tables, Bloom filter membership queries, and consistent partition
 * bucketing. The input string is encoded as UTF-8 before hashing so results
 * are deterministic for non-ASCII text.
 *
 * Algorithm (Austin Appleby's MurmurHash3 x86_32):
 *   h = seed
 *   for each 4-byte little-endian block k1:
 *     k1 *= c1; k1 = rotl(k1, 15); k1 *= c2; h ^= k1
 *     h = rotl(h, 13); h = h * 5 + 0xe6546b64
 *   tail bytes handled in 3/2/1-byte cases
 *   finalization mix with 0x85ebca6b / 0xc2b2ae35
 *
 * Zero external dependencies.
 *
 * @module src/lib/data/murmurhash3
 */

export interface MurmurHashOptions {
  /** Optional seed (default: 0). Must be a finite number; coerced to uint32. */
  seed?: number;
}

const C1 = 0xcc9e2d51;
const C2 = 0x1b873593;
const R1 = 15;
const R2 = 13;
const M = 5;
const N = 0xe6546b64;

/** Left rotate a 32-bit integer by `bits` positions. */
function rotl32(value: number, bits: number): number {
  return (value << bits) | (value >>> (32 - bits));
}

/** Finalization mix (avalanche) of the MurmurHash3 x86_32 algorithm. */
function fmix32(value: number): number {
  let h = value;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Returns an unsigned 32-bit integer hash (0 to 4294967295) for the input.
 *
 * @param key String to hash; encoded as UTF-8 before processing.
 * @param options Optional seed settings.
 * @throws {TypeError} If key is not a string, or seed is provided but not finite.
 */
export function murmurHash3(key: string, options?: MurmurHashOptions): number {
  if (typeof key !== 'string') {
    throw new TypeError('key must be a string');
  }

  let seed = 0;
  if (options?.seed !== undefined) {
    const provided = options.seed;
    if (typeof provided !== 'number' || !Number.isFinite(provided)) {
      throw new TypeError('seed must be a finite number');
    }
    seed = provided >>> 0;
  }

  const bytes = new TextEncoder().encode(key);
  const length = bytes.length;
  const blockCount = length >>> 2; // floor(length / 4)
  let h = seed;

  for (let i = 0; i < blockCount; i += 1) {
    const offset = i * 4;
    let k1 =
      bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24);

    k1 = Math.imul(k1, C1);
    k1 = rotl32(k1, R1);
    k1 = Math.imul(k1, C2);
    h ^= k1;
    h = rotl32(h, R2);
    h = (Math.imul(h, M) + N) >>> 0;
  }

  // Remaining 1-3 bytes, little-endian.
  let k1 = 0;
  const tailOffset = blockCount * 4;
  switch (length & 3) {
    case 3:
      k1 ^= bytes[tailOffset + 2] << 16;
    // falls through
    case 2:
      k1 ^= bytes[tailOffset + 1] << 8;
    // falls through
    case 1:
      k1 ^= bytes[tailOffset];
      k1 = Math.imul(k1, C1);
      k1 = rotl32(k1, R1);
      k1 = Math.imul(k1, C2);
      h ^= k1;
      break;
    default:
      break;
  }

  h ^= length;
  return fmix32(h);
}

/**
 * Formats a 32-bit hash integer into an 8-character zero-padded hex string.
 *
 * @param key String to hash.
 * @param options Optional seed settings.
 * @returns Lowercase 8-character hex representation of the unsigned hash.
 */
export function murmurHash3Hex(key: string, options?: MurmurHashOptions): string {
  return murmurHash3(key, options).toString(16).padStart(8, '0');
}
