// Numbered step rail: pure run detection + DOM marking (kept free of app imports so node tests can load it).
const STEP_LEAD = /^(\s*)(\d{1,2})\.(?=\s)/;
/** Given each paragraph's leading step number (null = none), return runs of indexes that are 1,2,3... (length >= 3).
 *  A paragraph leading with 1 restarts a run. `loose` is each paragraph's number read from its text (also when it starts
 *  bold, e.g. "**4. X**"); a run whose list carries on later (the next number appears before the next "1.") is dropped,
 *  so a list split by sub-lines is never drawn as a shorter list. */
export function stepRunIndexes(leads, loose = leads) {
    const runs = [];
    let run = [];
    const flush = () => { if (run.length >= 3)
        runs.push(run); run = []; };
    leads.forEach((n, i) => {
        if (n !== null && n === run.length + 1)
            run.push(i);
        else {
            flush();
            if (n === 1)
                run = [i];
        }
    });
    flush();
    return runs.filter((r) => {
        for (let j = r[r.length - 1] + 1; j < loose.length; j++) {
            if (loose[j] === 1)
                break;
            if (loose[j] === r.length + 1)
                return false;
        }
        return true;
    });
}
const LOOSE_LEAD = /^\s*(?:\*\*)?\s*(\d{1,2})\.\s/;
function looseLeadOf(p) {
    const m = LOOSE_LEAD.exec(p.textContent ?? '');
    return m ? +m[1] : null;
}
function leadOf(p) {
    const t = p.firstChild;
    if (!t || t.nodeType !== 3)
        return null;
    const m = STEP_LEAD.exec(t.nodeValue ?? '');
    return m ? +m[2] : null;
}
/** Draw runs of "1." "2." "3." paragraphs as a numbered rail. textContent of each paragraph is unchanged. */
export function markStepRuns(paragraphs) {
    for (const run of stepRunIndexes(paragraphs.map(leadOf), paragraphs.map(looseLeadOf))) {
        run.forEach((idx, k) => {
            const p = paragraphs[idx];
            const t = p.firstChild;
            const value = t.nodeValue ?? '';
            const m = STEP_LEAD.exec(value);
            const n = document.createElement('span');
            n.className = 'step-rail__n';
            n.textContent = m[2];
            const dot = document.createElement('span');
            dot.className = 'step-rail__dot';
            dot.textContent = '.';
            const rest = document.createTextNode(value.slice(m[0].length));
            p.removeChild(t);
            const anchor = p.firstChild;
            const parts = [];
            if (m[1])
                parts.push(document.createTextNode(m[1]));
            parts.push(n, dot, rest);
            for (const x of parts)
                p.insertBefore(x, anchor);
            p.setAttribute('data-step', '');
            if (k === run.length - 1)
                p.setAttribute('data-step-last', '');
        });
    }
}
