// myMedKitt — Consult Flow (replaces tree-wizard.ts)
// Renders stacked decision cards on pearl white background.
// Uses ConsultFlowController for state management.
import { ConsultFlowController } from '../services/consult-flow-controller.js';
import { getTreeConfig } from '../services/tree-service.js';
import { createDecisionCard } from './decision-card.js';
import { handleInlineLinkClick } from './text-renderer.js';
import { renderContextualToolbar, removeContextualToolbar } from './contextual-toolbar.js';
import { createPlateIcon } from './button-3d.js';
import { createIcon } from './tool-icons.js';
import { nodeKindPlate } from './search-kind.js';
import { isOutlineOpen, renderLayoutSwitch, openOutline, closeOutline, reattachOutline, forget as forgetOutline } from './pathway-outline.js';
import { createCriticalActionsButton } from './critical-actions.js';
import { createRapidKey, openRapidCard } from './rapid-card.js';
import { rapidLive } from '../services/rapid-service.js';
import { router } from '../services/router.js';
import { getAllCategories } from '../services/category-service.js';
import { addRecentConsult } from './dashboard.js';
import { trackConsultOpen, trackNodeVisit, sinkTrack } from '../services/kittmd-analytics.js';
import { isPinned, togglePin } from '../services/pins.js';
import { recordConsultOpen } from '../services/consult-usage.js';
import { showToast } from './toast.js';
import { buildAskedStrip } from './search-landing-ui.js';
import { takeSearchLanding } from '../services/search-asked.js';
import { buildSectionRail } from '../services/section-rail.js';
import { LANDING_GAP_PX, LANDING_OPEN_SELECTOR, landingScrollTop } from '../services/search-landing.js';
import { getSlot, createSlot, closeSlot, releaseSlot, findOtherFor, findLegacy, clearLegacy, listOpen, isEmptySlot, isClosed, rebaseStart, colourName, colourHex, slotInk, formatAge, positionSig, OPEN_FROM_HOME_KEY, OPEN_CAP_MESSAGE_KEY, } from '../services/open-consults.js';
import { beginConsultHistory, historySlotId, setConsultSlot, syncConsultHistory, canStepBackViaHistory, stepBackViaHistory, leaveConsultHistory, OVERLAY_SELECTOR, } from '../services/consult-history.js';
import { buildCardNav, showCardNavHint, attachCardSwipe } from './card-nav.js';
import { cardKeyAction } from '../services/swipe-gesture.js';
let controller = null;
let currentConfig = null;
/**
 * Replace the header's "Section N of M" text with a rail of one slot per section.
 * Leaves the text line untouched when there is no text, no config, or the current section has no slot.
 */
function renderSectionRail(progress, ctl) {
    const orig = progress.textContent ?? '';
    const node = ctl.getCurrentNode();
    if (!orig || !currentConfig || !node)
        return;
    const rail = buildSectionRail(ctl.getEngine().getAllNodes(), currentConfig.moduleLabels ?? [], node.id, ctl.getCardStack().filter(c => !c.autoAdvanced).map(c => c.nodeId));
    if (!rail)
        return;
    const sr = document.createElement('span');
    sr.className = 'section-rail__sr';
    sr.textContent = orig;
    const ol = document.createElement('ol');
    ol.className = 'section-rail';
    ol.setAttribute('aria-hidden', 'true');
    ol.dataset.count = String(rail.slots.length);
    let nowLabel = null;
    for (const slot of rail.slots) {
        const li = document.createElement('li');
        li.className = `section-rail__seg section-rail__seg--${slot.state}`;
        li.dataset.mod = String(slot.mod);
        const num = document.createElement('span');
        num.className = 'section-rail__n';
        num.textContent = String(slot.mod);
        li.appendChild(num);
        if (slot.state === 'now' && slot.label) {
            nowLabel = document.createElement('span');
            nowLabel.className = 'section-rail__label';
            nowLabel.textContent = slot.label;
            li.appendChild(nowLabel);
        }
        ol.appendChild(li);
    }
    progress.replaceChildren(sr, ol);
    progress.removeAttribute('aria-label'); // the hidden span carries the same words; one announcement, not two
    progress.dataset.rail = '';
    if (nowLabel) {
        const label = nowLabel;
        requestAnimationFrame(() => fitSectionRail(ol, label));
    }
}
// Make the section's own name fit whole: shrink the other slots, then the type (never below 11px), then title it.
const SECTION_RAIL_FIT_STEPS = [[0, 12.5], [4, 12.5], [4, 11.5], [8, 11.5], [8, 11]];
function fitSectionRail(ol, label) {
    for (const [dw, fs] of SECTION_RAIL_FIT_STEPS) {
        ol.style.setProperty('--rail-dw', `${dw}px`);
        label.style.fontSize = `${fs}px`;
        if (label.scrollWidth <= label.clientWidth + 0.5)
            return;
    }
    if (label.parentElement)
        label.parentElement.title = label.textContent ?? '';
}
let currentEntryNodeId = null;
let currentTreeId = null;
let delegatedContainer = null;
let jumpNodeListenerRegistered = false;
let cardKeyListenerRegistered = false;
/** A history step-back is in flight (popstate has not landed): a second Back must wait, not exit the consult. */
let backPending = false;
let backPendingTimer = null;
/** Arrow to refocus once the step-back render lands. */
let pendingFocus = null;
function setBackPending(on) {
    backPending = on;
    if (backPendingTimer !== null) {
        window.clearTimeout(backPendingTimer);
        backPendingTimer = null;
    }
    if (on)
        backPendingTimer = window.setTimeout(() => { backPending = false; backPendingTimer = null; pendingFocus = null; }, 1000);
}
let searchOpen = false;
let resetUndoToast = null;
/** Where the header back button returns on a deep-linked page, set only by components/onc-drug-consult.ts. */
let returnRoute = null;
export const RETURN_ROUTE_KEY = 'medkitt-return-route';
/** Pages left by in-page jumps, kept only while a return route is set (arrived from an oncology card), so Back retraces them one at a time. */
let jumpBack = [];
function trackedJump(nodeId) {
    if (!controller)
        return;
    if (returnRoute) {
        const cur = controller.getCurrentNode()?.id;
        if (cur && cur !== nodeId)
            jumpBack.push(cur);
    }
    controller.jumpToNode(nodeId);
}
/** "You were here" note, shown above the active card until the position changes. */
let resumeNote = null;
let closeConfirming = false;
let leftConsult = null;
/** Consult-picking screens (Home, category list, hubs, tricks): a pick there starts a NEW slot, so forget the one just left. */
export function forgetLeftConsult() {
    leftConsult = null;
}
function sessionSigNow() {
    const s = controller?.getEngine().getSession();
    return s ? positionSig(s) : '';
}
/** The consult screen is being left (any route change): dismiss its Undo toast, and let go of its slot (an empty one is discarded). */
export function leaveConsultScreen() {
    setBackPending(false);
    pendingFocus = null;
    resetUndoToast?.dismiss();
    resetUndoToast = null;
    const id = controller?.getEngine().getSlotId();
    // Remembered (this tab, in memory) so a link into the same consult from anywhere but a consult-picking screen
    // resumes this slot even when the navigation lost history.state.
    leftConsult = id && currentTreeId ? { treeId: currentTreeId, slotId: id } : null;
    if (id)
        releaseSlot(id, Date.now());
    controller?.getEngine().bindSlot(null);
    closeConfirming = false;
    resumeNote = null;
    landing = null; // the typed question must not outlive the screen it was shown on
}
/** The consult's disclaimer line (shared with components/onc-drug-consult.ts). */
export const CONSULT_DISCLAIMER = 'This tool is for educational and clinical decision support purposes only. It does not replace clinical judgment. All treatment decisions should be verified against current guidelines and institutional protocols.';
const CONSULT_TITLE_OVERRIDES = {
    'acute-agitation': 'Acute Agitation',
    'acute-psychosis': 'Acute Psychosis / First Break',
    'capacity-assessment': 'Capacity Assessment',
    catatonia: 'Catatonia',
    'medical-clearance-psych': 'Psych Medical Stability',
    'psych-assessment': 'Psychiatric Evaluation',
    'psychiatry-assessment': 'MSE Dictation Guide',
    'psych-triage': 'Psych Triage',
};
/**
 * Scroll the active card into view so its top sits just below the sticky
 * consult header. scrollIntoView({block:'center'}) was clipping the question
 * title behind .consult-flow-header (position:sticky, z-index:50) — bedside
 * decisions could land on answer buttons before the user saw the question.
 */
