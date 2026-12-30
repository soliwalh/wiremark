// @ts-check
import { diagnostic } from './errors.js';

/**
 * Opt-in diagnostics for hosts that navigate only within one document.
 * Normal Wiremark permits external targets. Run after parse(), before
 * graph extraction loses duplicate IDs, repeated actions and line numbers.
 * Does not mutate the document, require return paths or follow links.
 * @param {import('./resolve.js').Document} doc
 * @returns {import('./errors.js').Diagnostic[]}
 */
export function checkClosedFlow(doc) {
  const ids = new Set();
  /** @type {import('./errors.js').Diagnostic[]} */
  const errors = [];
  for (const { id, line } of doc.frames) {
    if (!id) errors.push(diagnostic('error', 'A local frame needs an ID', { line }));
    else if (ids.has(id)) errors.push(diagnostic('error', 'Duplicate local frame #' + id, { line }));
    else ids.add(id);
  }
  // Iterate the tree, not the graph. Each action is inspected once, even in a cycle.
  const pending = doc.frames.flatMap(frame => frame.children).reverse();
  while (pending.length) {
    const node = pending.pop();
    if (!node) break;
    const to = node.props.to;
    if (typeof to === 'string' && to.length) {
      for (const target of to.split(',')) {
        if (!ids.has(target)) {
          errors.push(diagnostic('error', 'No local frame #' + target, { line: node.line }));
        }
      }
    }
    for (let i = node.children.length - 1; i >= 0; i--) pending.push(node.children[i]);
  }
  return errors;
}
