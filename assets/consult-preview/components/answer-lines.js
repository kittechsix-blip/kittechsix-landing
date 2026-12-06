// myMedKitt — the card's main point (.card-answer), set one sentence per line, doses on small plates.
// Runs once at render time. It only WRAPS existing text in spans: textContent is byte-identical before and after
// (checked here; the original children are restored if it ever differs). Anything doubtful stays today's paragraph.
// Weight-based doses (0.1 U/kg/hr) become the same tap-to-calculate button as in More Details, unless the node opted out.
import { WEIGHT_DOSE_SOURCE, makeDoseCalcButton } from './text-renderer.js';
const ABBR = new Set(['i.e', 'e.g', 'vs', 'approx', 'dr', 'no', 'nos', 'min', 'max', 'hr', 'hrs', 'sec', 'wk', 'wks', 'mo', 'yr', 'yrs',
    'etc', 'mr', 'mrs', 'ms', 'st', 'fig', 'figs', 'ref', 'refs', 'incl', 'inc', 'pt', 'pts', 'cf', 'ca', 'al', 'est', 'avg', 'dx', 'rx', 'tx', 'hx', 'sx',
    'mg', 'mcg', 'kg', 'ml', 'dl', 'mm', 'cm', 'am', 'pm', 'vol', 'conc', 'temp', 'resp', 'abd', 'prn', 'qd', 'bid', 'tid', 'qid']);
