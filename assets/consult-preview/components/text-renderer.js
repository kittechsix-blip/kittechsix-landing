// myMedKitt — Shared Text Rendering Utilities
// Extracted from tree-wizard.ts. Renders body text with markdown links, bold, and line breaks.
import { showInfoModal } from './info-page.js';
import { showDrugModal, buildWeightCalcPanel } from './drug-store.js';
import { router } from '../services/router.js';
import { markStepRuns } from './step-rail.js';
import { drawPipeTables } from './pipe-tables.js';
import { lightCitation } from './reference-table.js';
/** Append text to a parent element, converting **bold** markers to <strong> elements. */
export function appendBoldAware(parent, text) {
    const boldPattern = /\*\*(.+?)\*\*/g;
    let lastIndex = 0;
    let match;
    while ((match = boldPattern.exec(text)) !== null) {
        if (match.index > lastIndex) {
            parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
        }
        const strong = document.createElement('strong');
        strong.textContent = match[1];
        parent.appendChild(strong);
        lastIndex = match.index + match[0].length;
    }
    if (lastIndex < text.length) {
        parent.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
    else if (lastIndex === 0) {
        parent.appendChild(document.createTextNode(text));
    }
}
/** Weight-dose token: number[-range] unit/kg[/day|hr|h|min|dose]. Capture groups: 1 = number, 2 = unit, 3 = time suffix.
 *  Shared by the inline renderer here and by the answer line (answer-lines.ts) so both find the same doses. */
export const WEIGHT_DOSE_SOURCE = '(\\d+\\.?\\d*(?:\\s*[-\u2013]\\s*\\d+\\.?\\d*)?)\\s*(mg|mcg|units?|U|mL|mEq|g)\\/kg(?:\\/(day|hr?|min|dose))?';
/** The tap-to-calculate weight-dose button (class dose-calc-link). `doseText` is the visible text, e.g. "0.1 U/kg/hr". */
export function makeDoseCalcButton(doseText, dosePerKg, unit, timeSuffix) {
    const btn = document.createElement('button');
    btn.className = 'dose-calc-link';
    btn.textContent = doseText;
    btn.setAttribute('aria-label', `Calculate ${doseText} dose`);
    btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        showInlineDoseCalc(btn, dosePerKg, unit === 'U' ? 'units' : unit, timeSuffix);
    });
    return btn;
}
/** Render body text with line breaks preserved. Supports [text](#/info/id), [text](#/drug/id),
 *  [text](#/calculator/id), [text](#/tree/id), [text](https://url) links, and [N] citation refs. */
