const { test } = require('node:test');
const assert = require('node:assert/strict');

const { calculateMastery, classifyMastery, difficultyFromMastery, updateConfidenceScore } = require('../services/masteryService');
const { applyPedagogicalRule, adjustDifficulty, shouldSuggestHint } = require('../services/pedagogyEngine');
const { detectError, checkAnswer } = require('../services/errorDetectionService');
const questionBank = require('../data/questions.seed.json');

const questions = Array.isArray(questionBank) ? questionBank : questionBank.questions;
const find = (topic, shape, difficulty = 'beginner') =>
  questions.find((q) => q.topic === topic && q.shape === shape && q.difficulty === difficulty);

test('mastery formula: M = 0.40A + 0.20(1-H) + 0.15(1-PA) + 0.15C + 0.10T', () => {
  const perfect = calculateMastery({ correct: 10, totalAttempts: 10, hintsUsed: 0, questionsAnswered: 10, confidenceScore: 1, avgTimeSpent: 30, avgExpectedTime: 60 });
  assert.equal(perfect, 1);

  // A=5/10=0.5, H=5/5=1, PA=(10-5)/10=0.5, C=0.5, T=60/120=0.5 -> 0.2+0+0.075+0.075+0.05 = 0.4
  const mid = calculateMastery({ correct: 5, totalAttempts: 10, hintsUsed: 5, questionsAnswered: 5, confidenceScore: 0.5, avgTimeSpent: 120, avgExpectedTime: 60 });
  assert.ok(Math.abs(mid - 0.4) < 1e-9);

  const empty = calculateMastery({ correct: 0, totalAttempts: 0, hintsUsed: 0, questionsAnswered: 0, confidenceScore: 0, avgTimeSpent: 0, avgExpectedTime: 0 });
  assert.ok(empty >= 0 && empty <= 1);
});

test('mastery classification and starting difficulty share the 0.40 / 0.70 thresholds', () => {
  assert.equal(classifyMastery(0.39), 'Explorer');
  assert.equal(classifyMastery(0.55), 'Scholar');
  assert.equal(classifyMastery(0.71), 'Legend');
  assert.equal(difficultyFromMastery(0.39), 'beginner');
  assert.equal(difficultyFromMastery(0.70), 'intermediate');
  assert.equal(difficultyFromMastery(0.9), 'advanced');
});

test('confidence rises on clean first-try answers and falls on repeated misses, clamped to [0, 1]', () => {
  assert.ok(Math.abs(updateConfidenceScore(0.5, true, 1, 0) - 0.6) < 1e-9);
  assert.ok(Math.abs(updateConfidenceScore(0.5, false, 3, 0) - 0.42) < 1e-9);
  assert.equal(updateConfidenceScore(0.98, true, 1, 0), 1);
  assert.equal(updateConfidenceScore(0.01, false, 4, 2), 0);
});

test('pedagogical rules R3-R7 fire in order of attempts', () => {
  assert.equal(applyPedagogicalRule(1, true, 30, 60).rule, 'R3');
  assert.equal(applyPedagogicalRule(1, true, 30, 60).adjustDifficulty, 'up');
  assert.equal(applyPedagogicalRule(1, false, 30, 60).rule, 'R4');
  const r5 = applyPedagogicalRule(2, false, 30, 60);
  assert.deepEqual([r5.rule, r5.hintLevel], ['R5', 1]);
  const r6 = applyPedagogicalRule(3, false, 30, 60);
  assert.deepEqual([r6.rule, r6.hintLevel], ['R6', 2]);
  const r7 = applyPedagogicalRule(4, false, 30, 60);
  assert.deepEqual([r7.rule, r7.showRemedial, r7.adjustDifficulty], ['R7', true, 'down']);
});

test('frustration (> 2x expected time) triggers the hint ladder early', () => {
  const r = applyPedagogicalRule(2, false, 130, 60);
  assert.equal(r.rule, 'R_FRUSTRATION');
  assert.equal(r.frustrationDetected, true);
  assert.equal(r.hintLevel, 1);
  assert.equal(shouldSuggestHint(91, 60), true);
  assert.equal(shouldSuggestHint(89, 60), false);
});

test('difficulty steps stay within beginner..advanced', () => {
  assert.equal(adjustDifficulty('beginner', 'down'), 'beginner');
  assert.equal(adjustDifficulty('beginner', 'up'), 'intermediate');
  assert.equal(adjustDifficulty('advanced', 'up'), 'advanced');
  assert.equal(adjustDifficulty('intermediate', null), 'intermediate');
});

test('question bank covers 4 topics x 12 shape combos x 3 difficulties', () => {
  assert.equal(questions.length, 72);
  const combos = new Set(questions.map((q) => `${q.topic}/${q.shape}/${q.difficulty}`));
  assert.equal(combos.size, 36);
  for (const q of questions) {
    assert.ok(q.qid && q.question && q.topic && q.shape, `incomplete question ${q.qid}`);
  }
});

test('answer checking tolerates rounding but rejects wrong values', () => {
  const q = find('area', 'circle');
  assert.equal(checkAnswer('154', q.answer, q), true);
  assert.equal(checkAnswer('153.9', q.answer, q), true);
  assert.equal(checkAnswer('44', q.answer, q), false);
  assert.equal(checkAnswer('abc', q.answer, q), false);
});

test('error detection names the misconception instead of a generic "wrong"', () => {
  const circle = find('area', 'circle');
  const diameterAsRadius = detectError(circle.answer * 4, circle.answer, circle);
  assert.equal(diameterAsRadius.type, 'circle_diameter_as_radius_area');
  assert.match(diameterAsRadius.feedback, /radius/i);

  const square = find('perimeter', 'square');
  const oneSide = Object.entries(square.commonWrongAnswers).find(([, type]) => type === 'square_one_side_only');
  if (oneSide) {
    assert.equal(detectError(Number(oneSide[0]), square.answer, square).type, 'square_one_side_only');
  }
});