function scrollCardBelowHeader(cardEl) {
    const card = cardEl.closest('.active-card-wrap') ?? cardEl;
    const main = document.getElementById('main-content');
    if (!main) {
        card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
    }
    const header = main.querySelector('.consult-flow-header');
    const headerH = header ? header.getBoundingClientRect().height : 0;
    const cardRect = card.getBoundingClientRect();
    const mainRect = main.getBoundingClientRect();
    const target = main.scrollTop + (cardRect.top - mainRect.top) - headerH - 12;
    main.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
}
/**
 * A card reached from Home search: open its "More Details" (once, nothing stored) and put the card's
 * title just under the header so the answer is on screen with no further tap. Instant, not smooth:
 * the details have just changed the card's height, and a smooth scroll would aim at the old layout.
 * Only the search landing calls this; walking the consult goes through scrollCardBelowHeader.
 */
function landSearchResult(card) {
    const wrap = card.closest('.active-card-wrap') ?? card;
    card.querySelectorAll(LANDING_OPEN_SELECTOR).forEach(d => { d.open = true; });
    const main = document.getElementById('main-content');
    if (!main) {
        card.scrollIntoView({ block: 'start' });
        return;
    }
    const header = main.querySelector('.consult-flow-header');
    // The card's own entrance (card-appear, translateY 12px to 0) is still running on the first frame, and
    // getBoundingClientRect includes it: aiming at that reading parks the card 12px too high once it ends.
    card.getAnimations?.().forEach(a => { if (a.animationName === 'card-appear')
        a.finish(); });
    // The header is sticky, so where its bottom edge sits depends on the scroll position: measure again
    // after each jump (two passes settle it; a third is a guard) instead of trusting the first reading.
    // With a "You asked" strip above the card, the strip sits just under the header and the card follows it.
    const anchor = wrap.previousElementSibling?.classList.contains('asked-strip') ? wrap.previousElementSibling : wrap;
    for (let pass = 0; pass < 3; pass++) {
        const headerBottom = header ? header.getBoundingClientRect().bottom : main.getBoundingClientRect().top;
        const cardTop = anchor.getBoundingClientRect().top;
        if (Math.abs(cardTop - headerBottom - LANDING_GAP_PX) < 1)
            break;
        main.scrollTo({ top: landingScrollTop(main.scrollTop, cardTop, headerBottom), behavior: 'instant' });
    }
}
/**
 * The card Home search just landed on, while it is still the card on screen. Holds the question asked
 * (memory only: see services/search-asked.ts). Dropped the moment any other card is shown, the consult screen is left, or the consult is opened again.
 */
let landing = null;
/** Which step of opening a consult was running, so a failure report says where it broke. */
let flowStage = 'start';
/**
 * Opens a consult. Any failure inside (content load, saved session, first render) ends on a
 * "did not load" screen with Try again, never on the blank page the router left behind.
 * The error event carries the stage and error class only (ids and enums, no message text).
 */
