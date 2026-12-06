// myMedKitt — Swipe and key rules for card navigation (pure, no DOM).
//
// Thresholds and decisions for a horizontal swipe on the active consult card
// (right = back, left = forward) and for the ArrowLeft / ArrowRight keys. The DOM wiring
// lives in components/card-nav.ts; everything testable lives here.
export const SWIPE = {
    LOCK_PX: 10, H_RATIO: 1.5, EDGE_PX: 24, MIN_PX: 72, MAX_PX: 120, FRAC: 0.25,
    FLICK_PX: 40, FLICK_V: 0.45, DRAG_K: 0.5, DRAG_MAX: 80, BAND_K: 0.15, BAND_MAX: 20,
};
/** False within EDGE_PX of either screen edge (those belong to the OS back gesture). */
export function startAllowed(x, viewportWidth) {
    return x >= SWIPE.EDGE_PX && x <= viewportWidth - SWIPE.EDGE_PX;
}
export function classifyMove(dx, dy) {
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (Math.max(ax, ay) < SWIPE.LOCK_PX)
        return 'pending';
    if (ax > SWIPE.H_RATIO * ay)
        return 'horizontal';
    if (ay >= ax)
        return 'vertical';
    return 'pending';
}
export function commitDistance(cardWidth) {
    return Math.min(Math.max(SWIPE.MIN_PX, SWIPE.FRAC * cardWidth), SWIPE.MAX_PX);
}
/** dx > 0 = swipe right = back; dx < 0 = swipe left = forward. */
export function decideRelease(dx, vx, cardWidth, can) {
    if (dx === 0)
        return { type: 'none' };
    const far = Math.abs(dx) >= commitDistance(cardWidth);
    const flick = Math.abs(dx) >= SWIPE.FLICK_PX && Math.abs(vx) >= SWIPE.FLICK_V && Math.sign(vx) === Math.sign(dx);
    if (!far && !flick)
        return { type: 'none' };
    const dir = dx > 0 ? 'back' : 'forward';
    return can[dir] ? { type: 'go', dir } : { type: 'blocked', dir };
}
/** Horizontal card offset while dragging: a long pull when allowed, a short rubber band when not. */
export function dragOffset(dx, allowed, reducedMotion) {
    if (reducedMotion)
        return 0;
    const sign = dx < 0 ? -1 : 1;
    const a = Math.abs(dx);
    return allowed
        ? sign * Math.min(SWIPE.DRAG_K * a, SWIPE.DRAG_MAX)
        : sign * Math.min(SWIPE.BAND_K * a, SWIPE.BAND_MAX);
}
export function cardKeyAction(ev, ctx) {
    if (ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.repeat || ev.defaultPrevented)
        return null;
    if (ctx.editableTarget || ctx.overlayOpen || !ctx.onConsultCard)
        return null;
    if (ev.key === 'ArrowLeft')
        return 'back';
    if (ev.key === 'ArrowRight')
        return 'forward';
    return null;
}
