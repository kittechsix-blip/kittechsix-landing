// Typesets the "More Details" accordion body: bold whole-line headings become chapter headings, bullets get a hanging marker,
// "Label: value" lines get a label rule. Adds classes (and one aria-hidden marker span); text content is unchanged.
const SMALL = new Set(['and', 'or', 'vs', 'of', 'the', 'in', 'for', 'to', 'a', 'an', 'with', 'on', 'by', 'at', 'as', 'is', 'not', 'no', 'if', 'per', '&', '-', '—', '–', '/', 'after', 'before', 'from', 'than', 'into', 'when', 'without']);
export function titleish(t) {
    const words = t.split(/\s+/).filter(Boolean);
    if (!words.length || words.length > 9)
        return false;
    if (/^step\s+\d+/i.test(t) || /^\d+[.)]\s/.test(t))
        return true;
    const letters = t.replace(/[^A-Za-z]/g, '');
    if (letters.length >= 3 && letters === letters.toUpperCase())
        return true;
    return words.every((w) => /^[^a-z]/.test(w.replace(/^[("'“]+/, '')) || SMALL.has(w.toLowerCase()) || /^[^A-Za-z]/.test(w));
}
export function chapterKind(x) {
    const { label } = x;
    if (x.wholeLine) {
        if (x.labelHasChildren)
            return null;
        if (x.isFirstLine && label.length > 48)
            return null;
        if (/:$/.test(label))
            return label.length <= 90 ? 'h' : null;
        if (label.length <= 48 && !/[.?!;]/.test(label.replace(/^\d+\./, '')) && titleish(label))
            return 'h';
        return null;
    }
    return /:$/.test(label) && label.length <= 60 ? 'kv' : null;
}
const isCite = (n) => n.nodeType === 1 && n.tagName === 'BUTTON' && n.classList.contains('cite-link');
function classify(p) {
    const kids = [...p.childNodes].filter((n) => !(n.nodeType === 3 && !(n.nodeValue ?? '').trim()));
    const first = kids[0];
    if (!first || first.nodeType !== 1 || first.tagName !== 'STRONG')
        return null;
    return chapterKind({
        label: (first.textContent ?? '').trim(),
        labelHasChildren: first.children.length > 0,
        wholeLine: kids.slice(1).every(isCite),
        isFirstLine: p === p.parentElement?.firstElementChild,
    });
}
function bullet(p) {
    const t = p.firstChild;
    if (!t || t.nodeType !== 3 || !/^(•|-)\s/.test(t.nodeValue ?? ''))
        return false;
    t.splitText(2);
    const mk = document.createElement('span');
    mk.className = 'chap-mk';
    mk.setAttribute('aria-hidden', 'true');
    p.insertBefore(mk, t);
    mk.appendChild(t);
    return true;
}
export function markChapters(content) {
    if (content.hasAttribute('data-chapters'))
        return;
    content.setAttribute('data-chapters', '');
    let prevH = false;
    [...content.children].forEach((el) => {
        const p = el;
        if (p.tagName !== 'P' || p.hasAttribute('data-step')) {
            prevH = false;
            return;
        }
        if (bullet(p)) {
            p.classList.add('chap-li');
            prevH = false;
            return;
        }
        const c = classify(p);
        if (c === 'h') {
            p.classList.add(prevH ? 'chap-h2' : 'chap-h');
            prevH = true;
            return;
        }
        if (c === 'kv')
            p.classList.add('chap-kv');
        prevH = false;
    });
}
