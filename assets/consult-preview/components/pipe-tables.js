// myMedKitt — Pipe tables drawn as tables
// Consult and info-page text arrives as one <p> per line, so a markdown pipe table shows up as
// paragraphs of "| a | b |" and "|---|---|". drawPipeTables() finds a run of such paragraphs inside
// `root` and, ONLY when it is a well-formed table, MOVES the existing nodes of each cell into a real
// <table> on a milled-umber plate. It never changes text: padding spaces around the pipes are
// trimmed, the separator row is consumed as structure, and bold / links / citation / dose buttons
// are moved (not copied) so they keep working. Anything doubtful is left exactly as drawn today.
const isSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l) && l.includes('-') && l.includes('|');
const isRowP = (el) => !!el && el.nodeType === 1 && el.tagName === 'P' && (el.textContent || '').trim().startsWith('|');
/** Split one <p> into cells (arrays of nodes); null when the paragraph cannot be split safely. */
function splitP(p) {
    const cells = [[]];
    for (const n of Array.from(p.childNodes)) {
        if (n.nodeType === 3) {
            (n.nodeValue || '').split('|').forEach((s, i) => {
                if (i > 0)
                    cells.push([]);
                if (s !== '')
                    cells[cells.length - 1].push(document.createTextNode(s));
            });
        }
        else if (n.nodeType === 1) {
            if ((n.textContent || '').includes('|'))
                return null; // a pipe inside bold/link text: not our structure
            cells[cells.length - 1].push(n);
        }
        else
            return null;
    }
    const blank = (c) => c.every((n) => n.nodeType === 3 && !(n.nodeValue || '').trim());
    if (!blank(cells[0]))
        return null;
    cells.shift();
    if (cells.length && blank(cells[cells.length - 1]))
        cells.pop(); // trailing pipe
    for (const c of cells) {
        const f = c[0];
        const l = c[c.length - 1];
        if (f && f.nodeType === 3)
            f.nodeValue = (f.nodeValue || '').replace(/^\s+/, '');
        if (l && l.nodeType === 3)
            l.nodeValue = (l.nodeValue || '').replace(/\s+$/, '');
        for (let i = c.length - 1; i >= 0; i--)
            if (c[i].nodeType === 3 && c[i].nodeValue === '')
                c.splice(i, 1);
    }
    return cells;
}
const textOf = (c) => c.map((n) => n.textContent || '').join('');
const DATA_RE = /^[<>≥≤~±+\-–−]?\s?\d/;
// a value (number, range, comparator, unit) is data and set in Plex Mono; words stay in the sans
const isData = (t) => /[0-9<>≥≤]/.test(t) && t.length <= 30;
function convert(run) {
    const texts = run.map((p) => (p.textContent || '').trim());
    if (run.length < 3 || !isSep(texts[1]))
        return false;
    if (texts.some((t, i) => i !== 1 && isSep(t)))
        return false;
    const rows = [];
    for (let i = 0; i < run.length; i++) {
        if (i === 1)
            continue;
        const r = splitP(run[i]);
        if (!r)
            return false;
        rows.push(r);
    }
    const cols = rows[0].length;
    if (cols < 2 || !rows.every((r) => r.length === cols))
        return false;
    const wrap = document.createElement('div');
    wrap.className = 'pipe-table';
    wrap.setAttribute('data-pipe-table', '');
    const sc = document.createElement('div');
    sc.className = 'pipe-table__scroll';
    sc.tabIndex = 0;
    sc.setAttribute('role', 'region');
    const table = document.createElement('table');
    table.className = 'pipe-table__table';
    const thead = document.createElement('thead');
    const tbody = document.createElement('tbody');
    const heads = rows[0].map(textOf);
    sc.setAttribute('aria-label', heads.join(', '));
    let numeric = 0;
    let valueCells = 0;
    let longest = 0;
    rows.forEach((cells, ri) => {
        const tr = document.createElement('tr');
        cells.forEach((c, ci) => {
            const el = document.createElement(ri === 0 ? 'th' : 'td');
            if (ri === 0)
                el.scope = 'col';
            else if (ci === 0) {
                const lt = textOf(c);
                el.className = 'pipe-table__lbl' + (!/\s/.test(lt) && lt.length <= 16 ? ' pipe-table__nb' : '');
                el.scope = 'row';
            }
            else {
                const t = textOf(c);
                el.className = isData(t) ? 'pipe-table__d' + (t.length <= 14 ? ' pipe-table__nb' : '') : 'pipe-table__t';
                valueCells++;
                if (DATA_RE.test(t.replace(/^\W+(?=\d)/, '')))
                    numeric++;
            }
            if (ri > 0)
                el.setAttribute('data-h', heads[ci]); // header copy for the stacked layout (attribute only, never text)
            longest = Math.max(longest, textOf(c).length);
            c.forEach((n) => el.appendChild(n));
            tr.appendChild(el);
        });
        (ri === 0 ? thead : tbody).appendChild(tr);
    });
    table.append(thead, tbody);
    sc.appendChild(table);
    wrap.appendChild(sc);
    wrap.dataset.cols = String(cols);
    wrap.dataset.longest = String(longest);
    wrap.dataset.numeric = valueCells && numeric / valueCells >= 0.5 ? '1' : '0';
    run[0].replaceWith(wrap);
    run.slice(1).forEach((p) => p.remove());
    watch(wrap);
    return true;
}
/**
 * Layout rule, re-measured on width change:
 *  1 grid    - fits at the width available (roomy, then dense, then tight for 4+ columns) AND (3 or fewer columns, or no cell over 40 characters)
 *  2 scroll  - otherwise, when most value cells are numbers and no cell is over 80 characters: first column pinned, edge fade
 *  3 stacked - otherwise: each row a small block, row label as its title, then header: value pairs
 */
