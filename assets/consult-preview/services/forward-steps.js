// myMedKitt — Forward memory for consult card navigation (pure, no DOM).
//
// When a clinician steps back a card, the answer they gave on that card is remembered so the
// Next arrow can re-apply EXACTLY that answer. Redo never guesses: an option step is only
// offered when the stored label still equals the live option label at that index, and an input
// card is never re-submitted silently (the clinician confirms with Continue).
//
// Memory is a stack of steps, newest on top. It is valid only while the top step belongs to the
// card on screen; any other move (a different answer, reset, jump, landing, restore) clears it.
/** Same card, same kind of step; option: same index AND label; input: same set of values. */
export function sameStep(a, b) {
    if (a.nodeId !== b.nodeId || a.kind !== b.kind)
        return false;
    if (a.kind === 'option' && b.kind === 'option') {
        return a.optionIndex === b.optionIndex && a.label === b.label;
    }
    if (a.kind === 'input' && b.kind === 'input') {
        if (a.values.length !== b.values.length)
            return false;
        const x = [...a.values].sort();
        const y = [...b.values].sort();
        return x.every((v, i) => v === y[i]);
    }
    return true;
}
export class ForwardMemory {
    constructor() {
        this.steps = [];
    }
    push(step) {
        this.steps.push(step);
    }
    /** The top step, only when it belongs to the card currently on screen. */
    peek(currentNodeId) {
        const top = this.steps[this.steps.length - 1];
        if (!top || currentNodeId === null || top.nodeId !== currentNodeId)
            return null;
        return top;
    }
    /**
     * A forward move happened. If it is the remembered step, consume it (the rest stays valid);
     * if it differs, the old future is gone. Auto-skipped cards consume their own 'continue' steps.
     * Anything left on top that is not the new current card is stale and cleared.
     */
    recordAdvance(taken, autoSkipped, newCurrentId) {
        const top = this.steps[this.steps.length - 1];
        if (top && sameStep(top, taken))
            this.steps.pop();
        else {
            this.steps = [];
            return;
        }
        for (const id of autoSkipped) {
            const t = this.steps[this.steps.length - 1];
            if (t && t.kind === 'continue' && t.nodeId === id)
                this.steps.pop();
            else {
                this.steps = [];
                return;
            }
        }
        const rest = this.steps[this.steps.length - 1];
        if (rest && rest.nodeId !== newCurrentId)
            this.steps = [];
    }
    clear() {
        this.steps = [];
    }
    get size() {
        return this.steps.length;
    }
}
/** What the Next arrow can do on this card, given the remembered step. */
export function forwardStateFor(node, step, 
/** True for a card the consult never auto-skips because of its safety level: it must be acknowledged with Continue. */
safetyHeld = false) {
    if (!node)
        return { kind: 'blocked', reason: 'end' };
    if (step && step.kind === 'option' && node.options?.[step.optionIndex]?.label === step.label) {
        return { kind: 'redo', optionIndex: step.optionIndex, label: step.label };
    }
    if (node.options && node.options.length > 0)
        return { kind: 'blocked', reason: 'choose' };
    if (node.type === 'input')
        return { kind: 'blocked', reason: 'confirm-input' };
    if (node.type === 'result')
        return { kind: 'blocked', reason: 'end' };
    if (node.next) {
        if (safetyHeld && step?.kind !== 'continue')
            return { kind: 'blocked', reason: 'acknowledge' };
        return { kind: 'continue' };
    }
    return { kind: 'blocked', reason: 'end' };
}
