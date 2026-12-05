/**
 * Ebbinghaus Forgetting Curve & Spaced Retrieval Interval Scheduler
 *
 * Models recall probability as an exponential decay of memory stability over
 * time, and schedules the next retrieval practice before retention drops
 * below a target threshold:
 *
 *   Stability:  S = S0 * (1 + difficultyFactor) ^ max(0, n - 1)
 *   Retention:  R(t) = exp(-t / S)
 *   Next review: dt = -S * ln(R_target)
 *
 * Successful repetitions flatten the curve, widening the review window in a
 * Leitner / SM-2 inspired fashion (roughly 1 -> 3 -> 7 -> 16 days by default).
 *
 * This module is intentionally dependency-free: all calculations use plain
 * TypeScript and the JavaScript Math API.
 *
 * @module src/lib/habits/ebbinghaus-decay
 */

export interface HabitRetentionParams {
  /** Time elapsed since the last active completion or review, in days (>= 0). */
  daysElapsed: number;
  /** Number of consecutive successful reinforcements (non-negative integer). */
  repetitionCount: number;
  /** Base stability S0 in days (default: 1.0). */
  initialStabilityDays?: number;
  /** Difficulty multiplier from 1.0 (easy) to 2.5 (hard), default: 1.3. */
  difficultyFactor?: number;
}

export interface HabitRetentionEstimate {
  /** Retention probability in [0, 1], rounded to 4 decimals. */
  retentionProbability: number;
  /** Current memory stability in days, rounded to 4 decimals. */
  currentStabilityDays: number;
  /** True when retentionProbability is below the target threshold. */
  isRetentionAtRisk: boolean;
  /** Whole days until the next optimal review (at least 1). */
  recommendedNextIntervalDays: number;
  /** Whole/fractional days past the recommended review date, never negative. */
  daysOverdue: number;
}

const DEFAULT_INITIAL_STABILITY_DAYS = 1.0;
const DEFAULT_DIFFICULTY_FACTOR = 1.3;
const DEFAULT_TARGET_RETENTION_THRESHOLD = 0.85;
const MIN_DIFFICULTY_FACTOR = 1.0;
const MAX_DIFFICULTY_FACTOR = 2.5;

