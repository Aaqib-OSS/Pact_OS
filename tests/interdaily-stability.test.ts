import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCircadianNPCRA,
  type CircadianStabilityResult,
} from '../src/lib/analytics/interdaily-stability';

/** Repeat the same 24-hour activity template across `days` days. */
function repeatingProfile(template: number[], days: number): number[][] {
  return Array.from({ length: days }, () => [...template]);
}

/** Deterministic pseudo-random values in [0, 60] for a noisy profile. */
function whiteNoiseProfile(days: number, seed: number): number[][] {
  let state = seed;
  const next = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  return Array.from({ length: days }, () =>
    Array.from({ length: 24 }, () => Math.round(next() * 60))
  );
}

test('Circadian NPCRA — interdaily stability and intradaily variability', async (t) => {
  await t.test('clockwork profile yields maximum stability and low variability', () => {
    // A smooth 24-hour activity curve repeated each day: highly synchronized
    // to the 24h rhythm (IS=1) with gradual within-day transitions (low IV).
    const template = [
      0, 0, 0, 0, 0, 5, 10, 18, 28, 38, 45, 50,
      47, 40, 30, 20, 12, 6, 2, 0, 0, 0, 0, 0,
    ];
    const result = calculateCircadianNPCRA(repeatingProfile(template, 5));
    assert.equal(result.interdailyStability, 1);
    assert.ok(result.intradailyVariability < 0.2, `IV=${result.intradailyVariability}`);
    assert.equal(result.stabilityTier, 'rigid');
    assert.equal(result.totalDaysAnalyzed, 5);
  });

  await t.test('constant activity avoids division by zero with IS=1 and IV=0', () => {
    const result = calculateCircadianNPCRA(repeatingProfile(new Array(24).fill(30), 4));
    assert.equal(result.interdailyStability, 1);
    assert.equal(result.intradailyVariability, 0);
    assert.equal(result.meanDailyActivity, 720);
  });

  await t.test('white noise has markedly lower stability than a clockwork profile', () => {
    const clockwork = calculateCircadianNPCRA(
      repeatingProfile(Array.from({ length: 24 }, (_, h) => (h % 2 === 0 ? 50 : 0)), 6)
    );
    const noisy = calculateCircadianNPCRA(whiteNoiseProfile(6, 42));
    assert.ok(
      clockwork.interdailyStability > noisy.interdailyStability,
      `clockwork IS=${clockwork.interdailyStability} should exceed noise IS=${noisy.interdailyStability}`
    );
  });

  await t.test('return values are bounded and rounded to 4 decimal places', () => {
    const profiles = [
      repeatingProfile(Array.from({ length: 24 }, (_, h) => h), 3),
      whiteNoiseProfile(7, 7),
      repeatingProfile(new Array(24).fill(0), 3),
    ];
    for (const profile of profiles) {
      const result = calculateCircadianNPCRA(profile);
      assert.ok(result.interdailyStability >= 0 && result.interdailyStability <= 1);
      assert.ok(result.intradailyVariability >= 0 && result.intradailyVariability <= 2);
      assert.equal(result.interdailyStability, Number(result.interdailyStability.toFixed(4)));
      assert.equal(result.intradailyVariability, Number(result.intradailyVariability.toFixed(4)));
    }
  });

  await t.test('rejects fewer than three days', () => {
    assert.throws(() => calculateCircadianNPCRA([]), RangeError);
    assert.throws(() => calculateCircadianNPCRA([new Array(24).fill(1)]), RangeError);
    assert.throws(
      () => calculateCircadianNPCRA([new Array(24).fill(1), new Array(24).fill(2)]),
      RangeError
    );
  });

  await t.test('rejects malformed rows and non-finite values', () => {
    const valid = repeatingProfile(new Array(24).fill(1), 3);
    const shortRow = [new Array(24).fill(1), new Array(23).fill(1), new Array(24).fill(1)];
    assert.throws(() => calculateCircadianNPCRA(shortRow), RangeError);

    const nan = valid.map((row) => [...row]);
    nan[1][5] = Number.NaN;
    assert.throws(() => calculateCircadianNPCRA(nan), TypeError);
  });

  await t.test('tier fields are derived from the rounded scores', () => {
    const results: CircadianStabilityResult[] = [
      calculateCircadianNPCRA(repeatingProfile(Array.from({ length: 24 }, (_, h) => (h === 0 ? 60 : 1)), 4)),
      calculateCircadianNPCRA(whiteNoiseProfile(5, 99)),
      calculateCircadianNPCRA(repeatingProfile(new Array(24).fill(5), 3)),
    ];
    for (const r of results) {
      assert.ok(['rigid', 'synchronized', 'flexible', 'desynchronized'].includes(r.stabilityTier));
      assert.ok(['consolidated', 'moderate', 'fragmented', 'hyper_fragmented'].includes(r.fragmentationTier));
    }
  });
});
