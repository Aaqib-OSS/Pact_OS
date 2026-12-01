import test from 'node:test';
import assert from 'node:assert/strict';
import {
  scoreEpworthSleepiness,
  validateEpworthResponses,
  type DozeChance,
  type EpworthResponses,
  type SleepinessTier,
} from '../src/lib/health/epworth-sleepiness';

/** Build a full response set, then override selected fields by index. */
function responsesWith(values: number[]): EpworthResponses {
  const keys: (keyof EpworthResponses)[] = [
    'sittingReading',
    'watchingTv',
    'sittingInactiveInPublic',
    'passengerInCarHour',
    'lyingDownAfternoon',
    'sittingTalking',
    'sittingQuietlyAfterLunch',
    'stoppedInTrafficMinutes',
  ];
  const result = {} as EpworthResponses;
  keys.forEach((key, i) => {
    result[key] = values[i] as DozeChance;
  });
  return result;
}

/** Distribute a target total across the 8 items, clamping each to 0–3. */
function responsesSummingTo(total: number): EpworthResponses {
  const values = new Array(8).fill(0) as number[];
  let remaining = total;
  for (let i = 0; i < 8 && remaining > 0; i++) {
    const give = Math.min(3, remaining);
    values[i] = give;
    remaining -= give;
  }
  return responsesWith(values);
}

test('Epworth Sleepiness Scale — scoring, tiers and validation', async (t) => {
  await t.test('zero responses produce a lower-normal score', () => {
    const result = scoreEpworthSleepiness(responsesSummingTo(0));
    assert.equal(result.totalScore, 0);
    assert.equal(result.tier, 'lower_normal');
    assert.equal(result.isExcessiveDaytimeSleepiness, false);
    assert.equal(result.highRiskActivitiesProhibited, false);
  });

  await t.test('maximum responses produce a severe score with both flags set', () => {
    const result = scoreEpworthSleepiness(responsesSummingTo(24));
    assert.equal(result.totalScore, 24);
    assert.equal(result.tier, 'severe_excessive');
    assert.equal(result.isExcessiveDaytimeSleepiness, true);
    assert.equal(result.highRiskActivitiesProhibited, true);
  });

  await t.test('boundary scores map to the correct clinical tier', () => {
    const expected: [number, SleepinessTier][] = [
      [0, 'lower_normal'],
      [5, 'lower_normal'],
      [6, 'higher_normal'],
      [10, 'higher_normal'],
      [11, 'mild_excessive'],
      [12, 'mild_excessive'],
      [13, 'moderate_excessive'],
      [15, 'moderate_excessive'],
      [16, 'severe_excessive'],
      [24, 'severe_excessive'],
    ];
    for (const [score, tier] of expected) {
      assert.equal(scoreEpworthSleepiness(responsesSummingTo(score)).tier, tier, `score ${score}`);
    }
  });

  await t.test('excessive sleepiness flag flips strictly at 11', () => {
    assert.equal(scoreEpworthSleepiness(responsesSummingTo(10)).isExcessiveDaytimeSleepiness, false);
    assert.equal(scoreEpworthSleepiness(responsesSummingTo(11)).isExcessiveDaytimeSleepiness, true);
    assert.equal(scoreEpworthSleepiness(responsesSummingTo(24)).isExcessiveDaytimeSleepiness, true);
  });

  await t.test('high-risk activity flag flips strictly at 16', () => {
    assert.equal(scoreEpworthSleepiness(responsesSummingTo(15)).highRiskActivitiesProhibited, false);
    assert.equal(scoreEpworthSleepiness(responsesSummingTo(16)).highRiskActivitiesProhibited, true);
  });

  await t.test('every tier has a non-empty label and recommended action', () => {
    for (const score of [0, 6, 11, 13, 16]) {
      const result = scoreEpworthSleepiness(responsesSummingTo(score));
      assert.ok(result.label.length > 0, `label at ${score}`);
      assert.ok(result.recommendedAction.length > 0, `action at ${score}`);
    }
  });

  await t.test('validateEpworthResponses accepts well-formed payloads', () => {
    assert.equal(validateEpworthResponses(responsesSummingTo(12)), true);
    assert.equal(validateEpworthResponses(responsesSummingTo(0)), true);
    assert.equal(validateEpworthResponses(responsesSummingTo(24)), true);
  });

  await t.test('validateEpworthResponses rejects malformed payloads', () => {
    const valid = responsesSummingTo(10);
    assert.equal(validateEpworthResponses(null), false);
    assert.equal(validateEpworthResponses(undefined), false);
    assert.equal(validateEpworthResponses(42), false);
    assert.equal(validateEpworthResponses('x'), false);
    assert.equal(validateEpworthResponses([]), false);
    assert.equal(validateEpworthResponses({}), false);

    const missing = { ...valid } as Record<string, unknown>;
    delete missing.watchingTv;
    assert.equal(validateEpworthResponses(missing), false);

    const outOfRange = { ...valid, watchingTv: 4 };
    assert.equal(validateEpworthResponses(outOfRange), false);

    const negative = { ...valid, watchingTv: -1 };
    assert.equal(validateEpworthResponses(negative), false);

    const nonInteger = { ...valid, watchingTv: 1.5 };
    assert.equal(validateEpworthResponses(nonInteger), false);

    const stringValue = { ...valid, watchingTv: '2' };
    assert.equal(validateEpworthResponses(stringValue), false);
  });

  await t.test('scoreEpworthSleepiness throws on invalid answers', () => {
    const valid = responsesSummingTo(10);
    const outOfRange = { ...valid, watchingTv: 9 } as unknown as EpworthResponses;
    assert.throws(() => scoreEpworthSleepiness(outOfRange), TypeError);
    assert.throws(() => scoreEpworthSleepiness({} as EpworthResponses), TypeError);
    assert.throws(
      () => scoreEpworthSleepiness(null as unknown as EpworthResponses),
      TypeError
    );
  });
});