export function renderBodyText(container, text, opts = {}) {
    // noDoseCalc (src/data/dose-calc-optout.ts): leave "<n> mg/kg" as plain text instead of the weight-calculator button
    const prev = suppressDoseCalc;
    suppressDoseCalc = !!opts.noDoseCalc;
    try {
        const lines = text.split('\n');
        const made = [];
        for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed)
                continue;
            const p = document.createElement('p');
            renderLineWithLinksAndCitations(p, trimmed);
            container.appendChild(p);
            made.push(p);
        }
        markStepRuns(made);
        drawPipeTables(container);
    }
    finally {
        suppressDoseCalc = prev;
    }
}
let suppressDoseCalc = false;
/** Parse a single line for markdown links [text](url), citation refs [N], and weight-dose patterns (e.g. 0.5 mg/kg/hr). */
function renderLineWithLinksAndCitations(container, line) {
    // Four-way combined pattern (in priority order — leftmost-longest wins per JS regex semantics):
    //   1) Bold span:        **inner**                                → groups 1
    //   2) Markdown links:   [text](url)                              → groups 2,3
    //   3) Citation refs:    [N] or [N,N,N]                           → groups 4,5
    //   4) Weight-dose:      optional ** + number unit/kg/time + **   → groups 6,7,8,9,10
    // Bold span comes first so **[Drug](#/drug/x)** is captured as a single bold token,
    // then its inner content is recursively rendered (preserving inline links/citations).
    const combinedPattern = new RegExp('\\*\\*([\\s\\S]+?)\\*\\*|\\[([^\\]]+)\\]\\(([^)]+)\\)|(\\[(\\d+(?:\\s*,\\s*\\d+)*)\\])|(\\*\\*)?' + WEIGHT_DOSE_SOURCE + '(\\*\\*)?', 'g');
    let lastIndex = 0;
    let match;
    while ((match = combinedPattern.exec(line)) !== null) {
        // Text before match
        if (match.index > lastIndex) {
            appendBoldAware(container, line.slice(lastIndex, match.index));
        }
        if (match[1] !== undefined) {
            // Bold span: **inner** — render inner recursively into a <strong> so any
            // markdown links, citation refs, or dose patterns inside still work.
            const inner = match[1];
            const strong = document.createElement('strong');
            // Guard: only recurse if inner contains tokens we'd parse. Otherwise just set text.
            if (/\[|\*\*|\d/.test(inner)) {
                renderLineWithLinksAndCitations(strong, inner);
            }
            else {
                strong.textContent = inner;
            }
            container.appendChild(strong);
        }
        else if (match[2] !== undefined && match[3] !== undefined) {
            // Markdown link: [text](url)
            const linkLabel = match[2];
            const linkUrl = match[3];
            if (linkUrl.startsWith('http://') || linkUrl.startsWith('https://')) {
                const link = document.createElement('a');
                link.className = 'body-inline-link';
                link.href = linkUrl;
                link.textContent = linkLabel;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                container.appendChild(link);
            }
            else {
                const parts = linkUrl.replace(/^#\//, '').split('/');
                const linkType = parts[0];
                const linkId = parts.slice(1).join('/');
                const link = document.createElement('button');
                link.className = 'body-inline-link';
                link.textContent = linkLabel;
                link.setAttribute('data-link-type', linkType);
                link.setAttribute('data-link-id', linkId);
                container.appendChild(link);
            }
        }
        else if (match[5] !== undefined) {
            // Citation ref: [N] or [N,N,N], one tappable button per number
            for (const num of match[5].split(/\s*,\s*/)) {
                const btn = document.createElement('button');
                btn.className = 'cite-link';
                btn.textContent = `[${num}]`;
                btn.addEventListener('click', () => scrollToCardCitation(num));
                container.appendChild(btn);
            }
        }
        else if (match[7] !== undefined) {
            // Weight-dose pattern: e.g. "0.5 mg/kg/hr", "**0.1 U/kg/hr**"
            const doseText = match[0].replace(/\*\*/g, '');
            const boldOpen = match[6];
            const boldClose = match[10];
            if (suppressDoseCalc) {
                // opted-out node: same visible text, no calculator
                if (boldOpen && boldClose) {
                    const strong = document.createElement('strong');
                    strong.textContent = doseText;
                    container.appendChild(strong);
                }
                else
                    container.appendChild(document.createTextNode(doseText));
                lastIndex = match.index + match[0].length;
                continue;
            }
            // Parse dose value and unit from the match for pre-filling the calculator
            const dosePerKg = parseFloat(match[7]);
            const unit = match[8] === 'U' ? 'units' : match[8]; // normalize U → units
            const timeSuffix = match[9]; // day, hr, h, min, dose — or undefined
            const btn = makeDoseCalcButton(doseText, dosePerKg, unit, timeSuffix);
            if (boldOpen && boldClose) {
                const strong = document.createElement('strong');
                strong.appendChild(btn);
                container.appendChild(strong);
            }
            else {
                container.appendChild(btn);
            }
        }
        lastIndex = match.index + match[0].length;
    }
    // Remaining text (or entire line if no matches)
    if (lastIndex < line.length) {
        appendBoldAware(container, line.slice(lastIndex));
    }
}
/** Scroll to a citation in the nearest card's inline citations panel. */
function scrollToCardCitation(num) {
    // Find the closest <details> with inline citations (within the card or globally)
    const allDetails = document.querySelectorAll('.reference-citations-inline');
    for (const details of allDetails) {
        const target = details.querySelector(`[data-cite-num="${num}"]`);
        if (target) {
            if (!details.open)
                details.open = true;
            target.scrollIntoView({ behavior: 'smooth', block: 'center' });
            lightCitation(target);
            return;
        }
    }
}
/** Show a fullscreen image lightbox. imageSrc is relative to docs/ (e.g. 'images/ugib/blakemore-tube.jpg'). */
export function showImageLightbox(imageSrc, caption) {
    const overlay = document.createElement('div');
    overlay.className = 'image-lightbox-overlay';
    const img = document.createElement('img');
    img.className = 'image-lightbox-img';
    img.src = imageSrc;
    img.alt = caption;
    const captionEl = document.createElement('p');
    captionEl.className = 'image-lightbox-caption';
    captionEl.textContent = caption;
    const closeBtn = document.createElement('button');
    closeBtn.className = 'image-lightbox-close';
    closeBtn.textContent = '×';
    closeBtn.setAttribute('aria-label', 'Close image');
    overlay.appendChild(closeBtn);
    overlay.appendChild(img);
    overlay.appendChild(captionEl);
    document.body.appendChild(overlay);
    const onKey = (e) => {
        if (!overlay.isConnected) {
            document.removeEventListener('keydown', onKey, true);
            return;
        }
        // The lightbox is the top layer: it owns Escape, so an info modal or consult beneath stays open.
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopImmediatePropagation();
            dismiss();
        }
    };
    const dismiss = () => {
        window.removeEventListener('hashchange', dismiss);
        document.removeEventListener('keydown', onKey, true);
        overlay.remove();
    };
    closeBtn.addEventListener('click', dismiss);
    overlay.addEventListener('click', (e) => { if (e.target === overlay)
        dismiss(); });
    // Close on any navigation — the lightbox is on document.body, outside the routed
    // view, so it would otherwise persist over the next consult (FlowRider 2026-07-28).
    window.addEventListener('hashchange', dismiss);
    document.addEventListener('keydown', onKey, true);
}
/** Handle clicks on inline links via event delegation (most reliable on iOS Safari).
 *  Attach to a container element — handles drug, calculator, tree, node, and info link types.
 *  Optional onNodeJump callback for jumping to nodes within the current tree. */
export function handleInlineLinkClick(e, onNodeJump) {
    const target = e.target.closest('[data-link-type]');
    if (!target)
        return;
    e.preventDefault();
    e.stopPropagation();
    const linkType = target.getAttribute('data-link-type');
    const linkId = target.getAttribute('data-link-id');
    if (!linkType || !linkId)
        return;
    if (linkType === 'drug') {
        const slashIdx = linkId.indexOf('/');
        if (slashIdx !== -1) {
            showDrugModal(linkId.slice(0, slashIdx), linkId.slice(slashIdx + 1));
        }
        else {
            showDrugModal(linkId);
        }
    }
    else if (linkType === 'calculator') {
        router.navigate(`/calculator/${linkId}`);
    }
    else if (linkType === 'tree') {
        router.navigate('/tree/' + linkId);
    }
    else if (linkType === 'node') {
        if (onNodeJump) {
            onNodeJump(linkId);
        }
    }
    else if (linkType === 'image') {
        const caption = target.textContent || '';
        showImageLightbox('images/' + linkId, caption);
    }
    else {
        // Surface dead info links instead of swallowing them. A missing id used to
        // be a completely silent no-op, which is why 75 broken #/info/ refs stayed
        // invisible to click-through UX audits for months (2026-07-30 audit).
        const [pageId, anchorId] = linkId.split('#', 2);
        if (!showInfoModal(pageId, anchorId)) {
            console.error(`[dead-link] info page "${linkId}" not found — inline body link is a no-op`);
        }
    }
}
// -------------------------------------------------------------------
// Inline Dose Calculator Popup
// -------------------------------------------------------------------
let activeDosePopup = null;
let activeDosePopupCleanup = null;
/** Show a floating dose calculator popup near the tapped dose link.
 *  Pre-fills the dose/unit from the matched pattern — user only enters weight
 *  (via direct kg, Broselow tape, or age estimation). */
function showInlineDoseCalc(_anchor, dosePerKg, unit, timeSuffix) {
    // Dismiss any existing popup
    if (activeDosePopup) {
        activeDosePopupCleanup?.();
        activeDosePopup.remove();
        activeDosePopup = null;
    }
    // Build WeightCalc from parsed pattern
    const label = timeSuffix
        ? `${dosePerKg} ${unit}/kg/${timeSuffix}`
        : `${dosePerKg} ${unit}/kg`;
    const wc = { dosePerKg, unit, label };
    // Build the 3-tab calculator panel (reuse Pharmacy's buildWeightCalcPanel)
    const calcPanel = buildWeightCalcPanel([wc]);
    // Wrap in a dismissible overlay
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay info-modal-overlay active';
    overlay.style.zIndex = '10000';
    const popup = document.createElement('div');
    popup.className = 'dose-popup-panel';
    // Header with dose context + close button
    const header = document.createElement('div');
    header.className = 'dose-popup-header';
    const title = document.createElement('div');
    title.className = 'dose-popup-title';
    const titleKick = document.createElement('span');
    titleKick.className = 'dose-popup-kick';
    titleKick.textContent = 'Dose:';
    const titleDose = document.createElement('span');
    titleDose.className = 'dose-popup-dose';
    titleDose.textContent = label;
    title.append(titleKick, ' ', titleDose);
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'dose-popup-close';
    closeBtn.textContent = '×';
    closeBtn.setAttribute('aria-label', 'Close calculator');
    header.appendChild(title);
    header.appendChild(closeBtn);
    popup.appendChild(header);
    popup.appendChild(calcPanel);
    overlay.appendChild(popup);
    document.body.appendChild(overlay);
    activeDosePopup = overlay;
    // Carried weight chip: label it as an earlier entry, and mark it once tapped.
    const chip = calcPanel.querySelector('.weight-carry-chip');
    if (chip) {
        const tag = document.createElement('span');
        tag.className = 'weight-carry-chip__tag';
        tag.textContent = 'From earlier entry';
        chip.prepend(tag);
        // Show it above the weight field (DOM order, so reading order matches and mode switches cannot undo it).
        const row = chip.parentElement?.querySelector(':scope > .dose-calc-input-row');
        if (row)
            row.before(chip);
        chip.addEventListener('click', () => {
            tag.textContent = 'In use';
            chip.classList.add('weight-carry-chip--used');
        });
    }
    // Weight outside the field's own limits: a note only; the value and the calculation are untouched.
    const checkLimits = (inp) => {
        const section = inp.closest('.dose-calc-input-section');
        let note = section?.querySelector('.dose-calc-range-note') ?? null;
        const v = parseFloat(inp.value);
        const lo = parseFloat(inp.min);
        const hi = parseFloat(inp.max);
        const out = inp.value !== '' && Number.isFinite(v) && Number.isFinite(lo) && Number.isFinite(hi) && (v < lo || v > hi);
        if (!out) {
            note?.remove();
            return;
        }
        if (!note) {
            note = document.createElement('div');
            note.className = 'dose-calc-range-note';
            note.setAttribute('role', 'status');
            inp.closest('.dose-calc-input-row')?.after(note);
        }
        const aria = inp.getAttribute('aria-label') || '';
        const u = /\bkg\b/i.test(aria) ? ' kg' : /\bcm\b/i.test(aria) ? ' cm' : '';
        note.textContent = `Outside this field's limits: ${inp.min} to ${inp.max}${u}`;
    };
    const limitInputs = calcPanel.querySelectorAll('input.dose-calc-input');
    limitInputs.forEach((inp) => inp.addEventListener('input', () => checkLimits(inp)));
    // An age-group key resets the field and its limits without an input event: re-check after the app's own handler.
    calcPanel.addEventListener('click', (e) => {
        if (e.target.closest('.dose-calc-bracket-btn'))
            limitInputs.forEach(checkLimits);
    });
    // Bring a fresh answer into view.
    const resultsEl = calcPanel.querySelector('.dose-calc-results');
    const resultsObserver = resultsEl ? new MutationObserver(() => {
        if (resultsEl && resultsEl.style.display !== 'none') {
            requestAnimationFrame(() => resultsEl.scrollIntoView({ block: 'nearest' }));
        }
    }) : null;
    if (resultsEl && resultsObserver)
        resultsObserver.observe(resultsEl, { childList: true });
    // Keep the sheet above the on-screen keyboard.
    const vv = window.visualViewport;
    const fit = () => {
        if (!vv)
            return;
        popup.style.setProperty('--dose-sheet-vvh', `${vv.height}px`);
        popup.style.setProperty('--dose-sheet-vvb', `${Math.max(0, window.innerHeight - vv.height - vv.offsetTop)}px`);
    };
    if (vv) {
        vv.addEventListener('resize', fit);
        vv.addEventListener('scroll', fit);
        fit();
    }
    const cleanup = () => {
        resultsObserver?.disconnect();
        if (vv) {
            vv.removeEventListener('resize', fit);
            vv.removeEventListener('scroll', fit);
        }
        window.removeEventListener('hashchange', dismiss);
    };
    activeDosePopupCleanup = cleanup;
    const dismiss = () => {
        cleanup();
        overlay.remove();
        if (activeDosePopup === overlay) {
            activeDosePopup = null;
            activeDosePopupCleanup = null;
        }
    };
    closeBtn.addEventListener('click', dismiss);
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay)
            dismiss();
    });
    // Close on any navigation — the popup is on document.body, outside the routed view,
    // so it would otherwise persist over the next consult (FlowRider 2026-07-28).
    window.addEventListener('hashchange', dismiss);
    // Auto-focus the weight input
    const firstInput = calcPanel.querySelector('input');
    if (firstInput) {
        requestAnimationFrame(() => firstInput.focus());
    }
}
