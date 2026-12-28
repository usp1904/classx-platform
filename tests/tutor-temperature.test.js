import test from 'node:test';
import assert from 'node:assert/strict';
import { tutorTemperature } from '../server/lib/ai.js';

test('tutor temperature stays within 0-0.2 even when env exceeds range', () => {
  const prev = process.env.TUTOR_TEMPERATURE;
  try {
    delete process.env.TUTOR_TEMPERATURE;
    assert.ok(tutorTemperature() >= 0 && tutorTemperature() <= 0.2);
    process.env.TUTOR_TEMPERATURE = '0.9';
    assert.equal(tutorTemperature(), 0.2);
    process.env.TUTOR_TEMPERATURE = '-1';
    assert.equal(tutorTemperature(), 0);
    process.env.TUTOR_TEMPERATURE = '0.15';
    assert.equal(tutorTemperature(), 0.15);
  } finally {
    if (prev === undefined) delete process.env.TUTOR_TEMPERATURE;
    else process.env.TUTOR_TEMPERATURE = prev;
  }
});
