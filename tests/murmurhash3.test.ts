import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  murmurHash3,
  murmurHash3Hex,
} from '../src/lib/data/murmurhash3';

describe('MurmurHash3 x86 32-bit (murmurhash3.ts)', () => {
  describe('Standard Test Vectors (cross-checked against mmh3)', () => {
    const vectors: Array<[string, number, string]> = [
      ['', 0, '00000000'],
      ['foo', 4138058784, 'f6a5c420'],
      ['hello', 613153351, '248bfa47'],
      ['pact_os', 309611527, '12744c07'],
      ['a', 1009084850, '3c2569b2'],
      ['ab', 2613040991, '9bbfd75f'],
      ['abc', 3017643002, 'b3dd93fa'],
      ['abcd', 1139631978, '43ed676a'],
      ['abcde', 3902511862, 'e89b9af6'],
      ['The quick brown fox jumps over the lazy dog', 776992547, '2e4ff723'],
    ];

    for (const [key, expected, expectedHex] of vectors) {
      it(`hashes ${JSON.stringify(key)} to ${expectedHex}`, () => {
        assert.strictEqual(murmurHash3(key), expected);
        assert.strictEqual(murmurHash3Hex(key), expectedHex);
      });
    }

    it('encodes input as UTF-8 (not UTF-16)', () => {
      // 'héllo' and an emoji verify multi-byte UTF-8 handling.
      assert.strictEqual(murmurHash3('héllo'), 3164577896);
      assert.strictEqual(murmurHash3Hex('héllo'), 'bc9fa068');
      assert.strictEqual(murmurHash3('😀'), 3199479546);
      assert.strictEqual(murmurHash3Hex('😀'), 'beb42efa');
    });
  });

  describe('Custom Seeds', () => {
    it('uses the supplied seed', () => {
      assert.strictEqual(murmurHash3('hello', { seed: 1 }), 3142237357);
      assert.strictEqual(murmurHash3('hello', { seed: 42 }), 3806057185);
      assert.strictEqual(murmurHash3('pact_os', { seed: 1 }), 4053955953);
      assert.strictEqual(murmurHash3('pact_os', { seed: 42 }), 2333456540);
    });

    it('coerces the seed to unsigned 32-bit', () => {
      assert.strictEqual(murmurHash3('hello', { seed: -1 }), 595297739);
      assert.strictEqual(
        murmurHash3('hello', { seed: 4294967295 }),
        murmurHash3('hello', { seed: -1 })
      );
      assert.strictEqual(
        murmurHash3('hello', { seed: 2 ** 32 + 1 }),
        murmurHash3('hello', { seed: 1 })
      );
    });

    it('treats an absent or undefined seed as zero', () => {
      assert.strictEqual(murmurHash3('hello'), murmurHash3('hello', {}));
      assert.strictEqual(
        murmurHash3('hello'),
        murmurHash3('hello', { seed: undefined })
      );
      assert.strictEqual(murmurHash3('hello'), 613153351);
    });
  });

  describe('Return Contract', () => {
    it('always returns an unsigned 32-bit integer', () => {
      const inputs = ['', 'a', 'abc', 'hello', 'pact_os', '😀', 'x'.repeat(100)];
      for (const input of inputs) {
        for (const seed of [0, 1, 42, -1]) {
          const hash = murmurHash3(input, { seed });
          assert.ok(Number.isInteger(hash));
          assert.ok(hash >= 0 && hash <= 4294967295);
        }
      }
    });

    it('formats hashes as lowercase 8-character zero-padded hex', () => {
      assert.strictEqual(murmurHash3Hex(''), '00000000');
      assert.strictEqual(murmurHash3Hex('foo'), 'f6a5c420');
      assert.strictEqual(murmurHash3Hex('pact_os'), '12744c07');
      for (const key of ['a', 'hello', '😀', 'x'.repeat(50)]) {
        assert.match(murmurHash3Hex(key), /^[0-9a-f]{8}$/);
      }
    });

    it('is deterministic across repeated calls', () => {
      const key = 'deterministic-bucketing-key';
      const first = murmurHash3Hex(key, { seed: 7 });
      for (let i = 0; i < 100; i += 1) {
        assert.strictEqual(murmurHash3Hex(key, { seed: 7 }), first);
      }
    });

    it('produces different hashes for different keys and seeds', () => {
      assert.notStrictEqual(murmurHash3('hello'), murmurHash3('hello!'));
      assert.notStrictEqual(
        murmurHash3('hello', { seed: 0 }),
        murmurHash3('hello', { seed: 1 })
      );
    });
  });

  describe('Input Validation', () => {
    it('throws TypeError when key is not a string', () => {
      assert.throws(() => murmurHash3(42 as unknown as string), TypeError);
      assert.throws(() => murmurHash3(null as unknown as string), TypeError);
      assert.throws(() => murmurHash3(undefined as unknown as string), TypeError);
      assert.throws(() => murmurHash3Hex(123 as unknown as string), TypeError);
    });

    it('throws TypeError for a non-finite seed', () => {
      assert.throws(
        () => murmurHash3('hello', { seed: Number.NaN }),
        TypeError
      );
      assert.throws(
        () => murmurHash3('hello', { seed: Infinity }),
        TypeError
      );
      assert.throws(
        () => murmurHash3('hello', { seed: '1' as unknown as number }),
        TypeError
      );
    });
  });
});