/** Rounds to 4 decimal places, matching the public precision contract. */
function roundTo4Decimals(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function assertFiniteNumber(value: unknown, name: string): asserts value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${name} must be a finite number`);
  }
}

function validateDifficultyFactor(difficultyFactor: number): void {
  if (difficultyFactor < MIN_DIFFICULTY_FACTOR || difficultyFactor > MAX_DIFFICULTY_FACTOR) {
    throw new RangeError(
      `difficultyFactor must be between ${MIN_DIFFICULTY_FACTOR} and ${MAX_DIFFICULTY_FACTOR}, got: ${difficultyFactor}`
    );
  }
}

/** S = S0 * (1 + f) ^ max(0, n - 1) */
function expandStability(
  initialStabilityDays: number,
  repetitionCount: number,
  difficultyFactor: number
): number {
  const growthExponent = Math.max(0, repetitionCount - 1);
  return initialStabilityDays * Math.pow(1 + difficultyFactor, growthExponent);
}

/**
 * Calculates retention on the Ebbinghaus forgetting curve and derives the
 * optimal next review date for a given target retention threshold.
 *
 * @param params Elapsed days, repetition count, and optional stability / difficulty settings
 * @param targetRetentionThreshold Desired recall probability in (0, 1], default 0.85
 * @returns Retention probability, stability, risk flag, next interval, and overdue days
 * @throws {TypeError} If any supplied value is not a finite number, or params is not an object
 * @throws {RangeError} If a value is outside its documented range
 */
export function calculateHabitRetention(
  params: HabitRetentionParams,
  targetRetentionThreshold: number = DEFAULT_TARGET_RETENTION_THRESHOLD
): HabitRetentionEstimate {
  if (params === null || typeof params !== 'object') {
    throw new TypeError('params must be provided as an object');
  }

  const { daysElapsed, repetitionCount } = params;
  assertFiniteNumber(daysElapsed, 'daysElapsed');
  assertFiniteNumber(repetitionCount, 'repetitionCount');

  if (daysElapsed < 0) {
    throw new RangeError('daysElapsed must be non-negative');
  }
  if (!Number.isInteger(repetitionCount) || repetitionCount < 0) {
    throw new RangeError('repetitionCount must be a non-negative integer');
  }

  const initialStabilityDays = params.initialStabilityDays ?? DEFAULT_INITIAL_STABILITY_DAYS;
  assertFiniteNumber(initialStabilityDays, 'initialStabilityDays');
  if (initialStabilityDays <= 0) {
    throw new RangeError('initialStabilityDays must be greater than 0');
  }

  const difficultyFactor = params.difficultyFactor ?? DEFAULT_DIFFICULTY_FACTOR;
  assertFiniteNumber(difficultyFactor, 'difficultyFactor');
  validateDifficultyFactor(difficultyFactor);

  assertFiniteNumber(targetRetentionThreshold, 'targetRetentionThreshold');
  if (targetRetentionThreshold <= 0 || targetRetentionThreshold > 1) {
    throw new RangeError('targetRetentionThreshold must be in the interval (0, 1]');
  }

  const stability = expandStability(initialStabilityDays, repetitionCount, difficultyFactor);

  // daysElapsed === 0 is the anchor: no forgetting has happened yet.
  const rawProbability =
    daysElapsed === 0 ? 1 : Math.exp(-daysElapsed / stability);
  const retentionProbability = roundTo4Decimals(
    Math.min(1, Math.max(0, rawProbability))
  );

  // dt = -S * ln(R_target); round UP to a whole day so the target is not
  // missed by an early review, and never recommend a same-day review.
  const recommendedNextIntervalDays = Math.max(
    1,
    Math.ceil(-stability * Math.log(targetRetentionThreshold))
  );

  return {
    retentionProbability,
    currentStabilityDays: roundTo4Decimals(stability),
    isRetentionAtRisk: retentionProbability < targetRetentionThreshold,
    recommendedNextIntervalDays,
    daysOverdue: roundTo4Decimals(
      Math.max(0, daysElapsed - recommendedNextIntervalDays)
    ),
  };
}

/**
 * Projects the widening review schedule for a habit after a number of
 * successful repetitions.
 *
 * The first review is anchored at one day; each later interval is expanded by
 * the stability growth factor (1 + difficultyFactor) from the Ebbinghaus model
 * and rounded up to whole days. With the default difficulty factor this yields
 * 1, 3, 7, 16, 37, ... days.
 *
 * @param totalReviews Number of future reviews to project (non-negative integer)
 * @param difficultyFactor Difficulty multiplier from 1.0 to 2.5, default 1.3
 * @returns Strictly increasing positive integer day intervals
 * @throws {TypeError} If an argument is not a finite number
 * @throws {RangeError} If totalReviews is negative / fractional or difficultyFactor is out of range
 */
export function projectSpacedIntervals(
  totalReviews: number,
  difficultyFactor: number = DEFAULT_DIFFICULTY_FACTOR
): number[] {
  assertFiniteNumber(totalReviews, 'totalReviews');
  if (!Number.isInteger(totalReviews) || totalReviews < 0) {
    throw new RangeError('totalReviews must be a non-negative integer');
  }

  assertFiniteNumber(difficultyFactor, 'difficultyFactor');
  validateDifficultyFactor(difficultyFactor);

  const expansionFactor = 1 + difficultyFactor;
  const intervals: number[] = [];
  let interval = 1;

  for (let review = 1; review <= totalReviews; review += 1) {
    if (review > 1) {
      interval = Math.max(interval + 1, Math.ceil(interval * expansionFactor));
    }
    intervals.push(interval);
  }

  return intervals;
}
