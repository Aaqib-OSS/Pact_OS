export interface UserLadderResponse {
  userId: string;
  /** Binary completion array ordered by difficulty ascending. */
  stepCompletions: boolean[];
}

export interface GuttmanMetrics {
  totalObservations: number;
  totalSteps: number;
  totalGuttmanErrors: number;
  coefficientOfReproducibility: number;
  isScalogramValid: boolean;
  inconsistentUserCount: number;
}

/**
 * Evaluate a Guttman scalogram.
 *
 * A Guttman error occurs when a user fails an easier step but passes a harder
 * one. The coefficient of reproducibility is CR = 1 - errors / (N * K), and a
 * scalogram is considered valid when CR >= 0.90.
 */
export function evaluateGuttmanScalogram(
  ladderData: readonly UserLadderResponse[]
): GuttmanMetrics {
  if (!Array.isArray(ladderData) || ladderData.length === 0) {
    throw new RangeError('ladderData must contain at least one user response');
  }

  if (!Array.isArray(ladderData[0].stepCompletions)) {
    throw new RangeError('The first user response has no stepCompletions array');
  }

  const totalSteps = ladderData[0].stepCompletions.length;
  if (totalSteps === 0) {
    throw new RangeError('Each user response must contain at least one ladder step');
  }

  for (let i = 0; i < ladderData.length; i++) {
    const completions = ladderData[i]?.stepCompletions;
    if (!Array.isArray(completions)) {
      throw new RangeError(`User at index ${i} has no stepCompletions array`);
    }
    if (completions.length !== totalSteps) {
      throw new RangeError(
        `User at index ${i} has ${completions.length} steps; expected ${totalSteps}`
      );
    }
  }

  let totalGuttmanErrors = 0;
  let inconsistentUserCount = 0;

  for (const user of ladderData) {
    let userErrors = 0;

    for (let easier = 0; easier < totalSteps; easier++) {
      if (user.stepCompletions[easier]) {
        continue;
      }
      for (let harder = easier + 1; harder < totalSteps; harder++) {
        if (user.stepCompletions[harder]) {
          userErrors += 1;
        }
      }
    }

    totalGuttmanErrors += userErrors;
    if (userErrors > 0) {
      inconsistentUserCount += 1;
    }
  }

  const totalObservations = ladderData.length * totalSteps;
  const coefficientOfReproducibility =
    1 - totalGuttmanErrors / totalObservations;

  return {
    totalObservations,
    totalSteps,
    totalGuttmanErrors,
    coefficientOfReproducibility,
    isScalogramValid: coefficientOfReproducibility >= 0.9,
    inconsistentUserCount,
  };
}
