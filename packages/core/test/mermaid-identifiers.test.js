// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, toFlowGraph, toMermaid } from '../src/index.js';

// Read only the node/edge syntax emitted by toMermaid, independent of its
// identifier sanitizer. This checks graph topology, not Mermaid rendering.
function emitted(source) {
  const [header, ...rows] = source.split('\n');
  assert.equal(header, 'flowchart TD');
  const nodes = [];
  const edges = [];
  for (const row of rows) {
    const node = /^  ([A-Za-z_][A-Za-z0-9_]*)$/.exec(row);
    if (node) {
      nodes.push(node[1]);
      continue;
    }
    const edge = /^  ([A-Za-z_][A-Za-z0-9_]*) -->(?:\|([^|]*)\|)? ([A-Za-z_][A-Za-z0-9_]*)$/.exec(row);
    assert.ok(edge, 'unrecognized emitted row: ' + row);
    edges.push({ from: edge[1], to: edge[3], label: edge[2] });
  }
  return { nodes, edges };
}

test('Mermaid keeps distinct valid Wiremark frame anchors and both navigation edges', () => {
  const doc = parse([
    'Wireframe #checkout-pay',
    '  Button "Pay" to=#checkout_pay',
    'Wireframe #checkout_pay',
    '  Button "Back" to=#checkout-pay',
  ].join('\n'));
  const graph = toFlowGraph(doc);
  assert.deepEqual(graph.nodes, [{ id: 'checkout-pay' }, { id: 'checkout_pay' }]);
  assert.deepEqual(graph.edges, [
    { from: 'checkout-pay', to: 'checkout_pay', label: 'Pay' },
    { from: 'checkout_pay', to: 'checkout-pay', label: 'Back' },
  ]);
  const source = toMermaid(doc);
  console.log('LDD MERMAID ' + JSON.stringify({ input: graph, output: source }));
  const out = emitted(source);
  assert.equal(new Set(out.nodes).size, 2, 'sanitized IDs merged different frames');
  assert.deepEqual(out.edges, [
    { from: out.nodes[0], to: out.nodes[1], label: 'Pay' },
    { from: out.nodes[1], to: out.nodes[0], label: 'Back' },
  ]);
  assert.equal(out.nodes[1], 'checkout_pay', 'preserve already-safe IDs');
  assert.equal(source, toMermaid(graph), 'Document and FlowGraph inputs agree');
});

test('Mermaid keeps undeclared external endpoints distinct from local frames', () => {
  const graph = {
    nodes: [{ id: 'source' }, { id: 'pay-now' }],
    edges: [
      { from: 'source', to: 'pay-now' },
      { from: 'source', to: 'pay_now' },
      { from: 'remote-a', to: 'pay-now' },
      { from: 'remote_a', to: 'pay_now' },
    ],
  };
  const out = emitted(toMermaid(graph));
  assert.equal(out.nodes[0], 'source');
  assert.equal(out.edges[0].to, out.nodes[1]);
  assert.equal(out.edges[1].to, 'pay_now', 'keep safe external target ID');
  assert.notEqual(out.edges[0].to, out.edges[1].to);
  assert.notEqual(out.edges[2].from, out.edges[3].from);
  assert.equal(out.edges[3].from, 'remote_a');
});

test('Mermaid reserves every sanitized base before allocating collision suffixes', () => {
  const ids = ['a-b', 'a_b', 'a.b', 'a_b_2', 'a-b_3', '9', 'n_9'];
  const graph = { nodes: ids.map(id => ({ id })), edges: ids.map((id, i) => ({ from: id, to: ids[(i+1)%ids.length] })) };
  const out = emitted(toMermaid(graph));
  assert.equal(new Set(out.nodes).size, ids.length);
  for (const simple of ['a_b', 'a_b_2', 'n_9']) {
    assert.equal(out.nodes[ids.indexOf(simple)], simple);
  }
  assert.equal(out.nodes[ids.indexOf('a-b_3')], 'a_b_3', 'do not steal another sanitized base');
  for (let i = 0; i < ids.length; i++) {
    assert.equal(out.edges[i].from, out.nodes[i]);
    assert.equal(out.edges[i].to, out.nodes[(i+1)%ids.length]);
  }
});

test('Mermaid output for non-colliding names remains byte-identical', () => {
  const graph = {
    nodes: [{ id: 'first-frame' }, { id: '7steps' }, { id: '_ok' }],
    edges: [{ from: 'first-frame', to: '7steps', label: 'Next' },
            { from: '7steps', to: 'external-dot' }],
  };
  assert.equal(toMermaid(graph), [
    'flowchart TD',
    '  first_frame',
    '  n_7steps',
    '  _ok',
    '  first_frame -->|Next| n_7steps',
    '  n_7steps --> external_dot',
  ].join('\n'));
});

test('Mermaid preserves the topology of a larger deterministic collision cohort', () => {
  const ids = Array.from({ length: 50 }, (_, i) => ['row-'+i, 'row_'+i, 'row.'+i, 'row_'+i+'_2']).flat();
  const graph = { nodes: ids.map(id => ({ id })),
    edges: ids.map((id, i) => ({ from: id, to: ids[(i*13+7)%ids.length], label: 'edge'+i })) };
  const source = toMermaid(graph);
  assert.equal(source, toMermaid(graph), 'deterministic output');
  const out = emitted(source);
  assert.equal(new Set(out.nodes).size, ids.length);
  assert.equal(out.edges.length, graph.edges.length);
  const aliases = new Map(ids.map((id, i) => [id, out.nodes[i]]));
  assert.deepEqual(out.edges, graph.edges.map(edge => ({
    from: aliases.get(edge.from), to: aliases.get(edge.to), label: edge.label,
  })));
});

test('Mermaid keeps each caption on one edge without changing the source graph', () => {
  for (const separator of ['\n', '\r', '\r\n', '\u2028', '\u2029']) {
    const graph = {
      nodes: [{ id: 'entry' }, { id: 'exit' }],
      edges: [{ from: 'entry', to: 'exit', label: 'First' + separator + 'Second' }],
    };
    const before = JSON.stringify(graph);
    assert.deepEqual(emitted(toMermaid(graph)).edges,
      [{ from: 'entry', to: 'exit', label: 'First Second' }]);
    assert.equal(JSON.stringify(graph), before);
  }
});
