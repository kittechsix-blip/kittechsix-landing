// Card typeset (j04): consult text typed as markup ("- " / "* " bullets, "---", "> ", "#", "*italic*", "~~strike~~", "- [ ]")
// is drawn with the app's own More Details look. No character is removed: marker characters are wrapped in a visually
// hidden span (.ts-sr, or the app's own .chap-mk) and stay in the DOM, so textContent is unchanged. Anything doubtful is
// left exactly as drawn. Each container is processed once (data-ts).
import { markChapters } from './detail-chapters.js';
const SKIP_TEXT = 'a, button, .chap-mk, .ts-sr, .answer-plate, .dose-calc-link, .pipe-table, em[data-ts-kind], del[data-ts-kind], script, style';
const sr = (text) => {
    const s = document.createElement('span');
    s.className = 'ts-sr';
    s.setAttribute('aria-hidden', 'true');
    s.textContent = text;
    return s;
};
const txt = (s) => document.createTextNode(s);
/** Replace the first text node of p by [sr(marker)] + rest. */
function hideLead(p, len) {
    const t = p.firstChild;
    const v = t.nodeValue ?? '';
    const frag = document.createDocumentFragment();
    frag.append(sr(v.slice(0, len)));
    if (v.length > len)
        frag.append(txt(v.slice(len)));
    p.replaceChild(frag, t);
}
/** "- " / "* " / "• " bullet: the app's own square marker (.chap-mk) and hanging indent (.chap-li). "[ ] " after it is hidden, never a checkbox. */
function bulletize(p) {
    const t = p.firstChild;
    if (!t || t.nodeType !== 3)
        return false;
    const v = t.nodeValue || '';
    const m = /^(•|-|\*)\s+/.exec(v);
    if (!m)
        return false;
    if ((p.textContent || '').length <= m[0].length)
        return false;
    const kind = m[1] === '•' ? 'dot' : m[1] === '-' ? 'dash' : 'star';
    const mk = document.createElement('span');
    mk.className = 'chap-mk';
    mk.setAttribute('aria-hidden', 'true');
    mk.appendChild(txt(m[0]));
    const frag = document.createDocumentFragment();
    frag.append(mk);
    let rest = v.slice(m[0].length);
    let chk = false;
    const c = /^\[ \]\s+/.exec(rest);
    if (c) {
        frag.append(sr(c[0]));
        rest = rest.slice(c[0].length);
        chk = true;
    }
    if (rest)
        frag.append(txt(rest));
    p.replaceChild(frag, t);
    p.classList.add('chap-li');
    p.dataset.tsKind = chk ? 'chk' : kind;
    return true;
}
/** A bullet the app already drew (.chap-li from markChapters): only the "[ ] " after its marker is left to hide. */
function finishAppBullet(p) {
    const mk = p.firstElementChild;
    if (!mk || !mk.classList.contains('chap-mk') || p.dataset.tsKind)
        return;
    const n = mk.nextSibling;
    if (n && n.nodeType === 3) {
        const val = n.nodeValue || '';
        const c = /^\[ \]\s+/.exec(val);
        if (c) {
            const frag = document.createDocumentFragment();
            frag.append(sr(c[0]));
            if (val.length > c[0].length)
                frag.append(txt(val.slice(c[0].length)));
            p.replaceChild(frag, n);
            p.dataset.tsKind = 'chk';
        }
    }
}
const COMPARATOR_WORDS = /^(ULN|LLN|baseline|normal|upper|lower|limit)\b/i;
const CRIT = /[\u{1F6A8}\u{1F6D1}⛔]|\bCONTRAINDICATED\b|\bSTOP\b/u;
const WARN = /⚠|\bDO NOT\b|\bBEFORE YOU\b|\bWARNING\b|\bCAUTION\b/;
function blockP(p, ctx) {
    if (ctx.onlyBullets) {
        if (!p.dataset.tsKind && !p.querySelector(':scope > .answer-line'))
            bulletize(p);
        return;
    }
    const t = p.firstChild;
    const whole = (p.textContent || '').trim();
    // already drawn by the app's result body (hanging "•"): same square marker as every other bullet
    if (p.classList.contains('result-bullet-line')) {
        const g = p.querySelector(':scope > .result-bullet');
        if (g) {
            g.className = 'chap-mk';
            g.setAttribute('aria-hidden', 'true');
            p.classList.remove('result-bullet-line');
            p.classList.add('chap-li');
            p.dataset.tsKind = 'dot';
        }
        return;
    }
    if (p.classList.contains('chap-li')) {
        finishAppBullet(p);
        return;
    }
    if (p.hasAttribute('data-step') || p.dataset.tsKind || p.closest('.pipe-table'))
        return;
    if (p.querySelector(':scope > .answer-line'))
        return;
    if (!t || t.nodeType !== 3)
        return;
    const v = t.nodeValue || '';
    // horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(whole) && p.childNodes.length === 1) {
        hideLead(p, v.length);
        p.classList.add('ts-hr');
        p.dataset.tsKind = 'hr';
        return;
    }
    // heading
    const h = /^(#{1,6})\s+/.exec(v);
    if (h) {
        const after = whole.slice(h[0].length);
        const ok = after.length <= 140 && (h[1].length > 1 ? /^[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(after) : /^[\p{Lu}\p{Extended_Pictographic}]/u.test(after));
        if (!ok)
            return;
        hideLead(p, h[0].length);
        p.classList.add(ctx.prevHead ? 'chap-h2' : 'chap-h');
        p.dataset.tsKind = 'head';
        ctx.prevHead = true;
        return;
    }
    // callout
    const q = /^>\s+/.exec(v);
    if (q) {
        const after = whole.slice(q[0].length);
        const ok = /^[\p{L}\p{Extended_Pictographic}"“]/u.test(after) && !COMPARATOR_WORDS.test(after);
        if (!ok || ctx.noCallout)
            return;
        hideLead(p, q[0].length);
        const tone = CRIT.test(after) ? 'crit' : WARN.test(after) ? 'warn' : 'plain';
        p.classList.add('ts-q', 'ts-q--' + tone);
        p.dataset.tsKind = 'quote';
        return;
    }
    // checked box: not ours to hide, leave as typed
    if (/^(•|-|\*)\s+\[[xX]\]/.test(v))
        return;
    if (bulletize(p)) {
        ctx.prevHead = false;
        return;
    }
}
/** *italic* and ~~strike~~ inside a text node, markers wrapped in .ts-sr (kept in the DOM). */
const STRIKE = /~~(?=\S)([^~\n]+?)(?<=\S)~~/g;
const ITALIC = /(?<![*\w])\*(?=[\p{L}\p{N}]|[(\["“'][\p{L}\p{N}])([^*\n]{1,100}?)(?<=[^\s*(\[{\/=+\-])\*(?![*\w])/gu;
function inlineNode(node) {
    const v = node.nodeValue || '';
    if (!v.includes('*') && !v.includes('~~'))
        return;
    const hits = [];
    for (const m of v.matchAll(STRIKE))
        hits.push({ i: m.index ?? 0, len: m[0].length, inner: m[1], tag: 'del', mk: '~~', kind: 'strike' });
    for (const m of v.matchAll(ITALIC)) {
        const mi = m.index ?? 0;
        if (hits.some((h) => mi < h.i + h.len && h.i < mi + m[0].length))
            continue;
        hits.push({ i: mi, len: m[0].length, inner: m[1], tag: 'em', mk: '*', kind: 'italic' });
    }
    if (!hits.length)
        return;
    hits.sort((a, b) => a.i - b.i);
    const frag = document.createDocumentFragment();
    let at = 0;
    for (const h of hits) {
        if (h.i > at)
            frag.append(txt(v.slice(at, h.i)));
        const el = document.createElement(h.tag);
        el.dataset.tsKind = h.kind;
        el.append(sr(h.mk), txt(h.inner), sr(h.mk));
        frag.append(el);
        at = h.i + h.len;
    }
    if (at < v.length)
        frag.append(txt(v.slice(at)));
    node.replaceWith(frag);
}
function inlinePass(root) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (w.nextNode()) {
        const n = w.currentNode;
        if (n.parentElement && !n.parentElement.closest(SKIP_TEXT))
            nodes.push(n);
    }
    nodes.forEach(inlineNode);
}
/** Italic / strike pass only (summary line, treatment monitoring, drug notes). */
export function typesetInline(root) {
    if (root.hasAttribute('data-ts'))
        return;
    root.setAttribute('data-ts', '');
    inlinePass(root);
}
/** Block typeset for a card body / More Details / recommendation, then the inline pass. Call after the container is fully built. */
export function typesetBlock(c) {
    if (c.hasAttribute('data-ts'))
        return;
    c.setAttribute('data-ts', '');
    const accordion = c.classList.contains('card-accordion__content');
    const result = !!c.closest('.decision-card--result');
    const ctx = { prevHead: false, noCallout: false, onlyBullets: c.classList.contains('result-recommendation') };
    for (const p of Array.from(c.children)) {
        if (p.tagName !== 'P') {
            ctx.prevHead = false;
            continue;
        }
        blockP(p, ctx);
        if (!p.classList.contains('chap-h') && !p.classList.contains('chap-h2'))
            ctx.prevHead = false;
    }
    // a run of consecutive ">" lines is ONE plate: one tone (the strongest any line earns), first line is the head
    const ps = Array.from(c.children);
    const RANK = ['plain', 'warn', 'crit'];
    const toneOf = (x) => RANK.find((t) => x.classList.contains('ts-q--' + t));
    for (let i = 0; i < ps.length; i++) {
        if (!ps[i].classList.contains('ts-q'))
            continue;
        let j = i;
        while (j + 1 < ps.length && ps[j + 1].classList.contains('ts-q'))
            j++;
        if (j > i) {
            const top = RANK[Math.max(...ps.slice(i, j + 1).map((x) => RANK.indexOf(toneOf(x))))];
            ps.slice(i, j + 1).forEach((x, k) => {
                RANK.forEach((t) => x.classList.remove('ts-q--' + t));
                x.classList.add('ts-q--' + top);
                if (k > 0)
                    x.classList.add('ts-q--next');
                if (k < j - i)
                    x.classList.add('ts-q--more');
            });
        }
        i = j;
    }
    // question / info card bodies get the same bold-heading and "Label:" typesetting More Details has
    if (!accordion && !result && !c.querySelector(':scope > p > .answer-line') && c.children.length > 1 && !c.hasAttribute('data-chapters')) {
        try {
            markChapters(c);
        }
        catch { /* leave as today */ }
    }
    inlinePass(c);
}
