import test from 'node:test';
import assert from 'node:assert/strict';
import { HABIT_CATEGORIES, HABIT_TEMPLATES } from './habitTemplates';
import { GOAL_CATEGORIES, GOAL_TEMPLATES } from './goalTemplates';

test('Habit Discovery Library contains at least 150 distinct templates across all 27 categories', () => {
  assert.ok(HABIT_TEMPLATES.length >= 150, `Expected >= 150 habit templates, got ${HABIT_TEMPLATES.length}`);
  const ids = new Set(HABIT_TEMPLATES.map((t) => t.id));
  const names = new Set(HABIT_TEMPLATES.map((t) => t.name.toLowerCase()));
  assert.equal(ids.size, HABIT_TEMPLATES.length, 'Duplicate habit template IDs found');
  assert.equal(names.size, HABIT_TEMPLATES.length, 'Duplicate habit template names found');

  for (const cat of HABIT_CATEGORIES) {
    assert.ok(
      HABIT_TEMPLATES.some((t) => t.category === cat),
      `Missing habit templates for category: ${cat}`
    );
  }
  assert.equal(HABIT_CATEGORIES.length, 27);
});

test('Goal Discovery Library contains at least 60 distinct templates across all 14 categories', () => {
  assert.ok(GOAL_TEMPLATES.length >= 60, `Expected >= 60 goal templates, got ${GOAL_TEMPLATES.length}`);
  const ids = new Set(GOAL_TEMPLATES.map((g) => g.id));
  const titles = new Set(GOAL_TEMPLATES.map((g) => g.title.toLowerCase()));
  assert.equal(ids.size, GOAL_TEMPLATES.length, 'Duplicate goal template IDs found');
  assert.equal(titles.size, GOAL_TEMPLATES.length, 'Duplicate goal template titles found');

  for (const cat of GOAL_CATEGORIES) {
    assert.ok(
      GOAL_TEMPLATES.some((g) => g.category === cat),
      `Missing goal templates for category: ${cat}`
    );
  }
  assert.equal(GOAL_CATEGORIES.length, 14);
});