function layout(wrap) {
    const w = wrap.clientWidth;
    if (!w)
        return;
    const cols = +(wrap.dataset.cols || 0);
    const longest = +(wrap.dataset.longest || 0);
    const sc = wrap.firstElementChild;
    wrap.style.setProperty('--bleed', '0px');
    const r = wrap.getBoundingClientRect();
    // how far the plate may reach sideways: into the padding of its parent, never past a clipping ancestor, 28px from the screen edge
    let lo = 28;
    let hi = innerWidth - 28;
    for (let a = wrap.parentElement; a && a !== document.body; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (cs.overflowX !== 'visible' && a.tagName !== 'DETAILS') {
            const ar = a.getBoundingClientRect();
            lo = Math.max(lo, ar.left + (parseFloat(cs.borderLeftWidth) || 0));
            hi = Math.min(hi, ar.right - (parseFloat(cs.borderRightWidth) || 0));
        }
    }
    wrap.style.setProperty('--bleed', Math.max(0, Math.min(26, Math.floor(Math.min(r.left - lo, hi - r.right)))) + 'px');
    wrap.dataset.mode = 'grid';
    const fit = () => sc.scrollWidth <= sc.clientWidth + 1;
    // density tiers: roomy, then dense (4+ columns), then tight (4+ columns). Type never goes below 12px.
    let fits = false;
    for (const d of cols >= 4 ? ['', 'dense', 'tight'] : ['']) {
        if (d)
            wrap.dataset.dense = d;
        else
            delete wrap.dataset.dense;
        if (cols >= 5 && !d)
            continue;
        if (fit()) {
            fits = true;
            break;
        }
    }
    if (!fits)
        delete wrap.dataset.dense;
    const mode = fits && (cols <= 3 || longest <= 40) ? 'grid' : (wrap.dataset.numeric === '1' && longest <= 80 ? 'scroll' : 'stacked');
    if (mode !== 'grid')
        delete wrap.dataset.dense;
    wrap.dataset.mode = mode;
    edges(wrap);
}
function edges(wrap) {
    const sc = wrap.firstElementChild;
    const max = sc.scrollWidth - sc.clientWidth;
    const l = sc.scrollLeft > 2;
    const r = sc.scrollLeft < max - 2 && max > 2;
    wrap.dataset.edge = l && r ? 'both' : l ? 'left' : r ? 'right' : 'none';
}
const widths = new WeakMap();
let ro = null;
function watch(wrap) {
    if (!ro && typeof ResizeObserver !== 'undefined') {
        // layout() changes --bleed, which resizes the observed plate; running it inside the callback would raise
        // "ResizeObserver loop completed" on window (logged as a JS error), so re-lay out on the next frame instead.
        const pending = new Set();
        ro = new ResizeObserver((es) => es.forEach((e) => {
            const w = e.contentRect.width;
            const el = e.target;
            if (!w || widths.get(el) === w || pending.has(el))
                return;
            widths.set(el, w);
            pending.add(el);
            requestAnimationFrame(() => { pending.delete(el); if (el.isConnected)
                layout(el); });
        }));
    }
    ro?.observe(wrap);
    wrap.firstElementChild.addEventListener('scroll', () => edges(wrap), { passive: true });
}
/** Draw every well-formed pipe table among `root`'s paragraphs as a real table. Idempotent. */
export function drawPipeTables(root) {
    const seen = new Set();
    root.querySelectorAll('p').forEach((p) => {
        if (seen.has(p) || !isRowP(p) || p.closest('[data-pipe-table]'))
            return;
        if (isRowP(p.previousElementSibling))
            return; // not the start of a run
        const run = [];
        let n = p;
        while (isRowP(n)) {
            run.push(n);
            seen.add(n);
            n = n.nextElementSibling;
        }
        convert(run);
    });
}
