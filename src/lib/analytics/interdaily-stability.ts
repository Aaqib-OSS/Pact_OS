/**
 * Circadian Non-Parametric Circadian Rhythm Analysis (NPCRA)
 * — Interdaily Stability (IS) & Intradaily Variability (IV)
 *
 * Quantifies how consistently daily activity follows a 24-hour rhythm (IS)
 * and how fragmented that activity is within each day (IV), using the
 * standard non-parametric formulas.
 *
 * Zero external runtime dependencies.
 *
 * @module src/lib/analytics/interdaily-stability
 */

export interface CircadianStabilityResult {
  interdailyStability: number;
  intradailyVariability: number;
  stabilityTier: 'rigid' | 'synchronized' | 'flexible' | 'desynchronized';
  fragmentationTier: 'consolidated' | 'moderate' | 'fragmented' | 'hyper_fragmented';
  totalDaysAnalyzed: number;
  meanDailyActivity: number;
}

const HOURS_PER_DAY = 24;
const MIN_DAYS = 3;
const ROUND_DIGITS = 4;

function round(value: number): number {
  return Number(value.toFixed(ROUND_DIGITS));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function stabilityTierFor(is: number): CircadianStabilityResult['stabilityTier'] {
  if (is >= 0.8) return 'rigid';
  if (is >= 0.5) return 'synchronized';
  if (is >= 0.3) return 'flexible';
  return 'desynchronized';
}

function fragmentationTierFor(iv: number): CircadianStabilityResult['fragmentationTier'] {
  if (iv <= 0.5) return 'consolidated';
  if (iv <= 1.0) return 'moderate';
  if (iv <= 1.5) return 'fragmented';
  return 'hyper_fragmented';
}

/**
 * Compute IS and IV for a matrix of hourly activity values.
 *
 * @param hourlyActivityMatrix rows = days (>=3), each row = 24 hourly values
 * @throws RangeError if fewer than 3 days or any row is not exactly 24 hours
 */
export function calculateCircadianNPCRA(
  hourlyActivityMatrix: number[][]
): CircadianStabilityResult {
  if (!Array.isArray(hourlyActivityMatrix) || hourlyActivityMatrix.length < MIN_DAYS) {
    throw new RangeError(
      `At least ${MIN_DAYS} days of hourly activity are required, got ${Array.isArray(hourlyActivityMatrix) ? hourlyActivityMatrix.length : 'non-array'}`
    );
  }
  for (let d = 0; d < hourlyActivityMatrix.length; d++) {
    const row = hourlyActivityMatrix[d];
    if (!Array.isArray(row) || row.length !== HOURS_PER_DAY) {
      throw new RangeError(`Day ${d} must contain exactly ${HOURS_PER_DAY} hourly values`);
    }
    for (let h = 0; h < HOURS_PER_DAY; h++) {
      if (typeof row[h] !== 'number' || !Number.isFinite(row[h])) {
        throw new TypeError(`Day ${d}, hour ${h} must be a finite number`);
      }
    }
  }

  const days = hourlyActivityMatrix.length;
  const total = days * HOURS_PER_DAY;

  let grandSum = 0;
  const hourlySums = new Array<number>(HOURS_PER_DAY).fill(0);
  for (let d = 0; d < days; d++) {
    for (let h = 0; h < HOURS_PER_DAY; h++) {
      const value = hourlyActivityMatrix[d][h];
      grandSum += value;
      hourlySums[h] += value;
    }
  }

  const grandMean = grandSum / total;
  const hourlyMeans = hourlySums.map((sum) => sum / days);

  let betweenHourVariance = 0;
  for (let h = 0; h < HOURS_PER_DAY; h++) {
    betweenHourVariance += (hourlyMeans[h] - grandMean) ** 2;
  }
  betweenHourVariance /= HOURS_PER_DAY;

  let totalVariance = 0;
  let successiveDiffVariance = 0;
  for (let d = 0; d < days; d++) {
    for (let h = 0; h < HOURS_PER_DAY; h++) {
      const value = hourlyActivityMatrix[d][h];
      totalVariance += (value - grandMean) ** 2;
    }
  }
  totalVariance /= total;

  // IV uses successive differences across the full chronological series.
  const flat: number[] = [];
  for (let d = 0; d < days; d++) {
    flat.push(...hourlyActivityMatrix[d]);
  }
  let diffSum = 0;
  for (let i = 1; i < total; i++) {
    diffSum += (flat[i] - flat[i - 1]) ** 2;
  }
  successiveDiffVariance = diffSum / (total - 1);

  let interdailyStability: number;
  let intradailyVariability: number;
  if (totalVariance === 0) {
    interdailyStability = 1.0;
    intradailyVariability = 0.0;
  } else {
    interdailyStability = clamp(betweenHourVariance / totalVariance, 0, 1);
    intradailyVariability = clamp(successiveDiffVariance / totalVariance, 0, 2);
  }

  const is = round(interdailyStability);
  const iv = round(intradailyVariability);

  return {
    interdailyStability: is,
    intradailyVariability: iv,
    stabilityTier: stabilityTierFor(is),
    fragmentationTier: fragmentationTierFor(iv),
    totalDaysAnalyzed: days,
    meanDailyActivity: round(grandSum / days),
  };
}
