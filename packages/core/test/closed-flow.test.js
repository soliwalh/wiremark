import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkClosedFlow, parse, render, toFlowGraph } from '../src/index.js';

test('strict local navigation stays opt-in and preserves normal cross-document edges', () => {
  const doc = parse('Wireframe #start\n  Button "Go" to=#remote');
  const snapshot = JSON.stringify(doc);
  const before = render(doc).svg;
  assert.deepEqual(checkClosedFlow(doc), [
    {severity:'error', message:'No local frame #remote', loc:{line:2}},
  ]);
  assert.deepEqual(toFlowGraph(doc).edges, [{from:'start',to:'remote',label:'Go'}]);
  assert.equal(JSON.stringify(doc), snapshot);
  assert.equal(render(doc).svg, before);
});

test('inspect declarations before graph deduplication', () => {
  const doc = parse('Wireframe #a\nWireframe\nWireframe #a');
  assert.deepEqual(checkClosedFlow(doc).map(d => [d.loc.line,d.message]), [
    [2,'A local frame needs an ID'], [3,'Duplicate local frame #a'],
  ]);
});

test('forward references, repeated destinations and self loops are valid', () => {
  const doc = parse('Wireframe #a\n  Button "Next" to=#b\n  Button "Next" to=#b\nWireframe #b\n  Button "Wait" to=#b');
  assert.deepEqual(checkClosedFlow(doc), []);
});

test('nested actions retain source lines for every missing branch', () => {
  const doc = parse('Wireframe #a\n  Stack\n    Button "Choose" to=#a,#x,#y\n    Link "Other" href=#x');
  assert.deepEqual(checkClosedFlow(doc).map(d => [d.loc.line,d.message]), [
    [3,'No local frame #x'], [3,'No local frame #y'], [4,'No local frame #x'],
  ]);
});
