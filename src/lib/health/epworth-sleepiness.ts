/**
 * Epworth Sleepiness Scale (ESS) — Daytime Somnolence & Alertness Deficit Scorer
 *
 * Implements the Epworth Sleepiness Scale (Dr. Murray Johns, 1991), the
 * international gold standard for measuring subjective daytime sleepiness.
 * Eight standardized situations are rated 0–3, summed to a 0–24 score, and
 * mapped to clinical somnolence tiers with actionable productivity flags.
 *
 * @module src/lib/health/epworth-sleepiness
 */

export type DozeChance = 0 | 1 | 2 | 3;

export interface EpworthResponses {
  sittingReading: DozeChance;
  watchingTv: DozeChance;
  sittingInactiveInPublic: DozeChance;
  passengerInCarHour: DozeChance;
  lyingDownAfternoon: DozeChance;
  sittingTalking: DozeChance;
  sittingQuietlyAfterLunch: DozeChance;
  stoppedInTrafficMinutes: DozeChance;
}

export type SleepinessTier =
  | 'lower_normal'
  | 'higher_normal'
  | 'mild_excessive'
  | 'moderate_excessive'
  | 'severe_excessive';

export interface EpworthEvaluation {
  totalScore: number;
  tier: SleepinessTier;
  label: string;
  isExcessiveDaytimeSleepiness: boolean;
  highRiskActivitiesProhibited: boolean;
  recommendedAction: string;
}

const RESPONSE_KEYS: readonly (keyof EpworthResponses)[] = [
  'sittingReading',
  'watchingTv',
  'sittingInactiveInPublic',
  'passengerInCarHour',
  'lyingDownAfternoon',
  'sittingTalking',
  'sittingQuietlyAfterLunch',
  'stoppedInTrafficMinutes',
];

const VALID_CHANCES: readonly DozeChance[] = [0, 1, 2, 3];

const TIERS: readonly {
  max: number;
  tier: SleepinessTier;
  label: string;
  action: string;
}[] = [
  {
    max: 5,
    tier: 'lower_normal',
    label: 'Lower normal daytime sleepiness',
    action: 'No action needed; maintain regular sleep habits.',
  },
  {
    max: 10,
    tier: 'higher_normal',
    label: 'Higher normal daytime sleepiness',
    action: 'Monitor sleep quality and daytime alertness.',
  },
  {
    max: 12,
    tier: 'mild_excessive',
    label: 'Mild excessive daytime sleepiness',
    action: 'Review sleep duration; avoid scheduling critical work during peak sleepiness.',
  },
  {
    max: 15,
    tier: 'moderate_excessive',
    label: 'Moderate excessive daytime sleepiness',
    action: 'Consider medical advice; delegate safety-sensitive tasks and deep analytical work.',
  },
  {
    max: 24,
    tier: 'severe_excessive',
    label: 'Severe excessive daytime sleepiness',
    action: 'Seek medical evaluation; do not drive or operate machinery.',
  },
];

/**
 * Validate that an unknown payload is a well-formed EpworthResponses object.
 * Every one of the eight situations must be present and rated 0, 1, 2 or 3.
 */
export function validateEpworthResponses(input: unknown): input is EpworthResponses {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return false;
  }
  const record = input as Record<string, unknown>;
  return RESPONSE_KEYS.every((key) => VALID_CHANCES.includes(record[key] as DozeChance));
}

function assertValidResponses(input: unknown): asserts input is EpworthResponses {
  if (!validateEpworthResponses(input)) {
    throw new TypeError(
      'Epworth responses must contain all 8 situations, each rated 0, 1, 2 or 3'
    );
  }
}

function tierForScore(score: number): (typeof TIERS)[number] {
  for (const entry of TIERS) {
    if (score <= entry.max) {
      return entry;
    }
  }
  return TIERS[TIERS.length - 1];
}

/**
 * Score an Epworth Sleepiness Scale questionnaire.
 *
 * @param responses Eight situational doze-chance ratings (0–3 each)
 * @returns Total score (0–24), clinical tier, and actionable flags
 * @throws TypeError if any answer is missing or outside 0–3
 */
export function scoreEpworthSleepiness(responses: EpworthResponses): EpworthEvaluation {
  assertValidResponses(responses);

  let totalScore = 0;
  for (const key of RESPONSE_KEYS) {
    totalScore += responses[key];
  }

  const matched = tierForScore(totalScore);
  return {
    totalScore,
    tier: matched.tier,
    label: matched.label,
    isExcessiveDaytimeSleepiness: totalScore >= 11,
    highRiskActivitiesProhibited: totalScore >= 16,
    recommendedAction: matched.action,
  };
}
