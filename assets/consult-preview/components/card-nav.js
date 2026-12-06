// myMedKitt — Card navigation row (Back / Next) and horizontal swipe for the active consult card.
// Pure rules live in services/swipe-gesture.ts and services/forward-steps.ts; this file only wires the DOM.
import { createIcon } from './tool-icons.js';
import { classifyMove, commitDistance, decideRelease, dragOffset, startAllowed } from '../services/swipe-gesture.js';
export const SWIPE_EXCLUDE_SELECTOR = 'input, textarea, select, [contenteditable], [role=slider], img, .wizard-image, .pipe-table__scroll, .info-page-comparison-wrap, .pz-tabs, .info-sheet-toc__row, [data-no-swipe]';
const HINT_MS = 2500;
const hintTimers = new WeakMap();
function canForward(h) {
    return h.forward().kind !== 'blocked';
}
/** `nav.card-nav`: Back arrow, a status hint, Next arrow. Unavailable arrows stay tappable and explain themselves. */
export function buildCardNav(h) {
    const nav = document.createElement('nav');
    nav.className = 'card-nav';
    nav.setAttribute('aria-label', 'Card navigation');
    const mk = (dir) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `card-nav__btn card-nav__btn--${dir === 'back' ? 'prev' : 'next'}`;
        b.setAttribute('data-dir', dir);
        const label = document.createElement('span');
        label.className = 'card-nav__label';
        label.textContent = dir === 'back' ? 'Back' : 'Next';
        if (dir === 'back')
            b.append(createIcon('chev-left', 'plate-icon'), label);
        else
            b.append(label, createIcon('chev-right', 'plate-icon'));
        return b;
    };
    const prev = mk('back');
    prev.setAttribute('aria-label', 'Back: previous card');
    const next = mk('forward');
    const f = h.forward();
    next.setAttribute('aria-label', f.kind === 'redo' ? `Next: re-apply your answer “${f.label}”` : 'Next: next card');
    const backOk = h.canBack();
    if (!backOk) {
        prev.classList.add('card-nav__btn--off');
        prev.setAttribute('aria-disabled', 'true');
    }
    if (f.kind === 'blocked') {
        next.classList.add('card-nav__btn--off');
        next.setAttribute('aria-disabled', 'true');
    }
    prev.addEventListener('click', () => { if (backOk)
        h.onBack();
    else
        h.onBlocked('back'); });
    next.addEventListener('click', () => { if (f.kind !== 'blocked')
        h.onForward();
    else
        h.onBlocked('forward'); });
    const hint = document.createElement('span');
    hint.className = 'card-nav__hint';
    hint.setAttribute('role', 'status');
    hint.setAttribute('aria-live', 'polite');
    nav.append(prev, hint, next);
    return nav;
}
export function showCardNavHint(nav, text) {
    const hint = nav.querySelector('.card-nav__hint');
    if (!hint)
        return;
    hint.textContent = text;
    const old = hintTimers.get(hint);
    if (old)
        window.clearTimeout(old);
    hintTimers.set(hint, window.setTimeout(() => { hint.textContent = ''; }, HINT_MS));
}
function scrollsHorizontally(from, stop) {
    for (let el = from; el && el !== stop; el = el.parentElement) {
        const ox = getComputedStyle(el).overflowX;
        if ((ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth + 1)
            return true;
    }
    return false;
}
/** Horizontal swipe on the active card: right = back, left = forward. Listeners live on `wrap` and die with it. */
export function attachCardSwipe(wrap, card, h) {
    const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let id = null;
    let sx = 0;
    let sy = 0;
    let lock = 'pending';
    let dx = 0;
    let samples = [];
    let swallowUntil = 0;
    const navBtn = (dir) => wrap.querySelector(`.card-nav__btn[data-dir="${dir}"]`);
    const snapBack = () => {
        card.classList.remove('is-dragging');
        card.classList.add('is-settling');
        card.style.transform = '';
        window.setTimeout(() => card.classList.remove('is-settling'), 180);
        navBtn('back')?.classList.remove('card-nav__btn--armed');
        navBtn('forward')?.classList.remove('card-nav__btn--armed');
    };
    const reset = () => { id = null; lock = 'pending'; dx = 0; samples = []; };
    const allowed = () => (dx > 0 ? h.canBack() : canForward(h));
    wrap.addEventListener('pointerdown', (ev) => {
        if (ev.pointerType !== 'touch' && ev.pointerType !== 'pen')
            return;
        if (id !== null) { // a second pointer aborts
            if (lock === 'horizontal')
                snapBack();
            reset();
            return;
        }
        if (!ev.isPrimary)
            return;
        if (h.suspended())
            return;
        if (!startAllowed(ev.clientX, window.innerWidth))
            return;
        const sel = window.getSelection?.();
        if (sel && !sel.isCollapsed && sel.toString().length > 0)
            return;
        const target = ev.target;
        if (target?.closest(SWIPE_EXCLUDE_SELECTOR))
            return;
        if (scrollsHorizontally(target, wrap))
            return;
        id = ev.pointerId;
        sx = ev.clientX;
        sy = ev.clientY;
        lock = 'pending';
        dx = 0;
        samples = [{ t: ev.timeStamp, x: ev.clientX }];
    });
    wrap.addEventListener('pointermove', (ev) => {
        if (id === null || ev.pointerId !== id)
            return;
        dx = ev.clientX - sx;
        const dy = ev.clientY - sy;
        if (lock === 'pending') {
            lock = classifyMove(dx, dy);
            if (lock === 'vertical') {
                reset();
                return;
            }
            if (lock === 'horizontal') {
                try {
                    wrap.setPointerCapture(ev.pointerId);
                }
                catch { /* pointer already gone */ }
                if (!reduced())
                    card.classList.add('is-dragging');
            }
        }
        if (lock !== 'horizontal')
            return;
        samples.push({ t: ev.timeStamp, x: ev.clientX });
        while (samples.length > 1 && ev.timeStamp - samples[0].t > 100)
            samples.shift();
        if (reduced()) {
            const dir = dx > 0 ? 'back' : 'forward';
            const armed = Math.abs(dx) >= commitDistance(card.offsetWidth);
            navBtn('back')?.classList.toggle('card-nav__btn--armed', armed && dir === 'back');
            navBtn('forward')?.classList.toggle('card-nav__btn--armed', armed && dir === 'forward');
        }
        else {
            card.style.transform = `translateX(${dragOffset(dx, allowed(), false)}px)`;
        }
    });
    wrap.addEventListener('pointerup', (ev) => {
        if (id === null || ev.pointerId !== id)
            return;
        if (lock !== 'horizontal') {
            reset();
            return;
        }
        swallowUntil = Date.now() + 250;
        const first = samples[0];
        const last = samples[samples.length - 1];
        const dt = last.t - first.t;
        const vx = dt > 0 ? (last.x - first.x) / dt : 0;
        const res = decideRelease(dx, vx, card.offsetWidth, { back: h.canBack(), forward: canForward(h) });
        reset();
        snapBack();
        if (res.type === 'go') {
            if (res.dir === 'back')
                h.onBack();
            else
                h.onForward();
        }
        else if (res.type === 'blocked')
            h.onBlocked(res.dir);
    });
    wrap.addEventListener('pointercancel', (ev) => {
        if (id === null || ev.pointerId !== id)
            return;
        if (lock === 'horizontal')
            swallowUntil = Date.now() + 250;
        reset();
        snapBack();
    });
    // A swipe that began on an option button must not select it.
    wrap.addEventListener('click', (ev) => {
        if (Date.now() < swallowUntil) {
            ev.preventDefault();
            ev.stopPropagation();
        }
        swallowUntil = 0; // one click at most
    }, true);
}
