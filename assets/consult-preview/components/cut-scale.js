// Cut points as a scale (j02): where a card line types numeric cut-offs with meanings ("PEF >=70% = discharge,
// 50-69% = observe, <50% = admit"), the bands are drawn as one joined strip (<= 4 short bands) or a ladder
// (longer meanings, or a run of 3+ consecutive "cut = meaning" lines) on a milled-umber frame.
// Presentation only: existing text nodes are wrapped in spans, never rewritten. Separators stay in the DOM,
// visually hidden. If textContent would differ by one character the original nodes are put back, and a line
// holding a dose link / input is left exactly as drawn. Layout-free: strip vs ladder is a character estimate.
// Call drawCutScales(card) once the card is fully built (after typeset). Idempotent (data-rsi-j02).
const CMP = '[<>≤≥]=?\\s?';
const NUM = '\\d+(?:\\.\\d+)?';
const UNIT = '(?:%|mmHg|cmH2O|mmol\\/L|mEq\\/L|mg\\/dL|g\\/dL|ng\\/mL|pg\\/mL|\\u00b5g\\/mL|mcg\\/mL|U\\/L|IU\\/L|mOsm\\/kg|mOsm\\/L|mIU\\/L|ms|mm|cm|bpm|points?|pts?|\\u00b0C|\\u00b0F|x ULN|kPa|\\/min|mL\\/min|L\\/min|mg%)';
export const CUT_SRC = `(?:${CMP})?${NUM}(?:\\s?[-–]\\s?(?:${CMP})?${NUM})?\\+?(?:\\s?${UNIT}(?![A-Za-z0-9]))?`;
const CUT = new RegExp(CUT_SRC, 'y');
const SEP = /(?:\s*(?:=|:|→|->|—|–)\s*|\s+-\s+|\s+)/y;
const LETTER = /[A-Za-zÀ-ɏ]/;
const BRACKET = new RegExp(`\\(\\s*(${CUT_SRC})\\s*\\)`, 'y');
const DOSEWORD = /^(?:mg|mcg|g|mL|mEq|units?|U|kg|mol)\b/;
const WEIGHTDOSE = /\d\s*(?:mg|mcg|µg|units?|U|mL|mEq|g)\/kg/;
const HASBAND = /[<>≤≥]|\d\s?[-–]\s?[<>≤≥]?\d|\+$/;
const MAX_LABEL = 60;
// a band's meaning is a classification, not the rest of a sentence about time, dose, counts or sensitivity
const BAD_FIRST = /^(?:min|mins|minutes?|h|hr|hrs|hours?|d|days?|wk|wks|weeks?|mo|months?|yr|yrs|years?|yo|y|sec|secs|seconds?|s|v|of|in|for|after|before|on|to|with|without|per|at|by|and|or|from|until|than|if|when|puffs?|kg|g|mg|mcg|ml|mm|cm|ft|feet|foot|inch|inches|apart|sensitivity|specificity|po|iv|im|sc|x|times|doses?|mmol|meq|bpm|breaths?|beats?|cells?|points?|pts?|units?|mmhg)\b/i;
const BAD_ANY = /\b(?:mortality|sensitiv\w*|specific\w*|sens|success|recover\w*|incidence|complications?|prehospital|overall|annual|prevalence|width|length|peripheral|central|primary|secondary|conj|limbal|start|puffs?|survival|recurrence)\b/i;
const BAD_INSIDE = /[=→]|,\s*\d|\|/;
const BRACKET_WORDS = /^(?:normal|abnormal|mild|moderate|severe|small|medium|large|low|intermediate|high|very high|critical|minimal|minor|major|borderline|trace|marked|elevated|reduced|negative|positive|unlikely|likely|equivocal|probable|improving)$/i;
const goodLabel = (lab) => !BAD_FIRST.test(lab) && !BAD_ANY.test(lab) && !BAD_INSIDE.test(lab.replace(/\([^)]*\)/g, ''));
function ascending(cut) {
    const m = /(\d+(?:\.\d+)?)\s?[-–]\s?(?:[<>≤≥]=?\s?)?(\d+(?:\.\d+)?)/.exec(cut);
    return !m || parseFloat(m[2]) > parseFloat(m[1]);
}
function depthAt(T) {
    const d = new Array(T.length + 1).fill(0);
    let x = 0;
    for (let i = 0; i < T.length; i++) {
        d[i] = x;
        if (T[i] === '(' || T[i] === '[')
            x++;
        else if (T[i] === ')' || T[i] === ']')
            x = Math.max(0, x - 1);
    }
    d[T.length] = x;
    return d;
}
/** cut-first segment starting exactly at p */
function cutAt(T, p, explicit) {
    CUT.lastIndex = p;
    const m = CUT.exec(T);
    if (!m)
        return null;
    if (!HASBAND.test(m[0]))
        return null;
    if (p > 0 && /[A-Za-z0-9.]/.test(T[p - 1]) && !/[<>≤≥]/.test(m[0][0]))
        return null;
    SEP.lastIndex = m.index + m[0].length;
    const s = SEP.exec(T);
    if (!s)
        return null;
    if (explicit && !/[=:→>—–-]/.test(s[0]))
        return null;
    const ls = s.index + s[0].length;
    if (!LETTER.test(T[ls] || ''))
        return null;
    if (DOSEWORD.test(T.slice(ls)))
        return null;
    if (!ascending(m[0]))
        return null;
    if (BAD_FIRST.test(T.slice(ls)))
        return null;
    return { cutStart: p, cutEnd: m.index + m[0].length, sepEnd: ls };
}
/** parse a cut-first scale that begins at s. */
function runFrom(T, s, depth) {
    const segs = [];
    let p = s;
    let tail = null;
    for (;;) {
        const c = cutAt(T, p);
        if (!c)
            return null;
        let end = T.length;
        let dl = null;
        let next = null;
        for (let q = c.sepEnd; q <= T.length; q++) {
            if (q === T.length) {
                end = q;
                break;
            }
            if (depth[q] !== depth[c.sepEnd])
                continue;
            const rest = T.slice(q);
            let m;
            if ((m = /^(?:\s*[,;]\s+|\s+\/\s+|\s+\|\s+|\s+·\s+|\.\s+)/.exec(rest))) {
                const nx = cutAt(T, q + m[0].length);
                if (nx) {
                    end = q;
                    dl = [q, q + m[0].length];
                    next = q + m[0].length;
                    break;
                }
                if (m[0].includes(';')) {
                    end = q;
                    dl = [q, q + m[0].length, 'hide'];
                    break;
                }
                if (m[0].startsWith('.') && T[q - 1] !== ' ') {
                    end = q + 1;
                    dl = [q + 1, q + m[0].length, 'hide'];
                    break;
                }
                continue;
            }
            if ((m = /^\.\s+(?=\S)/.exec(rest)) && T[q - 1] !== ' ') {
                end = q + 1;
                dl = [q + 1, q + m[0].length, 'hide'];
                break;
            }
            if ((m = /^\s+[—–]\s+/.exec(rest))) {
                end = q;
                dl = [q, q + m[0].length, 'show'];
                break;
            }
        }
        if (end <= c.sepEnd)
            return null;
        segs.push({ form: 'cut', cut: [c.cutStart, c.cutEnd], sep: [c.cutEnd, c.sepEnd], label: [c.sepEnd, end] });
        if (next !== null) {
            segs[segs.length - 1].dl = dl;
            p = next;
            continue;
        }
        if (dl)
            tail = dl; // delimiter then tail
        break;
    }
    return { segs, tailDl: tail };
}
function bracketRun(T) {
    const found = [];
    for (let i = 0; i < T.length; i++) {
        if (T[i] !== '(')
            continue;
        BRACKET.lastIndex = i;
        const m = BRACKET.exec(T);
        if (m && HASBAND.test(m[1]))
            found.push({ i, end: i + m[0].length });
    }
    if (found.length < 2)
        return null;
    const segs = [];
    for (const f of found) {
        // label = the 1-3 words right before "(", after the previous boundary
        const before = T.slice(0, f.i);
        const lm = /(?:^|(?:[:;,.]|\s[—–/]|\)|^)\s+|\s)([A-Za-z][A-Za-z-]*(?:\s[A-Za-z][A-Za-z-]*){0,2})\s*$/.exec(before);
        if (!lm)
            return null;
        const lab = lm[1];
        const start = before.lastIndexOf(lab);
        if (start < 0 || !/^\s*$/.test(before.slice(start + lab.length)))
            return null;
        if (lab.split(/\s/).length > 3)
            return null;
        segs.push({ form: 'bracket', label: [start, start + lab.length], gap: [start + lab.length, f.i], cut: [f.i, f.end] });
    }
    // consecutive: between seg k end and seg k+1 label start only a delimiter
    for (let k = 0; k < segs.length - 1; k++) {
        const between = T.slice(segs[k].cut[1], segs[k + 1].label[0]);
        if (!/^(?:\s*[,;]\s+|\s+\/\s+)$/.test(between))
            return segs.slice(0, k + 1).length >= 2 ? finishBracket(T, segs.slice(0, k + 1)) : null;
        segs[k].dl = [segs[k].cut[1], segs[k + 1].label[0]];
    }
    return finishBracket(T, segs);
}
const VOCAB = 'very high|normal|abnormal|mild|moderate|severe|small|medium|large|low|intermediate|high|critical|minimal|minor|major|borderline|trace|marked|elevated|reduced|negative|positive|unlikely|likely|equivocal|probable|improving';
function wordRun(T, depth) {
    const WORDCUT = new RegExp(`(?<![A-Za-z])(${VOCAB})\\s+(${CUT_SRC})(?![A-Za-z0-9])`, 'gi');
    const hits = [];
    let m;
    while ((m = WORDCUT.exec(T))) {
        if (depth[m.index] !== 0 || !HASBAND.test(m[2]) || !ascending(m[2]))
            continue;
        const a = m.index;
        const la = a + m[1].length;
        const cs = a + m[0].length - m[2].length;
        hits.push({ form: 'bracket', label: [a, la], gap: [la, cs], cut: [cs, a + m[0].length] });
    }
    for (let i = 0; i < hits.length; i++) {
        const chain = [hits[i]];
        while (i + 1 < hits.length && /^(?:\s*[,;]\s+|\s+\/\s+|\s+·\s+)$/.test(T.slice(hits[i].cut[1], hits[i + 1].label[0]))) {
            hits[i].dl = [hits[i].cut[1], hits[i + 1].label[0]];
            chain.push(hits[++i]);
        }
        if (chain.length >= 2)
            return finishBracket(T, chain);
    }
    return null;
}
function finishBracket(T, segs) {
    if (segs.length < 2)
        return null;
    const last = segs[segs.length - 1];
    const m = /^[.;,]\s*/.exec(T.slice(last.cut[1]));
    return { segs, tailDl: m ? [last.cut[1], last.cut[1] + m[0].length, 'hide'] : null };
}
/** Find cut-point bands inside one line of text. Ranges are offsets into text; lead + every seg + every dl + tail tile the text exactly. */
export function parseBands(T, opts = {}) {
    const min = opts.min || 2;
    const maxLabel = opts.maxLabel || MAX_LABEL;
    if (!T || T.length > 600)
        return null;
    if (WEIGHTDOSE.test(T))
        return null;
    const depth = depthAt(T);
    let res = null;
    let firstStart = 0;
    // cut-first: leftmost start that gives a valid scale
    for (let s = 0; s < T.length && !res; s++) {
        if (!/[<>≤≥\d]/.test(T[s]))
            continue;
        if (s > 0 && !(/[\s(]/.test(T[s - 1]) || /[<>≤≥]/.test(T[s])))
            continue;
        if (depth[s] !== 0)
            continue;
        const r = runFrom(T, s, depth);
        if (r && r.segs.length >= min) {
            res = r;
            firstStart = s;
        }
    }
    if (!res && min <= 2) {
        const b = bracketRun(T) || wordRun(T, depth);
        if (b) {
            res = b;
            firstStart = b.segs[0].label[0];
        }
    }
    if (!res)
        return null;
    const segs = res.segs;
    if (segs.some((g) => g.label[1] - g.label[0] > maxLabel))
        return null;
    if (/^[-•\s]*\|/.test(T))
        return null;
    if (segs.some((g) => g.form === 'cut' && !goodLabel(T.slice(g.label[0], g.label[1]))))
        return null;
    if (segs.some((g) => g.form === 'bracket' && !BRACKET_WORDS.test(T.slice(g.label[0], g.label[1]))))
        return null;
    if (firstStart > 0 && /[,;/]\s*$/.test(T.slice(0, firstStart)))
        return null;
    if (segs.some((g) => WEIGHTDOSE.test(T.slice(g.label[0], g.label[1]))))
        return null;
    const last = segs[segs.length - 1];
    const lastEnd = last.form === 'cut' ? last.label[1] : last.cut[1];
    let tail = null;
    const tailDl = res.tailDl || null;
    const tailStart = tailDl ? tailDl[1] : lastEnd;
    if (tailStart < T.length)
        tail = [tailStart, T.length];
    return { lead: [0, firstStart], segs, tailDl, tail, textLen: T.length };
}
/** A one-line "cut SEP label" for runs. Text may start with a bullet. */
export function parseRung(T, opts = {}) {
    const maxLabel = opts.maxLabel || 170;
    if (!T || T.length > 400 || WEIGHTDOSE.test(T))
        return null;
    const mkm = /^[•·▪◦-]\s+/.exec(T);
    const mk = mkm ? [0, mkm[0].length] : null;
    const a = mk ? mk[1] : 0;
    const body = T.slice(a);
    // form 2: "Severe (<1%) - meaning"
    const bm = new RegExp(`^(${VOCAB})(?:\\s+risk)?\\s*\\(\\s*(${CUT_SRC})\\s*\\)(\\s*(?:=|:|\\u2192|->|\\u2014|\\u2013)\\s*|\\s+-\\s+)(?=[A-Za-z])`, 'i').exec(body);
    if (bm && HASBAND.test(bm[2]) && ascending(bm[2])) {
        const ce = a + bm[0].length - bm[3].length;
        const lab = T.slice(ce + bm[3].length);
        if (lab.length <= maxLabel && !BAD_ANY.test(lab) && !BAD_FIRST.test(lab))
            return { mk, cut: [a, ce], sep: [ce, ce + bm[3].length], label: [ce + bm[3].length, T.length] };
    }
    const lm = /^((?:[A-Za-z][A-Za-z0-9+/]{0,10}\s)?)/.exec(body);
    let lead = lm ? lm[1].length : 0;
    let c = cutAt(T, a + lead, true);
    if (!c && lead) {
        lead = 0;
        c = cutAt(T, a, true);
    }
    if (!c)
        return null;
    if (c.cutEnd - a > 28)
        return null;
    const label = [c.sepEnd, T.length];
    if (BAD_ANY.test(T.slice(c.sepEnd)))
        return null;
    if (label[1] - label[0] > maxLabel)
        return null;
    if (WEIGHTDOSE.test(T.slice(c.sepEnd)))
        return null;
    return { mk, cut: [a, c.cutEnd], sep: [c.cutEnd, c.sepEnd], label };
}
// ---------------------------------------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------------------------------------
const MARK = 'data-rsi-j02';
const UNIT_SEL = 'p, li, .answer-line';
const SKIP = '.pipe-table, summary, button, .rsi-scale, .safety-banner, .decision-card__options';
const BLOCKY = 'p, li, ul, ol, div, table, .answer-line, h1, h2, h3, h4';
const DOSE = '.dose-calc-link, input, select, textarea, img, svg, table';
const LINKISH = 'a, button, .dose-calc-link, .cite-link, .body-inline-link, [role="button"], [role="link"], .answer-plate';
const STRIP_PX = 282;
const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
const hide = (cls) => cls + ' rsi-hide';
const wordMax = (s) => Math.max(...s.split(/\s+/).map((w) => w.length), 1);
// A boundary may fall inside a text node, or inside a bold/italic/strike span that holds only text (it is split in two).
// An element that j04 typeset (em/del with hidden marker spans) has several children, so no boundary falls inside it;
// a boundary at its edge is fine.
const SPLITTABLE = /^(?:STRONG|EM|B|I|DEL|SPAN)$/;
function splittable(k) {
    if (k.nodeType === Node.TEXT_NODE)
        return true;
    if (k.nodeType !== Node.ELEMENT_NODE)
        return false;
    const el = k;
    return SPLITTABLE.test(el.tagName) && el.childNodes.length === 1 && el.firstChild.nodeType === Node.TEXT_NODE && !el.matches(LINKISH);
}
/** Wrap [a,b) pieces of unit's text in spans. Pieces tile the text exactly. Returns the spans, or null (nothing changed).
 *  dry = true only checks that it can be done. */
function wrapPieces(unit, pieces, dry) {
    const kids0 = Array.from(unit.childNodes);
    let pos = 0;
    const info = kids0.map((k) => { const s = pos; pos += (k.textContent || '').length; return { k, s, e: pos }; });
    const total = pos;
    if (!pieces.length || pieces[0].a !== 0 || pieces[pieces.length - 1].b !== total)
        return null;
    for (let i = 1; i < pieces.length; i++)
        if (pieces[i].a !== pieces[i - 1].b)
            return null;
    for (const p of pieces.slice(1)) {
        const hit = info.find((x) => x.s < p.a && p.a < x.e);
        if (hit && !splittable(hit.k))
            return null;
    }
    if (dry)
        return true;
    for (const p of pieces.slice(1)) {
        let acc = 0;
        let found = null;
        let off = 0;
        for (const k of Array.from(unit.childNodes)) {
            const len = (k.textContent || '').length;
            if (!found && acc < p.a && p.a < acc + len) {
                found = k;
                off = p.a - acc;
            }
            acc += len;
        }
        if (!found)
            continue;
        if (found.nodeType === Node.TEXT_NODE)
            found.splitText(off);
        else {
            const el = found;
            const t = el.firstChild.nodeValue || '';
            const clone = el.cloneNode(false);
            clone.textContent = t.slice(off);
            el.firstChild.nodeValue = t.slice(0, off);
            el.after(clone);
        }
    }
    const kids = Array.from(unit.childNodes);
    const spans = pieces.map((p) => { const s = document.createElement('span'); s.className = p.cls; return s; });
    let at = 0;
    let pi = 0;
    for (const k of kids) {
        const len = (k.textContent || '').length;
        if (len)
            while (pi < pieces.length - 1 && at >= pieces[pi].b)
                pi++;
        spans[pi].appendChild(k);
        at += len;
    }
    unit.replaceChildren(...spans);
    return spans;
}
function drawInline(unit, T, r) {
    const pieces = [];
    const push = (a, b, cls, seg) => { if (b > a)
        pieces.push({ a, b, cls, seg }); };
    const firstSeg = r.segs[0];
    const firstStart = firstSeg.form === 'cut' ? firstSeg.cut[0] : firstSeg.label[0];
    push(0, firstStart, /^[\s\-•·]*$/.test(T.slice(0, firstStart)) ? hide('rsi-lead') : 'rsi-lead');
    r.segs.forEach((g, i) => {
        if (g.form === 'cut') {
            push(g.cut[0], g.cut[1], 'rsi-cut', i);
            push(g.sep[0], g.sep[1], hide('rsi-sep'), i);
            push(g.label[0], g.label[1], 'rsi-lab', i);
        }
        else {
            push(g.label[0], g.label[1], 'rsi-lab', i);
            push(g.gap[0], g.gap[1], hide('rsi-gap'), i);
            push(g.cut[0], g.cut[1], 'rsi-cut', i);
        }
        if (g.dl)
            push(g.dl[0], g.dl[1], hide('rsi-dl'), 'dl');
    });
    const lastSeg = r.segs[r.segs.length - 1];
    let tailStart = lastSeg.form === 'cut' ? lastSeg.label[1] : lastSeg.cut[1];
    if (r.tailDl) {
        if (r.tailDl[2] === 'show')
            tailStart = r.tailDl[0];
        else {
            push(r.tailDl[0], r.tailDl[1], hide('rsi-dl'), 'dl');
            tailStart = r.tailDl[1];
        }
    }
    push(tailStart, T.length, 'rsi-tail');
    // pieces must tile the text; fill any hole as a hidden gap so wrap never drops a character
    const tiled = [];
    let at = 0;
    for (const p of pieces) {
        if (p.a > at)
            tiled.push({ a: at, b: p.a, cls: hide('rsi-gap'), seg: 'dl' });
        tiled.push(p);
        at = p.b;
    }
    if (at < T.length)
        tiled.push({ a: at, b: T.length, cls: 'rsi-tail' });
    const spans = wrapPieces(unit, tiled);
    if (!spans)
        return false;
    const nSeg = r.segs.length;
    const width = (cw) => r.segs.reduce((sum, g) => {
        const cut = T.slice(...g.cut);
        const lab = T.slice(...g.label);
        return sum + Math.max(cut.length * cw + 16, wordMax(lab) * 7.6 + 16);
    }, 0);
    const maxLab = Math.max(...r.segs.map((g) => g.label[1] - g.label[0]));
    const labOk = nSeg <= 4 && (r.segs[0].form === 'cut' ? maxLab <= 26 : true);
    const mode = labOk && width(9.6) <= STRIP_PX ? 'strip' : labOk && width(7.9) <= STRIP_PX ? 'tight' : 'ladder';
    const scale = document.createElement('span');
    scale.className = 'rsi-scale ' + (mode === 'ladder' ? 'rsi-scale--ladder' : 'rsi-scale--strip' + (mode === 'tight' ? ' rsi-scale--tight' : ''));
    const lastSegPiece = tiled.reduce((m, p, i) => (typeof p.seg === 'number' ? i : m), -1);
    const segs = new Map();
    const out = [];
    let scaleIn = false;
    tiled.forEach((p, i) => {
        const el = spans[i];
        if (typeof p.seg === 'number') {
            if (!scaleIn) {
                out.push(scale);
                scaleIn = true;
            }
            if (!segs.has(p.seg)) {
                const seg = document.createElement('span');
                seg.className = 'rsi-seg' + (r.segs[p.seg].form === 'bracket' ? ' rsi-seg--lab-first' : '');
                segs.set(p.seg, seg);
                scale.appendChild(seg);
            }
            segs.get(p.seg).appendChild(el);
        }
        else if (scaleIn && i < lastSegPiece)
            scale.appendChild(el);
        else
            out.push(el);
    });
    unit.replaceChildren(...out);
    unit.setAttribute(MARK, 'scale');
    unit.classList.add('rsi-has-scale');
    return true;
}
function rungPieces(g, len) {
    const pieces = [];
    if (g.mk)
        pieces.push({ a: 0, b: g.mk[1], cls: hide('rsi-mk') });
    pieces.push({ a: g.mk ? g.mk[1] : 0, b: g.cut[1], cls: 'rsi-cut' });
    pieces.push({ a: g.sep[0], b: g.sep[1], cls: hide('rsi-sep') });
    pieces.push({ a: g.label[0], b: len, cls: 'rsi-lab' });
    return pieces.filter((p) => p.b > p.a);
}
/** false (nothing changed) when any line of the run cannot be wrapped cleanly */
function drawRun(run) {
    if (!run.every(({ unit, T, g }) => wrapPieces(unit, rungPieces(g, T.length), true)))
        return false;
    const first = run[0].unit;
    const wrap = document.createElement('div');
    wrap.className = 'rsi-scale rsi-scale--ladder rsi-scale--run';
    first.parentNode.insertBefore(wrap, first);
    for (const { unit, T, g } of run) {
        wrapPieces(unit, rungPieces(g, T.length));
        unit.classList.add('rsi-rung');
        unit.setAttribute(MARK, 'rung');
        wrap.appendChild(unit);
    }
    return true;
}
const isLeaf = (el) => !el.querySelector(BLOCKY);
/** Draw every cut-point scale inside card. Idempotent. Returns counts (for tests and the corpus check). */
export function scanCutScales(card) {
    const stat = { inline: 0, run: 0, rungs: 0, declined: 0, short: 0 };
    const units = Array.from(card.querySelectorAll(UNIT_SEL))
        .filter((u) => isLeaf(u) && !u.closest(SKIP) && !u.hasAttribute(MARK));
    const cand = new Map();
    for (const u of units) {
        if (u.closest('.rsi-scale') || u.closest('.pipe-table') || u.closest('.safety-banner'))
            continue;
        const T = u.textContent || '';
        if (!T.trim())
            continue;
        if (u.querySelector(DOSE))
            continue;
        const r = parseBands(T);
        if (r) {
            const before = norm(u.textContent);
            const snap = Array.from(u.childNodes).map((k) => k.cloneNode(true)); // taken before anything is split or moved
            let ok = false;
            let threw = false;
            try {
                ok = drawInline(u, T, r);
            }
            catch {
                threw = true;
            }
            if (!ok || norm(u.textContent) !== before || u.textContent !== T) {
                if (threw || ok) {
                    u.replaceChildren(...snap);
                    u.removeAttribute(MARK);
                    u.classList.remove('rsi-has-scale');
                }
                stat.declined++;
            }
            else
                stat.inline++;
            continue;
        }
        const g = u.tagName === 'P' || u.tagName === 'LI' ? parseRung(T) : null;
        if (g)
            cand.set(u, { unit: u, T, g });
    }
    // runs: 3+ consecutive siblings that each parse as one "cut, separator, label" line
    const done = new Set();
    for (const [u] of cand) {
        if (done.has(u) || !u.parentNode)
            continue;
        const run = [];
        let start = u;
        let prev = u.previousElementSibling;
        while (prev && cand.has(prev)) {
            start = prev;
            prev = prev.previousElementSibling;
        }
        for (let e = start; e && cand.has(e); e = e.nextElementSibling) {
            run.push(cand.get(e));
            done.add(e);
        }
        if (run.length < 3) {
            stat.short++;
            continue;
        }
        const snap = run.map((x) => x.unit.textContent);
        const orig = run.map((x) => Array.from(x.unit.childNodes).map((k) => k.cloneNode(true))); // before any split
        let drawn = false;
        try {
            drawn = drawRun(run);
        }
        catch {
            drawn = false;
        }
        if (drawn && run.every((x, i) => x.unit.textContent === snap[i])) {
            stat.run++;
            stat.rungs += run.length;
            continue;
        }
        stat.declined++;
        // put the original nodes back and the lines back where they were (also after a throw midway)
        const prevEl = run[0].unit.previousElementSibling;
        const wrap = run[0].unit.closest('.rsi-scale--run') ?? (prevEl?.classList.contains('rsi-scale--run') ? prevEl : null);
        run.forEach((x, i) => {
            if (wrap)
                x.unit.replaceChildren(...orig[i]);
            x.unit.classList.remove('rsi-rung');
            x.unit.removeAttribute(MARK);
            if (wrap)
                wrap.before(x.unit);
        });
        wrap?.remove();
    }
    return stat;
}
export function drawCutScales(card) {
    scanCutScales(card);
}
