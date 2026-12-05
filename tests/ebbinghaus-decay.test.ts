import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateHabitRetention,
  projectSpacedIntervals,
} from '../src/lib/habits/ebbinghaus-decay';

describe('Ebbinghaus Forgetting Curve & Spaced Retrieval Scheduler (ebbinghaus-decay.ts)', () => {
  describe('Zero Days Elapsed (Full Retention Anchor)', () => {
    it('returns retentionProbability 1.0 when daysElapsed is 0', () => {
      const estimate = calculateHabitRetention({
        daysElapsed: 0,
        repetitionCount: 1,
      });

      assert.strictEqual(estimate.retentionProbability, 1.0);
      assert.strictEqual(estimate.currentStabilityDays, 1.0);
      assert.strictEqual(estimate.isRetentionAtRisk, false);
      assert.strictEqual(estimate.recommendedNextIntervalDays, 1);
      assert.strictEqual(estimate.daysOverdue, 0);
    });

    it('keeps full retention at day zero regardless of repetition count or difficulty', () => {
      for (const repetitionCount of [0, 1, 4, 12]) {
        const estimate = calculateHabitRetention({
          daysElapsed: 0,
          repetitionCount,
          difficultyFactor: 2.5,
        });
        assert.strictEqual(estimate.retentionProbability, 1.0);
        assert.strictEqual(estimate.isRetentionAtRisk, false);
        assert.strictEqual(estimate.daysOverdue, 0);
      }
    });
  });

  describe('Exponential Retention Decay R(t) = exp(-t / S)', () => {
    it('matches exp(-1) after one day with default stability of one day', () => {
      const estimate = calculateHabitRetention({
        daysElapsed: 1,
        repetitionCount: 1,
      });

      assert.strictEqual(estimate.retentionProbability, 0.3679);
      assert.strictEqual(estimate.isRetentionAtRisk, true);
      assert.strictEqual(estimate.daysOverdue, 0);
    });

    it('matches exp(-2) after two days', () => {
      const estimate = calculateHabitRetention({
        daysElapsed: 2,
        repetitionCount: 1,
      });

      assert.strictEqual(estimate.retentionProbability, 0.1353);
      assert.strictEqual(estimate.daysOverdue, 1);
    });

    it('rounds retention to exactly 4 decimal places', () => {
      const estimate = calculateHabitRetention({
        daysElapsed: 0.5,
        repetitionCount: 1,
      });

      assert.strictEqual(estimate.retentionProbability, 0.6065);
    });

    it('bounds retention within [0, 1] even after extremely long absences', () => {
      const estimate = calculateHabitRetention({
        daysElapsed: 100000,
        repetitionCount: 1,
      });

      assert.strictEqual(estimate.retentionProbability, 0);
      assert.ok(estimate.retentionProbability >= 0);
      assert.ok(estimate.retentionProbability <= 1);
      assert.strictEqual(estimate.isRetentionAtRisk, true);
    });
  });

  describe('Stability Expansion S = S0 * (1 + f) ^ max(0, n - 1)', () => {
    it('uses the base stability for zero or one repetition', () => {
      const zero = calculateHabitRetention({ daysElapsed: 0, repetitionCount: 0 });
      const one = calculateHabitRetention({ daysElapsed: 0, repetitionCount: 1 });

      assert.strictEqual(zero.currentStabilityDays, 1.0);
      assert.strictEqual(one.currentStabilityDays, 1.0);
    });

    it('expands stability by the difficulty factor with each repetition', () => {
      const two = calculateHabitRetention({ daysElapsed: 0, repetitionCount: 2 });
      const three = calculateHabitRetention({ daysElapsed: 0, repetitionCount: 3 });
      const four = calculateHabitRetention({ daysElapsed: 0, repetitionCount: 4 });

      assert.strictEqual(two.currentStabilityDays, 2.3);
      assert.strictEqual(three.currentStabilityDays, 5.29);
      assert.strictEqual(four.currentStabilityDays, 12.167);
    });

    it('honors a custom initial stability and difficulty factor', () => {
      const estimate = calculateHabitRetention({
        daysElapsed: 23,
        repetitionCount: 2,
        initialStabilityDays: 10,
        difficultyFactor: 1.3,
      });

      assert.strictEqual(estimate.currentStabilityDays, 23);
      assert.strictEqual(estimate.retentionProbability, 0.3679);
    });

    it('flattens decay as stability grows across repetitions', () => {
      const first = calculateHabitRetention({ daysElapsed: 2, repetitionCount: 1 });
      const second = calculateHabitRetention({ daysElapsed: 2, repetitionCount: 2 });

      assert.ok(second.retentionProbability > first.retentionProbability);
      assert.strictEqual(second.retentionProbability, 0.4191);
    });

    it('supports the documented difficulty range endpoints', () => {
      const easy = calculateHabitRetention({
        daysElapsed: 4,
        repetitionCount: 3,
        difficultyFactor: 1.0,
      });
      const hard = calculateHabitRetention({
        daysElapsed: 3.5,
        repetitionCount: 2,
        difficultyFactor: 2.5,
      });

      assert.strictEqual(easy.currentStabilityDays, 4);
      assert.strictEqual(easy.retentionProbability, 0.3679);
      assert.strictEqual(hard.currentStabilityDays, 3.5);
      assert.strictEqual(hard.retentionProbability, 0.3679);
    });
  });

  describe('Target Retention Threshold & Risk Flag', () => {
    it('uses 0.85 as the default risk threshold', () => {
      const safe = calculateHabitRetention({ daysElapsed: 0.1, repetitionCount: 1 });
      const risky = calculateHabitRetention({ daysElapsed: 0.3, repetitionCount: 1 });

      assert.strictEqual(safe.retentionProbability, 0.9048);
      assert.strictEqual(safe.isRetentionAtRisk, false);
      assert.strictEqual(risky.retentionProbability, 0.7408);
      assert.strictEqual(risky.isRetentionAtRisk, true);
    });

    it('accepts a custom target retention threshold', () => {
      const estimate = calculateHabitRetention(
        { daysElapsed: 0.7, repetitionCount: 1 },
        0.5
      );

      assert.strictEqual(estimate.retentionProbability, 0.4966);
      assert.strictEqual(estimate.isRetentionAtRisk, true);
    });

    it('derives the next interval from dt = -S * ln(R_target) and rounds up', () => {
      const estimate = calculateHabitRetention(
        { daysElapsed: 0, repetitionCount: 1 },
        0.01
      );

      // -1 * ln(0.01) = 4.6052 -> ceil to 5 whole days
      assert.strictEqual(estimate.recommendedNextIntervalDays, 5);
      assert.strictEqual(estimate.daysOverdue, 0);
    });

    it('reports overdue days only after the recommended review date', () => {
      const onTime = calculateHabitRetention(
        { daysElapsed: 5, repetitionCount: 1 },
        0.01
      );
      const late = calculateHabitRetention(
        { daysElapsed: 8, repetitionCount: 1 },
        0.01
      );

      assert.strictEqual(onTime.daysOverdue, 0);
      assert.strictEqual(late.daysOverdue, 3);
    });

    it('never recommends a same-day or negative review interval', () => {
      for (const threshold of [0.85, 0.99, 1.0]) {
        const estimate = calculateHabitRetention(
          { daysElapsed: 0, repetitionCount: 1 },
          threshold
        );
        assert.ok(estimate.recommendedNextIntervalDays >= 1);
        assert.strictEqual(estimate.daysOverdue, 0);
      }
    });
  });

  describe('projectSpacedIntervals()', () => {
    it('returns an empty schedule for zero reviews', () => {
      assert.deepStrictEqual(projectSpacedIntervals(0), []);
    });

    it('anchors the first review at one day', () => {
      assert.deepStrictEqual(projectSpacedIntervals(1), [1]);
    });

    it('produces strictly increasing positive integer intervals', () => {
      const intervals = projectSpacedIntervals(8);

      assert.deepStrictEqual(intervals, [1, 3, 7, 17, 40, 92, 212, 488]);
      for (let i = 0; i < intervals.length; i += 1) {
        assert.ok(Number.isInteger(intervals[i]));
        assert.ok(intervals[i] > 0);
        if (i > 0) {
          assert.ok(intervals[i] > intervals[i - 1]);
        }
      }
    });

    it('widens the schedule when difficulty increases', () => {
      const easy = projectSpacedIntervals(5, 1.0);
      const defaultFactor = projectSpacedIntervals(5);
      const hard = projectSpacedIntervals(5, 2.5);

      assert.deepStrictEqual(easy, [1, 2, 4, 8, 16]);
      assert.deepStrictEqual(defaultFactor, [1, 3, 7, 17, 40]);
      assert.deepStrictEqual(hard, [1, 4, 14, 49, 172]);
      for (let i = 0; i < easy.length; i += 1) {
        assert.ok(defaultFactor[i] >= easy[i]);
        assert.ok(hard[i] >= defaultFactor[i]);
      }
    });
  });

  describe('Input Validation', () => {
    it('throws TypeError when params is not an object', () => {
      assert.throws(
        () => calculateHabitRetention(null as unknown as never),
        TypeError
      );
      assert.throws(
        () => calculateHabitRetention('x' as unknown as never),
        TypeError
      );
      assert.throws(
        () => calculateHabitRetention(undefined as unknown as never),
        TypeError
      );
    });

    it('throws TypeError for non-finite daysElapsed and repetitionCount', () => {
      assert.throws(
        () => calculateHabitRetention({ daysElapsed: '1' as unknown as number, repetitionCount: 1 }),
        TypeError
      );
      assert.throws(
        () => calculateHabitRetention({ daysElapsed: Number.NaN, repetitionCount: 1 }),
        TypeError
      );
      assert.throws(
        () => calculateHabitRetention({ daysElapsed: Infinity, repetitionCount: 1 }),
        TypeError
      );
      assert.throws(
        () => calculateHabitRetention({ daysElapsed: 1, repetitionCount: Number.NaN }),
        TypeError
      );
    });

    it('throws RangeError for negative daysElapsed', () => {
      assert.throws(
        () => calculateHabitRetention({ daysElapsed: -0.1, repetitionCount: 1 }),
        RangeError
      );
    });

    it('throws RangeError for negative or fractional repetitionCount', () => {
      assert.throws(
        () => calculateHabitRetention({ daysElapsed: 1, repetitionCount: -1 }),
        RangeError
      );
      assert.throws(
        () => calculateHabitRetention({ daysElapsed: 1, repetitionCount: 1.5 }),
        RangeError
      );
    });

    it('validates initialStabilityDays', () => {
      assert.throws(
        () => calculateHabitRetention({
          daysElapsed: 1,
          repetitionCount: 1,
          initialStabilityDays: '1' as unknown as number,
        }),
        TypeError
      );
      assert.throws(
        () => calculateHabitRetention({
          daysElapsed: 1,
          repetitionCount: 1,
          initialStabilityDays: 0,
        }),
        RangeError
      );
      assert.throws(
        () => calculateHabitRetention({
          daysElapsed: 1,
          repetitionCount: 1,
          initialStabilityDays: -5,
        }),
        RangeError
      );
    });

    it('validates difficultyFactor in calculateHabitRetention', () => {
      assert.throws(
        () => calculateHabitRetention({
          daysElapsed: 1,
          repetitionCount: 1,
          difficultyFactor: Number.NaN,
        }),
        TypeError
      );
      assert.throws(
        () => calculateHabitRetention({
          daysElapsed: 1,
          repetitionCount: 1,
          difficultyFactor: 0.9,
        }),
        RangeError
      );
      assert.throws(
        () => calculateHabitRetention({
          daysElapsed: 1,
          repetitionCount: 1,
          difficultyFactor: 2.6,
        }),
        RangeError
      );
    });

    it('validates targetRetentionThreshold', () => {
      assert.throws(
        () => calculateHabitRetention({ daysElapsed: 1, repetitionCount: 1 }, Number.NaN),
        TypeError
      );
      assert.throws(
        () => calculateHabitRetention({ daysElapsed: 1, repetitionCount: 1 }, 0),
        RangeError
      );
      assert.throws(
        () => calculateHabitRetention({ daysElapsed: 1, repetitionCount: 1 }, 1.1),
        RangeError
      );
    });

    it('validates projectSpacedIntervals arguments', () => {
      assert.throws(() => projectSpacedIntervals('3' as unknown as number), TypeError);
      assert.throws(() => projectSpacedIntervals(Number.NaN), TypeError);
      assert.throws(() => projectSpacedIntervals(-1), RangeError);
      assert.throws(() => projectSpacedIntervals(2.5), RangeError);
      assert.throws(() => projectSpacedIntervals(3, 2.6), RangeError);
    });
  });
});