export async function renderConsultFlow(container, treeId, options) {
    const requestedRoute = window.location.hash;
    flowStage = 'start';
    try {
        await openConsultFlow(container, treeId, options);
    }
    catch (err) {
        const name = String(err?.name || 'unknown').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24) || 'unknown';
        sinkTrack('error', { screen_id: requestedRoute.replace(/^#\/?/, ''), props: { kind: `cf-${flowStage}-${name}` } });
        console.error(`[consult-flow] ${treeId} failed at ${flowStage}`, err);
        if (window.location.hash !== requestedRoute && window.location.hash !== `#/tree/${treeId}`)
            return;
        renderLoadFailed(container, () => { void renderConsultFlow(container, treeId, options); });
    }
}
async function openConsultFlow(container, treeId, options) {
    const requestedRoute = window.location.hash;
    forgetOutline(); // a newly opened consult always starts in Cards
    setBackPending(false);
    pendingFocus = null;
    // One-shot: consumed here so a stale value can never redirect a later visit or another consult.
    returnRoute = null;
    jumpBack = [];
    const pendingReturn = sessionStorage.getItem(RETURN_ROUTE_KEY);
    sessionStorage.removeItem(RETURN_ROUTE_KEY);
    // One-shot, consumed before the config await so a failed load cannot leave it behind.
    const fromHomeSlotId = sessionStorage.getItem(OPEN_FROM_HOME_KEY);
    sessionStorage.removeItem(OPEN_FROM_HOME_KEY);
    flowStage = 'config';
    const config = await getTreeConfig(treeId);
    // A slow reference fetch must not overwrite the procedure screen after Back.
    if (window.location.hash !== requestedRoute)
        return;
    if (!config) {
        renderUnavailable(container, treeId);
        return;
    }
    // Which open-consult slot this screen holds. The history entry names it (reload, browser Back/Forward,
    // return from a calculator); a Home row names it through a one-shot flag. Anything else is a fresh
    // navigation: the migrated legacy session first, else a new slot. At six open, a consult that already
    // has a slot resumes its newest one; only a consult with none is refused.
    flowStage = 'slot';
    const slotNow = Date.now();
    let slot = null;
    const leftSlot = leftConsult && leftConsult.treeId === treeId ? leftConsult.slotId : null;
    leftConsult = null;
    for (const named of [fromHomeSlotId, historySlotId(), leftSlot]) {
        const found = named ? getSlot(named, slotNow) : null;
        if (found && found.session.treeId === treeId) {
            slot = found;
            break;
        }
    }
    if (!slot)
        slot = findLegacy(treeId, slotNow);
    if (!slot)
        slot = createSlot(treeId, slotNow);
    if (!slot)
        slot = findOtherFor(treeId, null, slotNow);
    if (!slot) {
        sessionStorage.removeItem('medkitt-tree-entry');
        sessionStorage.setItem(OPEN_CAP_MESSAGE_KEY, '1');
        router.navigate('/', { replace: true });
        return;
    }
    if (slot.legacy)
        clearLegacy(slot.id, slotNow);
    const slotId = slot.id;
    const slotWasEmpty = isEmptySlot(slot);
    flowStage = 'setup';
    currentConfig = config;
    currentTreeId = treeId;
    landing = null;
    closeConfirming = false;
    resumeNote = null;
    const consultTitle = getConsultTitle(treeId);
    controller = new ConsultFlowController(config.nodes, consultTitle);
    controller.getEngine().bindSlot(slotId);
    // Track this consult for recents on dashboard
    if (consultTitle) {
        addRecentConsult(treeId, consultTitle, config.categoryId);
        recordConsultOpen(treeId, consultTitle, config.categoryId || 'emergency-medicine');
    }
    resetUndoToast?.dismiss();
    resetUndoToast = null;
    // Track consult open for KittMD analytics
    trackConsultOpen(treeId);
    // Set up delegated click handler for inline links
    if (delegatedContainer !== container) {
        if (delegatedContainer) {
            delegatedContainer.removeEventListener('click', onInlineLinkClick);
        }
        container.addEventListener('click', onInlineLinkClick);
        delegatedContainer = container;
    }
    // Listen for node-jump events from info page modals
    if (!jumpNodeListenerRegistered) {
        jumpNodeListenerRegistered = true;
        window.addEventListener('medkitt-jump-node', ((e) => {
            if (controller && delegatedContainer) {
                forgetOutline();
                trackedJump(e.detail);
                renderFlow(delegatedContainer);
                // Scroll to the active card after jump
                requestAnimationFrame(() => {
                    if (!delegatedContainer)
                        return;
                    const activeCard = delegatedContainer.querySelector('.decision-card--active');
                    if (activeCard) {
                        scrollCardBelowHeader(activeCard);
                    }
                });
            }
        }));
    }
    // ArrowLeft / ArrowRight step the active card (one listener for the life of the page)
    if (!cardKeyListenerRegistered) {
        cardKeyListenerRegistered = true;
        document.addEventListener('keydown', onCardKey);
    }
    // Check for category-specific entry point override
    const entryOverride = sessionStorage.getItem('medkitt-tree-entry');
    sessionStorage.removeItem('medkitt-tree-entry');
    const entryNodeId = entryOverride || config.entryNodeId;
    currentEntryNodeId = entryNodeId;
    // Restore or start fresh
    flowStage = 'session';
    // The override only starts a consult in a slot that holds nothing yet; it never overwrites answers.
    if (entryOverride && entryOverride !== config.entryNodeId && isEmptySlot(slot)) {
        controller.startConsult(treeId, entryNodeId);
    }
    else {
        const restored = controller.restoreSession(treeId);
        if (!restored) {
            // A saved position that no longer exists drops its slot and takes a new one through the capped path: none free, none started.
            if (!controller.getEngine().getSlotId()) {
                sessionStorage.removeItem('medkitt-tree-entry');
                sessionStorage.setItem(OPEN_CAP_MESSAGE_KEY, '1');
                router.navigate('/', { replace: true });
                return;
            }
            controller.startConsult(treeId, entryNodeId);
        }
    }
    const heldId = controller.getEngine().getSlotId() ?? slotId;
    setConsultSlot(heldId); // the id the engine actually holds (a dropped slot was replaced)
    // Opened from an Open consults row: say where the clinician was, until something changes.
    const opened = getSlot(heldId, Date.now());
    if (fromHomeSlotId && opened && opened.id === fromHomeSlotId && controller.getCardStack().length > 0) {
        resumeNote = { sig: sessionSigNow(), lastQuestion: opened.lastQuestion, lastAnswer: opened.lastAnswer, touchedAt: opened.touchedAt };
    }
    // Deep-link to a specific node if requested (from search results).
    // Silently falls back to entry node if nodeId is not valid in this tree.
    flowStage = 'jump';
    const jumpId = options?.jumpToNodeId;
    const jumpValid = !!jumpId && config.nodes.some(n => n.id === jumpId);
    if (jumpValid && jumpId) {
        // A landing never erases the session: it keeps answers and history (jumpToNode is for the Steps Summary jump).
        controller.landOnNode(jumpId);
        const asked = takeSearchLanding(treeId, jumpId, Date.now());
        if (asked)
            landing = { nodeId: jumpId, asked };
        // A lookup that landed on a node and is read without answering stays empty (and is discarded on leaving).
        if (slotWasEmpty)
            rebaseStart(heldId, Date.now());
        returnRoute = pendingReturn;
        // The jump is done: swap the hash for the plain consult hash (keeping history.state), as /rapid does,
        // so a reload or a return from a calculator resumes instead of jumping again and wiping answers.
        window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + '#/tree/' + treeId);
    }
    // Back gesture = Back button: one history entry per card (see services/consult-history.ts)
    flowStage = 'history';
    beginConsultHistory(treeId, (steps) => {
        setBackPending(false);
        if (!controller || !delegatedContainer)
            return;
        for (let i = 0; i < steps && controller.canGoBack(); i++)
            controller.goBack();
        renderFlow(delegatedContainer);
        if (pendingFocus) {
            focusNav(pendingFocus);
            pendingFocus = null;
        }
    });
    flowStage = 'render';
    renderFlow(container);
    flowStage = 'rapid';
    // #/tree/<id>/rapid: the consult loads exactly as /tree/<id> does, then the card opens on top.
    if (options?.openRapid && rapidLive(treeId, config))
        openRapid(container);
    // Scroll deep-linked card into view below the sticky header
    if (jumpValid) {
        requestAnimationFrame(() => {
            const activeCard = container.querySelector('.decision-card--active');
            if (activeCard) {
                landSearchResult(activeCard);
                // Briefly mark where a search result landed so the eye finds the answer
                activeCard.classList.add('search-landing-flash');
                setTimeout(() => activeCard.classList.remove('search-landing-flash'), 2200);
            }
        });
    }
}
/** Fold of the three forward handlers (option, continue, input): same side effects, same order. */
function advance(container, step) {
    if (!controller)
        return;
    forgetOutline();
    const nextNode = step();
    // Track node visit for KittMD analytics
    if (nextNode && currentTreeId) {
        trackNodeVisit(currentTreeId, nextNode.id, nextNode);
    }
    renderFlow(container);
    // Auto-scroll to new card
    requestAnimationFrame(() => {
        const cards = container.querySelectorAll('.decision-card--active');
        const last = cards[cards.length - 1];
        if (last) {
            scrollCardBelowHeader(last);
        }
    });
}
/** What Back can do right now (the same moves goBackOneCard makes). */
function canNavBack() {
    return !!controller && (controller.canGoBack() || jumpBack.length > 0);
}
/** Step one card back. False when there is nothing to step to (the first card). */
function goBackOneCard(container) {
    if (backPending)
        return true; // a step is already on its way
    if (controller?.canGoBack() && canStepBackViaHistory()) {
        // We own the entry below: let popstate do the step so gesture and button stay in sync.
        setBackPending(true);
        stepBackViaHistory();
        return true;
    }
    if (controller?.canGoBack()) {
        controller.goBack();
        renderFlow(container);
        return true;
    }
    if (controller && jumpBack.length) {
        // a page reached by an in-page link: Back goes to the page it was opened from, then on to the card
        controller.jumpToNode(jumpBack.pop());
        if (delegatedContainer)
            renderFlow(delegatedContainer);
        return true;
    }
    return false;
}
function showNavHint(text) {
    const nav = delegatedContainer?.querySelector('.card-nav');
    if (nav)
        showCardNavHint(nav, text);
}
function blockedHint(dir) {
    if (dir === 'back') {
        showNavHint('First card. Use Exit to leave.');
        return;
    }
    const st = controller?.forwardState();
    if (st?.kind !== 'blocked')
        return;
    showNavHint(st.reason === 'choose' ? 'Choose an answer to continue'
        : st.reason === 'confirm-input' ? 'Tap Continue to confirm'
            : st.reason === 'acknowledge' ? 'Tap Continue to acknowledge'
                : 'End of pathway');
}
/** Next: re-apply the remembered answer, or Continue on an info card; otherwise say why not. */
function goForward(container) {
    if (!controller)
        return;
    const st = controller.forwardState();
    if (st.kind === 'continue')
        advance(container, () => controller.continueToNext());
    else if (st.kind === 'redo')
        advance(container, () => controller.redo());
    else
        blockedHint('forward');
}
/** After an arrow-button or key move, keep focus on the same-direction arrow in the new render. */
function focusNav(dir) {
    delegatedContainer?.querySelector(`.card-nav__btn[data-dir="${dir}"]`)?.focus({ preventScroll: true });
}
/** Focus the arrow after a move: now when the card changed at once, or from the step-back handler when a history step is pending. */
function refocusAfterMove(dir) {
    if (backPending)
        pendingFocus = dir;
    else
        focusNav(dir);
}
function navHandlers(container) {
    const fromNav = () => !!document.activeElement?.closest('.card-nav');
    return {
        canBack: canNavBack,
        forward: () => controller ? controller.forwardState() : { kind: 'blocked', reason: 'end' },
        onBack: () => {
            const focus = fromNav();
            if (!goBackOneCard(container))
                blockedHint('back');
            else if (focus)
                refocusAfterMove('back');
        },
        onForward: () => {
            const focus = fromNav();
            goForward(container);
            if (focus)
                focusNav('forward');
        },
        onBlocked: blockedHint,
        suspended: () => isOutlineOpen(),
    };
}
function onCardKey(ev) {
    const container = delegatedContainer;
    if (!controller || !container)
        return;
    const target = ev.target instanceof Element ? ev.target : null;
    const dir = cardKeyAction(ev, {
        editableTarget: !!target?.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role=slider],[role=listbox],[role=tablist],.pipe-table__scroll'),
        overlayOpen: !!document.querySelector(OVERLAY_SELECTOR),
        onConsultCard: window.location.hash.startsWith('#/tree/') && !isOutlineOpen() && !!container.querySelector('.active-card-wrap'),
    });
    if (!dir)
        return;
    ev.preventDefault();
    if (dir === 'back') {
        if (!goBackOneCard(container)) {
            blockedHint('back');
            return;
        }
        refocusAfterMove('back');
    }
    else {
        if (controller.forwardState().kind === 'blocked') {
            blockedHint('forward');
            return;
        }
        goForward(container);
        focusNav('forward');
    }
}
/** Render the full card stack + active card + header + toolbar */
function renderFlow(container) {
    if (!controller || !currentConfig)
        return;
    container.innerHTML = '';
    // Specialty-colored header
    const categoryId = currentConfig.categoryId || findCategoryId(currentTreeId ?? '');
    renderFlowHeader(container, categoryId);
    // Open-consult bar (colour, age, close) and the same-consult note
    renderOpenBar(container);
    // Consult search bar
    renderConsultSearch(container);
    // Card stack container
    const stackContainer = document.createElement('div');
    stackContainer.className = 'card-stack-container';
    // Disclaimer on first render (no answered cards)
    const cardStack = controller.getCardStack();
    if (cardStack.length === 0) {
        const disclaimer = document.createElement('div');
        disclaimer.className = 'wizard-disclaimer';
        disclaimer.textContent = CONSULT_DISCLAIMER;
        stackContainer.appendChild(disclaimer);
    }
    // Render answered cards as pills
    if (resumeNote && resumeNote.sig !== sessionSigNow())
        resumeNote = null;
    for (const entry of cardStack) {
        const card = createDecisionCard(entry.node, {
            state: 'answered',
            selectedOptionIndex: entry.selectedOptionIndex,
            selectedLabel: entry.selectedLabel,
            config: currentConfig,
            treeId: currentTreeId ?? undefined,
            autoAdvanced: entry.autoAdvanced,
        });
        stackContainer.appendChild(card);
    }
    // Render active card
    const currentNode = controller.getCurrentNode();
    if (currentNode) {
        if (resumeNote)
            stackContainer.appendChild(buildResumeNote(resumeNote));
        const sessionAnswers = controller.getEngine().getSession()?.answers;
        const fwd = controller.forwardState();
        const activeCard = createDecisionCard(currentNode, {
            state: 'active',
            config: currentConfig,
            treeId: currentTreeId ?? undefined,
            entryNodeId: currentEntryNodeId ?? undefined,
            answers: sessionAnswers,
            rememberedOptionIndex: fwd.kind === 'redo' ? fwd.optionIndex : undefined,
            onOptionSelect: (i) => advance(container, () => controller.selectOption(i)),
            onContinue: () => advance(container, () => controller.continueToNext()),
            onInputContinue: (values) => advance(container, () => controller.continueWithInput(values)),
            onStartOver: () => {
                if (!controller || !currentEntryNodeId)
                    return;
                controller.reset(currentEntryNodeId);
                renderFlow(container);
            },
            onHome: () => {
                removeContextualToolbar();
                router.navigate('/');
            },
        });
        // "You asked" strip: only above the card Home search landed on; any other card drops it
        if (landing && landing.nodeId === currentNode.id)
            stackContainer.appendChild(buildAskedStrip(landing.asked));
        else
            landing = null;
        const handlers = navHandlers(container);
        const wrap = document.createElement('div');
        wrap.className = 'active-card-wrap';
        wrap.append(buildCardNav(handlers), activeCard);
        attachCardSwipe(wrap, activeCard, handlers);
        stackContainer.appendChild(wrap);
    }
    else {
        landing = null;
    }
    container.appendChild(stackContainer);
    reattachOutline(container, currentConfig, currentNode?.id ?? null);
    // Keep browser history in step with the cards on screen (back gesture support)
    syncConsultHistory(cardStack.length);
    // Contextual toolbar
    renderContextualToolbar(currentTreeId ?? '', controller, currentEntryNodeId ?? '', currentConfig?.moduleLabels);
    // Auto-scroll to active card on session restore
    if (cardStack.length > 0) {
        requestAnimationFrame(() => {
            const note = container.querySelector('.open-consult-note--resume');
            const activeCards = container.querySelectorAll('.decision-card--active');
            const last = note ?? activeCards[activeCards.length - 1];
            if (last) {
                scrollCardBelowHeader(last);
            }
        });
    }
}
function buildResumeNote(n) {
    const el = document.createElement('div');
    el.className = 'open-consult-note open-consult-note--resume';
    el.setAttribute('role', 'status');
    const age = formatAge(Date.now() - n.touchedAt);
    el.textContent = n.lastQuestion && n.lastAnswer
        ? `You were here. Last answer: ${n.lastQuestion}: ${n.lastAnswer}, ${age} ago`
        : `You were here. No answers yet, ${age} ago`;
    return el;
}
/** The slot this screen shows was closed on another screen: say so, and offer a new consult from the first card (the closed one is never revived). */
function renderClosedBar(container) {
    const bar = document.createElement('div');
    bar.className = 'open-consult-bar open-consult-bar--closed';
    bar.setAttribute('role', 'status');
    const text = document.createElement('span');
    text.className = 'open-consult-bar__text';
    text.textContent = 'This consult was closed on another screen.';
    const actions = document.createElement('span');
    actions.className = 'open-consult-bar__actions';
    const again = document.createElement('button');
    again.type = 'button';
    again.className = 'open-consult-btn open-consult-btn--confirm';
    again.textContent = 'Start it again';
    again.addEventListener('click', () => {
        if (!controller || !currentTreeId || !currentEntryNodeId)
            return;
        const fresh = createSlot(currentTreeId, Date.now());
        if (!fresh) {
            sessionStorage.setItem(OPEN_CAP_MESSAGE_KEY, '1');
            removeContextualToolbar();
            router.navigate('/');
            return;
        }
        controller.getEngine().bindSlot(fresh.id);
        setConsultSlot(fresh.id);
        forgetOutline();
        controller.startConsult(currentTreeId, currentEntryNodeId);
        renderFlow(container);
    });
    actions.appendChild(again);
    bar.append(text, actions);
    container.appendChild(bar);
}
/** Slim bar under the header: colour chip, "<Colour>, started <age> ago", Close this consult (one inline confirmation). */
function renderOpenBar(container) {
    if (!currentTreeId)
        return;
    const now = Date.now();
    const heldId = controller?.getEngine().getSlotId();
    const slot = heldId ? getSlot(heldId, now) : null;
    if (!slot) {
        if (heldId && isClosed(heldId, now))
            renderClosedBar(container);
        return;
    }
    const others = listOpen(now, slot.id).filter(s => s.id !== slot.id);
    const slotEmpty = isEmptySlot(slot);
    if (slotEmpty && others.length === 0)
        return;
    const bar = document.createElement('div');
    bar.className = 'open-consult-bar';
    bar.style.setProperty('--slot-tag', colourHex(slot));
    bar.style.setProperty('--slot-ink', slotInk(colourHex(slot)));
    const text = document.createElement('span');
    text.className = 'open-consult-bar__text';
    const actions = document.createElement('span');
    actions.className = 'open-consult-bar__actions';
    if (!closeConfirming) {
        text.textContent = `${colourName(slot)}, started ${formatAge(now - slot.session.startedAt)} ago`;
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'open-consult-btn';
        closeBtn.textContent = 'Close this consult';
        closeBtn.addEventListener('click', () => { closeConfirming = true; renderFlow(container); });
        actions.appendChild(closeBtn);
    }
    else {
        text.textContent = 'Close this consult for good?';
        const yes = document.createElement('button');
        yes.type = 'button';
        yes.className = 'open-consult-btn open-consult-btn--confirm';
        yes.textContent = 'Yes, close it';
        yes.addEventListener('click', () => {
            closeConfirming = false;
            closeSlot(slot.id, Date.now());
            removeContextualToolbar();
            router.navigate('/');
        });
        const keep = document.createElement('button');
        keep.type = 'button';
        keep.className = 'open-consult-btn';
        keep.textContent = 'Keep it open';
        keep.addEventListener('click', () => { closeConfirming = false; renderFlow(container); });
        actions.append(yes, keep);
    }
    bar.append(text, actions);
    container.appendChild(bar);
    // Same consult already open elsewhere, and this one has no answer yet: offer the way back to it.
    const other = slotEmpty ? findOtherFor(currentTreeId, slot.id, now) : null;
    if (other) {
        const note = document.createElement('div');
        note.className = 'open-consult-note open-consult-note--other';
        const swatch = document.createElement('span');
        swatch.className = 'open-consult-swatch';
        swatch.setAttribute('aria-hidden', 'true');
        swatch.style.background = colourHex(other);
        const msg = document.createElement('span');
        msg.textContent = `Another ${getConsultTitle(currentTreeId) || other.title} consult is open: ${colourName(other)}` +
            (other.waitingOn ? `, waiting on: ${other.waitingOn}.` : '.');
        const go = document.createElement('button');
        go.type = 'button';
        go.className = 'open-consult-btn';
        go.textContent = 'Go to it';
        go.addEventListener('click', () => {
            if (!controller || !currentTreeId)
                return;
            // Hold the other slot instead; the empty new one is discarded.
            const emptyId = controller.getEngine().getSlotId();
            controller.getEngine().bindSlot(other.id);
            if (controller.restoreSession(currentTreeId)) {
                if (emptyId)
                    releaseSlot(emptyId, Date.now());
                setConsultSlot(other.id);
                renderFlow(container);
            }
            else if (emptyId) {
                controller.getEngine().bindSlot(emptyId);
            }
        });
        note.append(swatch, msg, go);
        container.appendChild(note);
    }
}
/** Render the consult search bar below the header */
function renderConsultSearch(container) {
    if (!controller)
        return;
    const wrapper = document.createElement('div');
    wrapper.className = 'consult-search';
    if (searchOpen)
        wrapper.classList.add('consult-search--open');
    // Toggle button (magnifying glass)
    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'consult-search__toggle';
    toggleBtn.appendChild(createIcon('search', 'plate-icon'));
    toggleBtn.setAttribute('aria-label', 'Search this consult');
    toggleBtn.addEventListener('click', () => {
        searchOpen = !searchOpen;
        wrapper.classList.toggle('consult-search--open', searchOpen);
        if (searchOpen) {
            const input = wrapper.querySelector('.consult-search__input');
            if (input) {
                input.value = '';
                input.focus();
            }
            clearResults();
        }
        else {
            clearResults();
        }
    });
    // Input
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'consult-search__input';
    input.placeholder = 'Search this consult\u2026';
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('spellcheck', 'false');
    // Results dropdown
    const results = document.createElement('div');
    results.className = 'consult-search__results';
    function clearResults() {
        results.innerHTML = '';
        results.style.display = 'none';
    }
    // Search logic
    let debounceTimer = null;
    input.addEventListener('input', () => {
        if (debounceTimer)
            clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            const query = input.value.trim().toLowerCase();
            if (query.length < 2) {
                clearResults();
                return;
            }
            const matches = searchNodes(query);
            renderResults(matches, results, container);
        }, 150);
    });
    // Close on escape
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            searchOpen = false;
            wrapper.classList.remove('consult-search--open');
            clearResults();
            input.blur();
        }
    });
    wrapper.appendChild(toggleBtn);
    // RAPID key takes the Critical button's slot for approved strips; every other consult keeps Critical.
    if (currentTreeId && currentConfig && controller && rapidLive(currentTreeId, currentConfig)) {
        wrapper.appendChild(createRapidKey(rapidOpts(container)));
    }
    else if (currentConfig?.criticalActions && currentConfig.criticalActions.length > 0 && controller) {
        const consultTitle = getConsultTitle(currentTreeId ?? '') ?? '';
        const criticalBtn = createCriticalActionsButton({
            actions: currentConfig.criticalActions,
            consultTitle,
            onJumpToNode: (nodeId) => {
                if (!controller)
                    return;
                forgetOutline();
                trackedJump(nodeId);
                renderFlow(container);
                requestAnimationFrame(() => {
                    const active = container.querySelector('.decision-card--active');
                    if (active)
                        scrollCardBelowHeader(active);
                });
            },
        });
        wrapper.appendChild(criticalBtn);
    }
    wrapper.appendChild(input);
    wrapper.appendChild(results);
    container.appendChild(wrapper);
}
function rapidOpts(container) {
    return {
        treeId: currentTreeId ?? '',
        consultTitle: getConsultTitle(currentTreeId ?? '') ?? '',
        config: currentConfig,
        disclaimer: CONSULT_DISCLAIMER,
        onJumpToNode: (nodeId) => {
            if (!controller)
                return;
            forgetOutline();
            controller.jumpToNode(nodeId);
            renderFlow(container);
            requestAnimationFrame(() => {
                const active = container.querySelector('.decision-card--active');
                if (active)
                    scrollCardBelowHeader(active);
            });
        },
    };
}
function openRapid(container) {
    if (!currentTreeId || !currentConfig)
        return;
    openRapidCard(rapidOpts(container));
}
/** Search all nodes in the current tree for a query */
function searchNodes(query) {
    if (!controller)
        return [];
    const engine = controller.getEngine();
    const allNodes = engine.getAllNodes();
    const results = [];
    const terms = query.split(/\s+/).filter(t => t.length > 0);
    for (const node of allNodes) {
        // Build searchable text from all node fields
        const fields = [
            node.title,
            node.body,
            node.recommendation || '',
            (node.options || []).map(o => `${o.label} ${o.description || ''}`).join(' '),
        ];
        const fullText = fields.join(' ').toLowerCase();
        // All terms must match somewhere in the node
        if (terms.every(t => fullText.includes(t))) {
            // Find the best matching context snippet
            const matchContext = getMatchContext(fullText, terms);
            results.push({ node, matchContext });
        }
    }
    return results;
}
/** Extract a short context snippet around the first match */
function getMatchContext(text, terms) {
    // Find position of first term match
    let earliest = text.length;
    for (const t of terms) {
        const idx = text.indexOf(t);
        if (idx >= 0 && idx < earliest)
            earliest = idx;
    }
    // Extract ~80 chars around the match
    const start = Math.max(0, earliest - 20);
    const end = Math.min(text.length, earliest + 60);
    let snippet = text.slice(start, end).replace(/\s+/g, ' ').trim();
    if (start > 0)
        snippet = '\u2026' + snippet;
    if (end < text.length)
        snippet = snippet + '\u2026';
    return snippet;
}
/** Render search results dropdown */
function renderResults(matches, resultsEl, container) {
    resultsEl.innerHTML = '';
    if (matches.length === 0) {
        resultsEl.style.display = 'block';
        const empty = document.createElement('div');
        empty.className = 'consult-search__empty';
        empty.textContent = 'No matching nodes';
        resultsEl.appendChild(empty);
        return;
    }
    resultsEl.style.display = 'block';
    // Limit to 10 results
    const shown = matches.slice(0, 10);
    for (const { node, matchContext } of shown) {
        const item = document.createElement('button');
        item.className = 'consult-search__result-item';
        const title = document.createElement('div');
        title.className = 'consult-search__result-title';
        title.textContent = node.title;
        const context = document.createElement('div');
        context.className = 'consult-search__result-context';
        context.textContent = matchContext;
        // Kind plate: drawn icon + one plain word, first child of the row (not inside the title)
        const plate = nodeKindPlate(node.type);
        const badge = document.createElement('span');
        badge.className = 'consult-search__result-badge';
        badge.appendChild(createIcon(plate.icon, 'plate-icon consult-search__kind-icon'));
        if (plate.word) {
            const word = document.createElement('span');
            word.className = 'consult-search__kind-word';
            word.textContent = plate.word;
            badge.appendChild(word);
        }
        item.appendChild(badge);
        item.appendChild(title);
        item.appendChild(context);
        // The card on screen: lit row + "You are here" tag
        if (node.id === controller?.getCurrentNode()?.id) {
            item.classList.add('consult-search__result-item--here');
            const here = document.createElement('span');
            here.className = 'consult-search__here';
            here.appendChild(createIcon('pin', 'plate-icon consult-search__here-icon'));
            const hereText = document.createElement('span');
            hereText.textContent = 'You are here';
            here.appendChild(hereText);
            item.appendChild(here);
        }
        item.addEventListener('click', () => {
            if (!controller)
                return;
            forgetOutline();
            trackedJump(node.id);
            searchOpen = false;
            renderFlow(container);
            // Scroll active card into view
            requestAnimationFrame(() => {
                const active = container.querySelector('.decision-card--active');
                if (active)
                    scrollCardBelowHeader(active);
            });
        });
        resultsEl.appendChild(item);
    }
    if (matches.length > 10) {
        const more = document.createElement('div');
        more.className = 'consult-search__empty';
        more.textContent = `+ ${matches.length - 10} more results`;
        resultsEl.appendChild(more);
    }
}
/** Render specialty-colored header bar */
function renderFlowHeader(container, categoryId) {
    const header = document.createElement('div');
    header.className = 'consult-flow-header';
    // Exit button — leaves the consult (never steps back a card; Back/Next live on the card)
    const sourceCategoryId = sessionStorage.getItem('medkitt-source-category') || categoryId;
    const exitCat = sourceCategoryId ? getAllCategories().find(c => c.id === sourceCategoryId) : undefined;
    const exitBtn = document.createElement('button');
    exitBtn.type = 'button';
    exitBtn.className = 'consult-flow-header__exit';
    exitBtn.appendChild(createIcon('exit', 'plate-icon'));
    const exitLabel = document.createElement('span');
    exitLabel.className = 'consult-flow-header__btn-label';
    exitLabel.textContent = 'Exit';
    exitBtn.appendChild(exitLabel);
    exitBtn.setAttribute('aria-label', returnRoute
        ? 'Exit consult, return to previous page'
        : sourceCategoryId ? `Exit consult to ${exitCat?.name ?? sourceCategoryId}` : 'Exit consult to Home');
    exitBtn.addEventListener('click', () => {
        if (backPending)
            return; // a step-back is still landing; leaving now would be undone by it
        removeContextualToolbar();
        if (returnRoute) {
            const back = returnRoute;
            returnRoute = null;
            router.navigate(back);
        }
        else {
            const sourceCategory = sessionStorage.getItem('medkitt-source-category') || categoryId;
            router.navigate(sourceCategory ? `/category/${sourceCategory}` : '/');
        }
    });
    // Start over button — one tap; offers a short Undo when there was progress to lose
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'consult-flow-header__reset';
    resetBtn.textContent = 'Start over';
    resetBtn.setAttribute('aria-label', 'Start over from the first card');
    resetBtn.disabled = !controller || (controller.getCardStack().length === 0 && controller.getCurrentNode()?.id === currentEntryNodeId);
    resetBtn.addEventListener('click', () => {
        if (!controller || !currentEntryNodeId)
            return;
        const hadProgress = controller.getCardStack().length > 0;
        const snapshot = hadProgress ? controller.snapshotSession() : null;
        forgetOutline();
        controller.reset(currentEntryNodeId);
        renderFlow(container);
        if (snapshot && currentTreeId)
            offerResetUndo(container, currentTreeId, snapshot);
    });
    // Pin toggle (star) — pins this consult to Home
    const pinTreeId = currentTreeId ?? '';
    const pinTitle = getConsultTitle(pinTreeId) || pinTreeId;
    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'consult-flow-header__pin';
    const svgNs = 'http://www.w3.org/2000/svg';
    const star = document.createElementNS(svgNs, 'svg');
    star.setAttribute('viewBox', '0 0 24 24');
    star.setAttribute('aria-hidden', 'true');
    const starPath = document.createElementNS(svgNs, 'path');
    starPath.setAttribute('d', 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 17l-5.2 2.7 1-5.9L3.5 9.7l5.9-.8L12 3.5z');
    star.appendChild(starPath);
    pinBtn.appendChild(star);
    const paintPin = () => {
        const on = isPinned(pinTreeId);
        pinBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
        pinBtn.setAttribute('aria-label', on ? 'Unpin consult' : 'Pin consult');
    };
    paintPin();
    pinBtn.addEventListener('click', () => {
        if (!pinTreeId)
            return;
        const nowPinned = togglePin(pinTreeId, pinTitle, categoryId || 'emergency-medicine');
        paintPin();
        showToast(nowPinned ? 'Pinned to Home' : 'Removed from Home');
    });
    // Title: always the full consult name, wrapped on its own row (no truncation, so no tap-to-expand)
    const fullTitle = getConsultTitle(currentTreeId ?? '');
    const title = document.createElement('div');
    title.className = 'consult-flow-header__title';
    title.setAttribute('role', 'heading');
    title.setAttribute('aria-level', '1');
    title.textContent = fullTitle;
    // Module progress indicator
    const progress = document.createElement('div');
    progress.className = 'consult-flow-header__progress';
    if (controller) {
        const engine = controller.getEngine();
        // Path-aware counter: rank within distinct modules visited on THIS path.
        // Guarantees: always starts at §1/1, never decreases, never overstates
        // progress with a misleading "max-possible" denominator. Falls back to
        // the legacy module/total rendering only if no session is active.
        // For hub-pattern consults (≥3 declared modules), prefer the ABSOLUTE
        // current-module / total-modules chip — users want to see "where in the
        // 5-module hub am I", not "rank of distinct modules visited so far".
        // FlowRider 2026-05-28: §1/1 on every node of acute-jaundice-hub because
        // path-rank starts at 1 in every fresh-tree session. Hubs need the
        // absolute denominator. Linear procedural trees keep the path-aware chip.
        const currentModule = engine.getCurrentModule();
        const totalModules = engine.getTotalModules();
        const isHubLike = totalModules >= 3;
        const pos = engine.getPathPosition();
        if (isHubLike && currentModule !== null && totalModules > 0) {
            progress.textContent = `Section ${currentModule} of ${totalModules}`;
            progress.setAttribute('aria-label', `Section ${currentModule} of ${totalModules}`);
            progress.setAttribute('title', `Section ${currentModule} of ${totalModules}`);
        }
        else if (pos) {
            // Worded 'Section N of M' so it is not read as a step/screen counter.
            progress.textContent = `Section ${pos.rank} of ${pos.total}`;
            progress.setAttribute('aria-label', `Section ${pos.rank} of ${pos.total}`);
            progress.setAttribute('title', `Section ${pos.rank} of ${pos.total}`);
        }
        else if (currentModule !== null && totalModules > 0) {
            progress.textContent = `Section ${currentModule} of ${totalModules}`;
            progress.setAttribute('aria-label', `Section ${currentModule} of ${totalModules}`);
            progress.setAttribute('title', `Section ${currentModule} of ${totalModules}`);
        }
        // The rail draws absolute sections; the path-rank line (consults under 3 sections) would contradict it, so it stays text.
        if (progress.textContent === `Section ${currentModule} of ${totalModules}`)
            renderSectionRail(progress, controller);
    }
    // Share button
    const shareBtn = document.createElement('button');
    shareBtn.className = 'consult-flow-header__share';
    shareBtn.appendChild(createPlateIcon('share'));
    shareBtn.setAttribute('aria-label', 'Share consult link');
    shareBtn.addEventListener('click', () => {
        const treeId = currentTreeId ?? '';
        if (!treeId)
            return;
        const url = `${window.location.origin}${window.location.pathname}#/share/${treeId}`;
        const consultTitle = getConsultTitle(treeId);
        const categories = getAllCategories();
        const cat = categories.find(c => c.decisionTrees.some(t => t.id === treeId));
        const catName = cat ? cat.name : '';
        const shareTitle = `myMedKitt: ${consultTitle}`;
        const shareText = catName ? `${catName} — ${consultTitle}` : consultTitle;
        if (navigator.share) {
            navigator.share({ title: shareTitle, text: shareText, url }).catch(() => { });
        }
        else {
            navigator.clipboard.writeText(url).then(() => {
                shareBtn.textContent = '\u2713';
                setTimeout(() => { shareBtn.replaceChildren(createPlateIcon('share')); }, 1500);
            }).catch(() => { });
        }
    });
    // Home button
    const homeBtn = document.createElement('button');
    homeBtn.className = 'consult-flow-header__home';
    homeBtn.appendChild(createPlateIcon('home'));
    homeBtn.setAttribute('aria-label', 'Home');
    homeBtn.addEventListener('click', () => {
        removeContextualToolbar();
        router.navigate('/');
    });
    // Row 1: exit, start over, pin ... share, home. Row 2: full title. Row 3: "Section N of M".
    header.appendChild(exitBtn);
    header.appendChild(resetBtn);
    header.appendChild(pinBtn);
    header.appendChild(shareBtn);
    header.appendChild(homeBtn);
    header.appendChild(title);
    header.appendChild(progress);
    // Row 4: Layout switch (Cards | Outline)
    renderLayoutSwitch(header, {
        onCards: () => { if (isOutlineOpen())
            closeOutline(container); },
        onOutline: () => {
            if (!controller || !currentConfig || isOutlineOpen())
                return;
            openOutline(container, currentConfig, controller.getCurrentNode()?.id ?? null);
        },
    });
    container.appendChild(header);
}
/** Toast with Undo after Reset. Undo only applies while the stack is still empty. */
function offerResetUndo(container, treeId, snapshot) {
    resetUndoToast?.dismiss();
    const hashAtReset = window.location.hash;
    resetUndoToast = showToast('Consult reset', {
        actionLabel: 'Undo',
        durationMs: 6000,
        onAction: () => {
            resetUndoToast = null;
            // The container (#main-content) outlives the consult, so check the route instead.
            if (!controller || currentTreeId !== treeId || window.location.hash !== hashAtReset)
                return;
            if (controller.getCardStack().length > 0)
                return; // clinician already moved on
            if (controller.restoreSnapshot(treeId, snapshot)) {
                forgetOutline();
                renderFlow(container);
            }
        },
    });
}
/** Find category ID for a tree */
function findCategoryId(treeId) {
    const categories = getAllCategories();
    for (const cat of categories) {
        if (cat.decisionTrees.some(t => t.id === treeId)) {
            return cat.id;
        }
    }
    return '';
}
/** Get consult title from category metadata */
export function getConsultTitle(treeId) {
    if (CONSULT_TITLE_OVERRIDES[treeId]) {
        return CONSULT_TITLE_OVERRIDES[treeId];
    }
    const categories = getAllCategories();
    for (const cat of categories) {
        const tree = cat.decisionTrees.find(t => t.id === treeId);
        if (tree)
            return tree.title;
    }
    return '';
}
/** Handle inline link clicks with node jump support */
function onInlineLinkClick(e) {
    handleInlineLinkClick(e, (nodeId) => {
        if (controller && delegatedContainer) {
            forgetOutline();
            trackedJump(nodeId);
            renderFlow(delegatedContainer);
        }
    });
}
/** Render unavailable state */
/** Opening a consult page failed: say so, and offer Try again (a second read usually succeeds). Also used by app.ts. */
export function renderLoadFailed(container, retry) {
    try {
        leaveConsultHistory();
    }
    catch { /* still show the message */ }
    removeContextualToolbar();
    container.innerHTML = '';
    const backBtn = document.createElement('button');
    backBtn.className = 'btn-text';
    backBtn.textContent = '\u2190 Categories';
    backBtn.addEventListener('click', () => router.navigate('/'));
    container.appendChild(backBtn);
    const empty = document.createElement('div');
    empty.className = 'empty-state consult-load-failed';
    const title = document.createElement('h3');
    title.textContent = 'This page did not load';
    const body = document.createElement('p');
    body.textContent = 'Something went wrong opening this consult. Try again, or go back.';
    const retryBtn = document.createElement('button');
    retryBtn.className = 'btn-primary';
    retryBtn.textContent = 'Try again';
    retryBtn.addEventListener('click', () => { container.innerHTML = ''; retry(); });
    empty.append(title, body, retryBtn);
    container.appendChild(empty);
}
function renderUnavailable(container, treeId) {
    leaveConsultHistory();
    removeContextualToolbar(); // Clear any lingering toolbar from previous consult
    container.innerHTML = '';
    const backBtn = document.createElement('button');
    backBtn.className = 'btn-text';
    backBtn.textContent = '\u2190 Categories';
    backBtn.addEventListener('click', () => router.navigate('/'));
    container.appendChild(backBtn);
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    const icon = document.createElement('div');
    icon.className = 'empty-state-icon';
    icon.textContent = '\uD83D\uDEA7';
    const title = document.createElement('h3');
    title.textContent = 'Coming Soon';
    const body = document.createElement('p');
    body.textContent = `Decision tree "${treeId}" is not yet available.`;
    empty.appendChild(icon);
    empty.appendChild(title);
    empty.appendChild(body);
    container.appendChild(empty);
}
