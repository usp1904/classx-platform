import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyGroundedLayers } from '../server/lib/grounding-verifier.js';

const groundingChunks = [
  {
    id: 'chunk-ohm',
    title: 'Ohm law',
    text: 'Ohm law states that voltage V equals current I times resistance R at constant temperature.',
  },
];

test('Claim verifier: drops sentences with invalid citation ids', () => {
  const layers = {
    coreIntuition: 'Think of voltage like water pressure.',
    boardAnswer: '**Ohm law** links voltage and current [S9]. SI unit of resistance is ohm [1 Mark].',
    competitiveBridge: 'JEE Main extends resistance to non-ohmic conductors.',
    examinersTrap: 'Assuming resistance stays constant when temperature rises.',
  };

  const { layers: verified, validation } = verifyGroundedLayers(layers, {
    groundingChunks,
    citationChunks: [{ id: 'chunk-ohm', text: groundingChunks[0].text }],
  });

  assert.equal(validation.ok, false);
  assert.equal(validation.droppedClaims, 1);
  assert.deepEqual(validation.invalidCitations, ['S9']);
  assert.doesNotMatch(verified.boardAnswer, /\[S9\]/);
  assert.match(verified.boardAnswer, /\[1 Mark\]/);
});

test('Claim verifier: drops sentences with no overlap against grounding chunks', () => {
  const layers = {
    coreIntuition: 'Think of voltage like water pressure pushing current through a pipe.',
    boardAnswer: '**Ohm law** states **V = IR** at constant temperature [1 Mark]. Photosynthesis releases oxygen from chloroplasts [1 Mark].',
    competitiveBridge: 'JEE Main extends dynamic resistance dV/dI.',
    examinersTrap: 'Assuming resistance stays constant when temperature rises sharply.',
  };

  const { layers: verified, validation } = verifyGroundedLayers(layers, {
    groundingChunks,
    citationChunks: [],
  });

  assert.equal(validation.ok, false);
  assert.equal(validation.droppedClaims, 1);
  assert.equal(validation.droppedByReason['no-grounding-overlap'], 1);
  assert.doesNotMatch(verified.boardAnswer, /Photosynthesis/);
  assert.match(verified.boardAnswer, /Ohm law/);
  assert.match(verified.boardAnswer, /\[1 Mark\]/);
});

test('Claim verifier: accepts chunk-addressed citations for retrieval chunks', () => {
  const layers = {
    coreIntuition: 'Voltage drives current.',
    boardAnswer: '**Resistance** is V divided by I [chunk:chunk-ohm].',
    competitiveBridge: 'JEE bridge.',
    examinersTrap: 'Temperature dependence.',
  };

  const { layers: verified, validation } = verifyGroundedLayers(layers, {
    groundingChunks,
    citationChunks: [{ id: 'chunk-ohm', text: groundingChunks[0].text }],
  });

  assert.equal(validation.ok, true);
  assert.equal(validation.invalidCitations.length, 0);
  assert.match(verified.boardAnswer, /\[chunk:chunk-ohm\]/);
});

test('Claim verifier: leaves layers unchanged when no grounding chunks are available', () => {
  const layers = {
    coreIntuition: 'Analogy only.',
    boardAnswer: '**Term** definition [1 Mark].',
    competitiveBridge: 'Bridge only.',
    examinersTrap: 'Trap only.',
  };

  const { layers: verified, validation } = verifyGroundedLayers(layers, {
    groundingChunks: [],
    citationChunks: [],
  });

  assert.deepEqual(verified, layers);
  assert.equal(validation.droppedClaims, 0);
  assert.equal(validation.ok, true);
});
