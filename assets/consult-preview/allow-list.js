// Host written for the kittech-six.org preview. Not app code.
// One line per consult. To add a consult: drop the verbatim file docs/data/trees/<id>.js into data/trees/,
// then add the line the app itself uses for that tree in docs/services/tree-service.js (TREE_IMPORTS),
// with the import path changed from '../data/trees/' to './data/trees/'. Nothing else changes.
export const DEFAULT_TREE = 'svt';
export const TREES = {
  'svt': () => import('./data/trees/svt.js').then(m => ({ nodes: m.SVT_NODES, entryNodeId: 'svt-start', categoryId: 'cardiology', moduleLabels: m.SVT_MODULE_LABELS, citations: m.SVT_CITATIONS, criticalActions: m.SVT_CRITICAL_ACTIONS })),
};
