// Host written for the kittech-six.org preview. Not app code.
// Drives a consult the way docs/components/consult-flow.js does (renderFlow/advance), using the app's own
// ConsultFlowController, createDecisionCard and buildCardNav. No storage, no network, no navigation.
import { ConsultFlowController } from './services/consult-flow-controller.js';
import { createDecisionCard } from './components/decision-card.js';
import { buildCardNav } from './components/card-nav.js';
import { CONSULT_DISCLAIMER, getConsultTitle } from './components/consult-flow.js';
import { initCategories } from './services/category-service.js';
import { TREES, DEFAULT_TREE } from './allow-list.js';

const q = new URLSearchParams(location.search);
const treeId = Object.hasOwn(TREES, q.get('tree') ?? DEFAULT_TREE) ? (q.get('tree') ?? DEFAULT_TREE) : null;
const lock = q.get('lock') === '1';
const main = document.getElementById('main-content');
const post = (event, node) => { if (window.parent !== window) window.parent.postMessage({ type: 'kx-phone', event, tree: treeId, node }, location.origin); };
const el = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; if (text !== undefined) e.textContent = text; return e; };
// Nothing inside the phone navigates: citation links, inline links and any anchor are inert.
document.addEventListener('click', (e) => { if (e.target instanceof Element && e.target.closest('a')) e.preventDefault(); }, true);

let config, controller, entryId;

function header() {
  const h = el('div', 'consult-flow-header');
  const reset = el('button', 'consult-flow-header__reset', 'Start over');
  reset.type = 'button';
  reset.setAttribute('aria-label', 'Start over from the first card');
  reset.disabled = controller.getCardStack().length === 0 && controller.getCurrentNode()?.id === entryId;
  reset.addEventListener('click', () => { controller.reset(entryId); render(); });
  const title = el('div', 'consult-flow-header__title', getConsultTitle(treeId));
  title.setAttribute('role', 'heading'); title.setAttribute('aria-level', '1');
  const progress = el('div', 'consult-flow-header__progress');
  const eng = controller.getEngine(), mod = eng.getCurrentModule(), total = eng.getTotalModules(), pos = eng.getPathPosition();
  if (total >= 3 && mod !== null) progress.textContent = `Section ${mod} of ${total}`;
  else if (pos) progress.textContent = `Section ${pos.rank} of ${pos.total}`;
  else if (mod !== null && total > 0) progress.textContent = `Section ${mod} of ${total}`;
  h.append(reset, title, progress);
  return h;
}

function activeCard(node, extra) {
  return createDecisionCard(node, { state: 'active', config, treeId, entryNodeId: entryId, ...extra });
}

function render(moved = false) {
  main.replaceChildren();
  const stack = el('div', 'card-stack-container');
  const node = controller.getCurrentNode();
  if (lock) {
    const lockedTap = () => post('locked-tap', node.id);
    const wrap = el('div', 'active-card-wrap');
    wrap.append(activeCard(node, { onOptionSelect: lockedTap, onContinue: lockedTap, onInputContinue: lockedTap, onStartOver: lockedTap, onHome: lockedTap }));
    stack.append(wrap); main.append(stack);
    return;
  }
  main.append(header());
  const cards = controller.getCardStack();
  if (cards.length === 0) stack.append(el('div', 'wizard-disclaimer', CONSULT_DISCLAIMER));
  for (const e of cards) {
    stack.append(createDecisionCard(e.node, { state: 'answered', selectedOptionIndex: e.selectedOptionIndex, selectedLabel: e.selectedLabel, config, treeId, autoAdvanced: e.autoAdvanced }));
  }
  const go = (step) => () => { step(); render(true); };
  const fwd = controller.forwardState();
  const card = activeCard(node, {
    answers: controller.getEngine().getSession()?.answers,
    rememberedOptionIndex: fwd.kind === 'redo' ? fwd.optionIndex : undefined,
    onOptionSelect: (i) => go(() => controller.selectOption(i))(),
    onContinue: go(() => controller.continueToNext()),
    onInputContinue: (v) => go(() => controller.continueWithInput(v))(),
    onStartOver: go(() => controller.reset(entryId)),
    onHome: () => {},
  });
  const nav = buildCardNav({
    canBack: () => controller.canGoBack(),
    forward: () => controller.forwardState(),
    onBack: go(() => controller.goBack()),
    onForward: go(() => controller.redo()),
    onBlocked: () => {},
    suspended: () => false,
  });
  const wrap = el('div', 'active-card-wrap');
  wrap.append(nav, card);
  stack.append(wrap); main.append(stack);
  if (moved) {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const top = main.scrollTop + wrap.getBoundingClientRect().top - main.getBoundingClientRect().top - (main.querySelector('.consult-flow-header')?.getBoundingClientRect().height ?? 0) - 12;
    main.scrollTo({ top: Math.max(0, top), behavior: still ? 'instant' : 'smooth' });
    post('advance', node.id);
  }
  if (!node.options?.length && !node.next && node.type !== 'input') post('end', node.id);
}

if (treeId) {
  config = await TREES[treeId]();
  await initCategories();
  controller = new ConsultFlowController(config.nodes, getConsultTitle(treeId));
  const wanted = q.get('node');
  entryId = config.entryNodeId;
  controller.startConsult(treeId, wanted && controller.getNode(wanted) ? wanted : entryId);
  render();
  post('ready', controller.getCurrentNode().id);
} else {
  main.textContent = 'This consult is not part of the preview.';
}