// IV/IM/SC/PO/SQ are deliberately NOT abbreviations: "... 0.1 U/kg/hr IV. Goal ..." ends a sentence.
const MIN_WORDS = 3;
const MAX_PLATES = 3;
const UNIT = '(?:mcg|mg|g|mL|L|U|units|mEq|mmol|mmHg|J|%)(?:\\/(?:kg|hr|h|min|dL|L|mL|day|d))*|\\/(?:kg|hr|min)(?:\\/(?:kg|hr|min))*';
const NUM = '\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?';
const PLATE_SOURCE = '(?<![\\w.,])(?:[<>\\u2265\\u2264]=?\\s?)?(?:' + NUM + ')(?:\\s?[-\\u2013]\\s?(?:' + NUM + '))?\\s?(?:' + UNIT + ')(?![A-Za-z0-9])';
const LINK_SEL = 'a, button, .dose-calc-link, .body-inline-link, .cite-link, [role="button"], [role="link"]';
const BLOCK_SEL = '[data-step], ol, ul, table, input, button:not(.dose-calc-link), select, textarea';
const isUpper = (c) => c >= 'A' && c <= 'Z';
const wordCount = (s) => (s.trim().match(/\S+/g) || []).length;
/** Offsets (into text) where a new line may start; [] when in doubt. */
function cutsFor(T) {
    const cand = [];
    let depth = 0;
    for (let i = 0; i < T.length; i++) {
        const c = T[i];
        if (c === '(' || c === '[' || c === '{')
            depth++;
        else if (c === ')' || c === ']' || c === '}')
            depth = Math.max(0, depth - 1);
        if (!'.!?'.includes(c) || depth !== 0)
            continue;
        if (T[i + 1] !== ' ' || !isUpper(T[i + 2] || ''))
            continue;
        if (T[i - 1] === ' ' || i === 0)
            continue;
        if (c === '.') {
            const m = /([^\s(\[]+)$/.exec(T.slice(0, i));
            const tok = m ? m[1] : '';
            const bare = tok.replace(/^[^A-Za-z0-9/]+/, '');
            const low = bare.toLowerCase();
            if (/^[A-Z]$/.test(bare))
                continue; // initial: "J. Smith"
            if (/^\d+$/.test(bare))
                continue; // list number: "1. Give"
            if (/[A-Za-z]\.[A-Za-z]/.test(bare))
                continue; // dotted abbreviation: i.e., U.S.
            if (/^q\d+h$/i.test(bare))
                continue; // q6h.
            // a rate unit ("50-70/hr.") ends a sentence; the bare word "hr." / "min." stays an abbreviation
            if (ABBR.has(low) && !/\//.test(bare))
                continue;
        }
        if (/^[A-Z]\./.test(T.slice(i + 2, i + 4)))
            continue; // next word is a lone initial
        cand.push(i + 2);
    }
    if (!cand.length)
        return [];
    // every piece keeps >= MIN_WORDS words: merge short pieces into a neighbour
    const cuts = cand.slice();
    let changed = true;
    while (changed && cuts.length) {
        changed = false;
        const edges = [0, ...cuts, T.length];
        for (let k = 0; k < edges.length - 1; k++) {
            if (wordCount(T.slice(edges[k], edges[k + 1])) < MIN_WORDS) {
                cuts.splice(k === 0 ? 0 : k - 1, 1);
                changed = true;
                break;
            }
        }
    }
    return cuts;
}
const COMPARATOR_END = /[<>\u2265\u2264]=?\s?$/;
const UNIT_TAIL = /^(?:\/(?:kg|hr|h|min|dL|L|mL|day|d)|\/\d+(?:\.\d+)?\s?(?:hrs|hr|h|min|day|d))+(?![A-Za-z0-9])/;
function allMatches(re, T) {
    re.lastIndex = 0;
    const out = [];
    let m;
    while ((m = re.exec(T))) {
        out.push(m);
        if (m[0].length === 0)
            re.lastIndex++;
    }
    return out;
}
/** Weight-dose spans plus the other dose-with-unit spans (non-overlapping with a weight dose).
 *  A weight match right after a comparator (FVC <20 mL/kg) is a threshold: a plain plate that includes the comparator.
 *  A weight match shorter than the plate match over it (0.4g/kg/d) shows the full span; the calculator keeps the weight match. */
function spansOf(T) {
    const plates = allMatches(new RegExp(PLATE_SOURCE, 'g'), T);
    const weight = allMatches(new RegExp(WEIGHT_DOSE_SOURCE, 'g'), T).map((m) => {
        let a = m.index;
        let b = m.index + m[0].length;
        const comp = COMPARATOR_END.exec(T.slice(0, a));
        const threshold = !!comp;
        if (comp)
            a -= comp[0].length;
        const p = plates.find((x) => x.index === a && x.index + x[0].length > b);
        if (p)
            b = p.index + p[0].length;
        const tail = UNIT_TAIL.exec(T.slice(b));
        if (tail)
            b += tail[0].length;
        return { a, b, weight: true, m, threshold };
    });
    const other = plates
        .map((m) => ({ a: m.index, b: m.index + m[0].length, weight: false, m: null }))
        .filter((s) => !weight.some((w) => s.a < w.b && w.a < s.b));
    return { weight, other };
}
function textNodesOf(root) {
    const out = [];
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (w.nextNode())
        out.push(w.currentNode);
    return out;
}
function plateTextNode(node, allowOther, noDoseCalc) {
    const T = node.nodeValue ?? '';
    const { weight, other } = spansOf(T);
    const spans = [...weight, ...(allowOther ? other : [])].sort((x, y) => x.a - y.a);
    if (!spans.length)
        return;
    const frag = document.createDocumentFragment();
    let at = 0;
    for (const s of spans) {
        if (s.a > at)
            frag.append(T.slice(at, s.a));
        const text = T.slice(s.a, s.b);
        let el;
        if (s.weight && s.m && !s.threshold && !noDoseCalc) {
            const unit = s.m[2] === 'U' ? 'units' : s.m[2];
            el = makeDoseCalcButton(text, parseFloat(s.m[1]), unit, s.m[3]);
            // the calculator keeps the parsed weight dose; the visible text is the whole span
            el.className += ' answer-plate answer-plate--calc';
        }
        else {
            el = document.createElement('span');
            el.className = 'answer-plate';
            el.textContent = text;
        }
        frag.append(el);
        at = s.b;
    }
    if (at < T.length)
        frag.append(T.slice(at));
    node.replaceWith(frag);
}
/** A button made by renderBodyText: a threshold becomes a plain plate with its comparator; a cut unit tail ("/d") is taken into the button. */
function plateExistingButton(b) {
    const prev = b.previousSibling;
    const comp = prev && prev.nodeType === Node.TEXT_NODE ? COMPARATOR_END.exec(prev.nodeValue ?? '') : null;
    if (comp && prev) {
        prev.nodeValue = (prev.nodeValue ?? '').slice(0, -comp[0].length);
        const span = document.createElement('span');
        span.className = 'answer-plate';
        span.textContent = comp[0] + (b.textContent ?? '');
        b.replaceWith(span);
        return;
    }
    const next = b.nextSibling;
    const tail = next && next.nodeType === Node.TEXT_NODE ? UNIT_TAIL.exec(next.nodeValue ?? '') : null;
    if (tail && next) {
        next.nodeValue = (next.nodeValue ?? '').slice(tail[0].length);
        b.textContent = (b.textContent ?? '') + tail[0];
        b.setAttribute('aria-label', `Calculate ${b.textContent} dose`);
    }
    b.classList.add('answer-plate', 'answer-plate--calc');
}
/** Split root's children into line spans at the given text offsets; a cut inside a child element aborts (returns false, nothing changed). */
function applyCuts(root, cuts) {
    const kids = Array.from(root.childNodes);
    let pos = 0;
    const starts = kids.map((k) => { const s = pos; pos += (k.textContent ?? '').length; return s; });
    const place = [];
    for (const c of cuts) {
        let idx = -1;
        for (let k = 0; k < kids.length; k++) {
            const len = (kids[k].textContent ?? '').length;
            if (len && starts[k] <= c && c < starts[k] + len) {
                idx = k;
                break;
            }
        }
        if (idx < 0)
            return false;
        const off = c - starts[idx];
        if (off === 0) {
            place.push({ idx, off: -1 });
            continue;
        }
        if (kids[idx].nodeType !== Node.TEXT_NODE)
            return false; // cut would fall inside an inline element
        place.push({ idx, off });
    }
    const lines = [];
    let cur;
    const startLine = () => { cur = document.createElement('span'); cur.className = 'answer-line'; lines.push(cur); };
    startLine();
    const cutAtBoundary = new Set(place.filter((p) => p.off === -1).map((p) => p.idx));
    const cutInText = new Map();
    for (const p of place)
        if (p.off !== -1)
            cutInText.set(p.idx, [...(cutInText.get(p.idx) || []), p.off]);
    kids.forEach((k, i) => {
        if (cutAtBoundary.has(i) && cur.childNodes.length)
            startLine();
        const offs = cutInText.get(i);
        if (offs) {
            const T = k.nodeValue ?? '';
            let at = 0;
            for (const off of offs) {
                cur.append(T.slice(at, off));
                startLine();
                at = off;
            }
            cur.append(T.slice(at));
        }
        else
            cur.append(k);
    });
    root.textContent = '';
    lines.forEach((l) => root.append(l));
    return true;
}
/** Set the card's main point one sentence per line, doses on plates. Text stays byte-identical or nothing changes. */
export function setAnswerLines(answerEl, opts) {
    let unit = answerEl;
    if (answerEl.tagName !== 'P') {
        const els = Array.from(answerEl.children);
        if (els.length !== 1 || els[0].tagName !== 'P' || answerEl.querySelector(BLOCK_SEL))
            return;
        if (Array.from(answerEl.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.nodeValue ?? '').trim()))
            return;
        unit = els[0];
    }
    if (unit.querySelector(BLOCK_SEL + ', img, br'))
        return;
    const before = answerEl.textContent ?? '';
    const originalKids = Array.from(answerEl.childNodes);
    const unitKids = Array.from(unit.childNodes);
    const T = unit.textContent ?? '';
    let cuts = cutsFor(T);
    const { other } = spansOf(T);
    const allowOther = other.length >= 1 && other.length <= MAX_PLATES;
    if (cuts.length && !applyCuts(unit, cuts))
        cuts = [];
    textNodesOf(unit).filter((n) => !n.parentElement?.closest(LINK_SEL)).forEach((n) => plateTextNode(n, allowOther, opts.noDoseCalc));
    // existing weight-dose buttons (body rendered by renderBodyText) wear the plate too
    if (!opts.noDoseCalc)
        unit.querySelectorAll('.dose-calc-link:not(.answer-plate)').forEach(plateExistingButton);
    const lineCount = unit.querySelectorAll(':scope > .answer-line').length;
    if ((answerEl.textContent ?? '') !== before) {
        // safety net: restore the original children
        unit.replaceChildren(...unitKids);
        if (unit !== answerEl)
            answerEl.replaceChildren(...originalKids);
        return;
    }
    if (lineCount > 1)
        answerEl.classList.add('card-answer--lines');
}
