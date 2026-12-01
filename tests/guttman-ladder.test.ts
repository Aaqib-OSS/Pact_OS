import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateGuttmanScalogram,
  type UserLadderResponse,
} from '../src/lib/analytics/guttman-ladder';

function user(id: string, stepCompletions: boolean[]): UserLadderResponse {
  return { userId: id, stepCompletions };
}

function assertClose(actual: number, expected: number): void {
  assert.ok(
    Math.abs(actual - expected) < 1e-12,
    `Expected ${actual} to be within 1e-12 of ${expected}`
  );
}

test('perfect cumulative ladders produce CR 1.0 and no errors', () => {
  const metrics = evaluateGuttmanScalogram([
    user('a', [true, true, true, true]),
    user('b', [true, true, false, false]),
    user('c', [false, false, false, false]),
  ]);

  assert.equal(metrics.totalObservations, 12);
  assert.equal(metrics.totalSteps, 4);
  assert.equal(metrics.totalGuttmanErrors, 0);
  assert.equal(metrics.inconsistentUserCount, 0);
  assertClose(metrics.coefficientOfReproducibility, 1);
  assert.equal(metrics.isScalogramValid, true);
});

test('erratic completions count every false-before-true pair', () => {
  const metrics = evaluateGuttmanScalogram([
    user('a', [false, true, false]),
    user('b', [false, false, true]),
  ]);

  // a: (0,1) = 1 error; b: (0,2) and (1,2) = 2 errors.
  assert.equal(metrics.totalGuttmanErrors, 3);
  assert.equal(metrics.inconsistentUserCount, 2);
  assert.equal(metrics.totalObservations, 6);
  assert.equal(metrics.totalSteps, 3);
  assertClose(metrics.coefficientOfReproducibility, 0.5);
  assert.equal(metrics.isScalogramValid, false);
});

test('single-step ladders never contain Guttman errors', () => {
  const metrics = evaluateGuttmanScalogram([
    user('a', [true]),
    user('b', [false]),
  ]);

  assert.equal(metrics.totalSteps, 1);
  assert.equal(metrics.totalObservations, 2);
  assert.equal(metrics.totalGuttmanErrors, 0);
  assert.equal(metrics.inconsistentUserCount, 0);
  assertClose(metrics.coefficientOfReproducibility, 1);
  assert.equal(metrics.isScalogramValid, true);
});

test('validity threshold is inclusive at CR 0.90', () => {
  const metrics = evaluateGuttmanScalogram([
    user('a', [false, true]),
    user('b', [true, true]),
    user('c', [false, false]),
    user('d', [true, true]),
    user('e', [true, true]),
  ]);

  assert.equal(metrics.totalGuttmanErrors, 1);
  assert.equal(metrics.totalObservations, 10);
  assertClose(metrics.coefficientOfReproducibility, 0.9);
  assert.equal(metrics.isScalogramValid, true);
});

test('CR below 0.90 is invalid', () => {
  const metrics = evaluateGuttmanScalogram([
    user('a', [false, true]),
    user('b', [false, true]),
    user('c', [true, true]),
    user('d', [false, false]),
    user('e', [true, true]),
  ]);

  assert.equal(metrics.totalGuttmanErrors, 2);
  assertClose(metrics.coefficientOfReproducibility, 0.8);
  assert.equal(metrics.isScalogramValid, false);
});

test('empty ladder data throws RangeError', () => {
  assert.throws(() => evaluateGuttmanScalogram([]), RangeError);
});

test('mismatched step array lengths throw RangeError', () => {
  assert.throws(
    () =>
      evaluateGuttmanScalogram([
        user('a', [true, false]),
        user('b', [true]),
      ]),
    RangeError
  );
});

test('zero-step ladders throw RangeError', () => {
  assert.throws(
    () => evaluateGuttmanScalogram([user('a', [])]),
    RangeError
  );
});
