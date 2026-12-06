// myMedKitt — Decision Card Component
// Renders a single decision node as a card in the card stack.
// Active cards show full content + 3D buttons. Answered cards show compact summary.
import { renderBodyText, showImageLightbox } from './text-renderer.js';
import { setAnswerLines } from './answer-lines.js';
import { markChapters } from './detail-chapters.js';
import { typesetBlock, typesetInline } from './card-typeset.js';
import { drawCutScales } from './cut-scale.js';
import { isDoseCalcOptedOut } from '../data/dose-calc-optout.js';
import { renderInlineCitations } from './reference-table.js';
import { create3DButton } from './button-3d.js';
import { findDrugIdByName } from '../data/drug-store.js';
import { showMseSummaryModal } from './mse-summary-modal.js';
import { router } from '../services/router.js';
import { splitLeadingBullet, isChapterLabel } from '../services/result-plate.js';
/** Create a decision card DOM element for the given node */
export function createDecisionCard(node, opts) {
    const card = document.createElement('div');
    card.className = 'decision-card';
    card.setAttribute('data-node-id', node.id);
    card.setAttribute('translate', 'no'); // Prevent browser auto-translation
    if (opts.state === 'answered') {
        card.classList.add('decision-card--answered');
        renderAnsweredCard(card, node, opts);
    }
    else {
        card.classList.add('decision-card--active');
        switch (node.type) {
            case 'question':
                renderActiveQuestion(card, node, opts);
                break;
            case 'info':
                renderActiveInfo(card, node, opts);
                break;
            case 'result':
                renderActiveResult(card, node, opts);
                break;
            case 'input':
                renderActiveInput(card, node, opts);
                break;
        }
        // Trigger custom summary modals after the card is built.
        if (node.summaryHook === 'mse-dictation' && opts.answers) {
            const answers = opts.answers;
            requestAnimationFrame(() => showMseSummaryModal(answers));
        }
    }
    // Cut points drawn as a scale (j02): last, after typeset; presentation only, never allowed to break a card.
    try {
        drawCutScales(card);
    }
    catch { /* leave the card as built */ }
    return card;
}
// -------------------------------------------------------------------
// Answered card (compact)
// -------------------------------------------------------------------
function renderAnsweredCard(card, node, opts) {
    // All answered cards render as compact pills
    const pill = document.createElement('div');
    pill.className = 'answered-pill';
    if (node.safetyLevel) {
        pill.setAttribute('data-safety-level', node.safetyLevel);
    }
    if (node.options && opts.selectedOptionIndex !== undefined) {
        // Question node: Title → Selected Answer
        const selectedOpt = node.options[opts.selectedOptionIndex];
        const q = document.createElement('span');
        q.className = 'answered-pill__q';
        q.textContent = node.title;
        const arrow = document.createElement('span');
        arrow.className = 'answered-pill__arrow';
        arrow.textContent = '\u2192';
        const a = document.createElement('span');
        a.className = 'answered-pill__a';
        a.textContent = selectedOpt.label;
        if (selectedOpt.urgency === 'critical')
            a.classList.add('answered-pill__a--critical');
        else if (selectedOpt.urgency === 'urgent')
            a.classList.add('answered-pill__a--urgent');
        pill.appendChild(q);
        pill.appendChild(arrow);
        pill.appendChild(a);
    }
    else if (node.type === 'input') {
        // Input node: Title → comma-separated selections (or em dash if empty)
        const q = document.createElement('span');
        q.className = 'answered-pill__q';
        q.textContent = node.title;
        const arrow = document.createElement('span');
        arrow.className = 'answered-pill__arrow';
        arrow.textContent = '→';
        const a = document.createElement('span');
        a.className = 'answered-pill__a';
        a.textContent = opts.selectedLabel && opts.selectedLabel.length > 0 ? opts.selectedLabel : '—';
        pill.appendChild(q);
        pill.appendChild(arrow);
        pill.appendChild(a);
    }
    else if (node.type === 'info') {
        // Info node: Title ✓
        pill.classList.add('answered-pill--info');
        if (opts.autoAdvanced)
            pill.classList.add('answered-pill--auto-advanced');
        const q = document.createElement('span');
        q.className = 'answered-pill__q';
        q.textContent = node.title;
        const check = document.createElement('span');
        check.className = 'answered-pill__check';
        check.textContent = '\u2713';
        pill.appendChild(q);
        pill.appendChild(check);
    }
    else {
        // On the path without an answer (the card that was open when a search or link landed elsewhere): title alone.
        const q = document.createElement('span');
        q.className = 'answered-pill__q';
        q.textContent = node.title;
        pill.appendChild(q);
    }
    card.appendChild(pill);
    // Expanded content container (hidden by default, shown on tap)
    const expandedContent = document.createElement('div');
    expandedContent.className = 'pill-expanded-content';
    // Render read-only full card content inside
    if (node.body) {
        const body = document.createElement('div');
        body.className = 'decision-card__body';
        renderBodyText(body, node.body, { noDoseCalc: isDoseCalcOptedOut(node.id) });
        typesetBlock(body);
        expandedContent.appendChild(body);
    }
    if (node.options && opts.selectedOptionIndex !== undefined) {
        const selectedOpt = node.options[opts.selectedOptionIndex];
        const answer = document.createElement('div');
        answer.className = 'pill-expanded-answer';
        answer.textContent = '\u2713 ' + selectedOpt.label;
        expandedContent.appendChild(answer);
    }
    card.appendChild(expandedContent);
    // Tap pill to toggle expansion
    pill.addEventListener('click', () => {
        card.classList.toggle('answered-pill--expanded');
    });
}
/** An answer over this many characters is set one step smaller so it stays a few lines. */
const LONG_ANSWER_CHARS = 140;
/** Mark `answerEl` as the card's answer line: hero class, plus a long flag for long answers. */
function markAnswerLine(answerEl) {
    answerEl.classList.add('card-answer');
    if ((answerEl.textContent ?? '').length > LONG_ANSWER_CHARS)
        answerEl.classList.add('card-answer--long');
}
// -------------------------------------------------------------------
// Active question card
// -------------------------------------------------------------------
function renderActiveQuestion(card, node, opts) {
    // Title
    const title = document.createElement('h2');
    title.className = 'decision-card__title';
    title.textContent = node.title;
    card.appendChild(title);
    // Safety banner (always visible, above everything)
    renderSafetyBanner(card, node);
    const hasOptions = !!node.options;
    if (hasOptions) {
        // Point-first order: main point, figures, choices, then the supporting blocks.
        card.classList.add('decision-card--point-first', 'decision-card--figure-capped');
        renderMainPoint(card, node);
        renderNodeImages(card, node, true);
        card.appendChild(buildOptionsContainer(node, opts));
        appendSupporting(card, node, opts, buildMoreDetails(node));
        return;
    }
    // Images (before body so visual examples appear above explanatory text)
    renderNodeImages(card, node);
    // Summary + accordion body OR plain body
    renderBodyWithAccordion(card, node);
    // Calculator links
    renderCalcLinks(card, node);
    // Citations
    if (node.citation?.length && opts.config) {
        renderInlineCitations(card, node.citation, opts.config.citations);
    }
}
/** The option buttons of a question (or branching info) card. */
function buildOptionsContainer(node, opts) {
    const optionsContainer = document.createElement('div');
    optionsContainer.className = 'decision-card__options';
    const options = node.options ?? [];
    for (let i = 0; i < options.length; i++) {
        const opt = options[i];
        let variant = 'charcoal';
        if (opt.urgency === 'critical')
            variant = 'critical';
        else if (opt.urgency === 'urgent')
            variant = 'urgent';
        const btn = create3DButton(opt.label, {
            variant,
            description: opt.description,
            onClick: () => opts.onOptionSelect?.(i),
        });
        if (i === opts.rememberedOptionIndex) {
            btn.classList.add('btn-3d--remembered');
            const tag = document.createElement('span');
            tag.className = 'btn-3d__remembered';
            tag.textContent = 'Last answer';
            btn.appendChild(tag);
        }
        optionsContainer.appendChild(btn);
    }
    return optionsContainer;
}
/** Everything that follows the choices on a point-first card, in the old relative order. */
function appendSupporting(card, node, opts, details) {
    if (details)
        card.appendChild(details);
    renderCalcLinks(card, node);
    if (node.citation?.length && opts.config) {
        renderInlineCitations(card, node.citation, opts.config.citations);
    }
}
// -------------------------------------------------------------------
// Active info card
// -------------------------------------------------------------------
function renderActiveInfo(card, node, opts) {
    const title = document.createElement('h2');
    title.className = 'decision-card__title';
    title.textContent = node.title;
    card.appendChild(title);
    // Safety banner (always visible, above everything)
    renderSafetyBanner(card, node);
    // Branching options (Flow Rider FLAG fix 2026-05-06):
    // type: 'info' nodes can carry an options[] array for branching decisions
    // (e.g. RHF rhf-start: Unstable / Stable / Intubated / PAH crisis).
    // Previously renderActiveInfo only rendered node.next, dead-ending any
    // info node with options[].
    const hasOptions = !!node.options && node.options.length > 0;
    if (hasOptions || node.next) {
        // Point-first order: main point, figures, choices (or Continue), then the supporting blocks.
        card.classList.add('decision-card--point-first');
        if (hasOptions)
            card.classList.add('decision-card--figure-capped');
        renderMainPoint(card, node);
        renderNodeImages(card, node, hasOptions);
        if (hasOptions) {
            card.appendChild(buildOptionsContainer(node, opts));
        }
        else {
            card.appendChild(create3DButton('Continue \u2192', {
                variant: 'charcoal',
                onClick: () => opts.onContinue?.(),
            }));
        }
        appendSupporting(card, node, opts, buildMoreDetails(node));
        return;
    }
    renderNodeImages(card, node);
    // Summary + accordion body OR plain body
    renderBodyWithAccordion(card, node);
    renderCalcLinks(card, node);
    if (node.citation?.length && opts.config) {
        renderInlineCitations(card, node.citation, opts.config.citations);
    }
}
// -------------------------------------------------------------------
// Active input card (currently: checkbox-group multi-select for MSE builder)
// -------------------------------------------------------------------
function renderActiveInput(card, node, opts) {
    const title = document.createElement('h2');
    title.className = 'decision-card__title';
    title.textContent = node.title;
    card.appendChild(title);
    renderSafetyBanner(card, node);
    if (node.body) {
        const body = document.createElement('div');
        body.className = 'decision-card__body';
        renderBodyText(body, node.body, { noDoseCalc: isDoseCalcOptedOut(node.id) });
        typesetBlock(body);
        card.appendChild(body);
    }
    // Track selections across all checkbox-type inputs in this node.
    const selected = new Set();
    // Render each input in order. Currently only `checkbox` is supported; other
    // input types fall through to a placeholder so partial implementations don't
    // crash.
    for (const input of node.inputs ?? []) {
        renderInputField(card, input, selected);
    }
    const continueBtn = create3DButton('Continue \u2192', {
        variant: 'charcoal',
        onClick: () => opts.onInputContinue?.(Array.from(selected)),
    });
    card.appendChild(continueBtn);
    if (node.citation?.length && opts.config) {
        renderInlineCitations(card, node.citation, opts.config.citations);
    }
}
function renderInputField(card, input, selected) {
    if (input.type !== 'checkbox' || !input.options || input.options.length === 0) {
        // Other input types (number, select) are not yet wired into the renderer.
        return;
    }
    const group = document.createElement('div');
    group.className = 'checkbox-group-input';
    const rowsByValue = new Map();
    if (input.label) {
        const label = document.createElement('div');
        label.className = 'checkbox-group-input__label';
        label.textContent = input.label;
        group.appendChild(label);
    }
    for (const opt of input.options) {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'checkbox-option';
        row.setAttribute('aria-pressed', 'false');
        const indicator = document.createElement('span');
        indicator.className = 'checkbox-option__indicator';
        indicator.setAttribute('aria-hidden', 'true');
        const labelText = document.createElement('span');
        labelText.className = 'checkbox-option__label';
        labelText.textContent = opt.label;
        row.appendChild(indicator);
        row.appendChild(labelText);
        rowsByValue.set(opt.value, row);
        const setSelected = (value, button, isSelected) => {
            if (isSelected) {
                selected.add(value);
                button.classList.add('checkbox-option--selected');
                button.setAttribute('aria-pressed', 'true');
            }
            else {
                selected.delete(value);
                button.classList.remove('checkbox-option--selected');
                button.setAttribute('aria-pressed', 'false');
            }
        };
        row.addEventListener('click', () => {
            if (selected.has(opt.value)) {
                setSelected(opt.value, row, false);
            }
            else {
                if (opt.exclusiveGroup) {
                    for (const peer of input.options ?? []) {
                        if (peer.value !== opt.value && peer.exclusiveGroup === opt.exclusiveGroup) {
                            const peerRow = rowsByValue.get(peer.value);
                            if (peerRow)
                                setSelected(peer.value, peerRow, false);
                        }
                    }
                }
                for (const conflictValue of opt.conflictsWith ?? []) {
                    const conflictRow = rowsByValue.get(conflictValue);
                    if (conflictRow)
                        setSelected(conflictValue, conflictRow, false);
                }
                setSelected(opt.value, row, true);
            }
        });
        group.appendChild(row);
    }
    card.appendChild(group);
}
// -------------------------------------------------------------------
// Active result card
// -------------------------------------------------------------------
function renderActiveResult(card, node, opts) {
    // Add result-specific class for confidence pulse animation
    card.classList.add('decision-card--result');
    // Closing plate: the end of a pathway reads as an end (mark is drawn by CSS)
    const plate = document.createElement('div');
    plate.className = 'result-plate';
    const plateMark = document.createElement('span');
    plateMark.className = 'result-plate__mark';
    plateMark.setAttribute('aria-hidden', 'true');
    const plateText = document.createElement('span');
    plateText.className = 'result-plate__text';
    plateText.textContent = 'Pathway end';
    plate.append(plateMark, plateText);
    card.appendChild(plate);
    // Confidence badge — rendered as <h2> for a11y (screen readers retain heading nav at terminal nodes)
    if (node.confidence) {
        const badge = document.createElement('h2');
        badge.className = 'decision-card__result-badge';
        if (node.confidence === 'definitive')
            badge.classList.add('decision-card__result-badge--definitive');
        else if (node.confidence === 'recommended')
            badge.classList.add('decision-card__result-badge--recommended');
        else if (node.confidence === 'consider')
            badge.classList.add('decision-card__result-badge--consider');
        badge.textContent = node.title;
        card.appendChild(badge);
    }
    else {
        const title = document.createElement('h2');
        title.className = 'decision-card__title';
        title.textContent = node.title;
        card.appendChild(title);
    }
    renderSafetyBanner(card, node);
    renderNodeImages(card, node);
    if (node.body) {
        const body = document.createElement('div');
        body.className = 'decision-card__body';
        renderBodyText(body, node.body, { noDoseCalc: isDoseCalcOptedOut(node.id) });
        markResultBody(body);
        card.appendChild(body);
        typesetBlock(body); // after append: it reads .decision-card--result from the card
    }
    // Recommendation
    if (node.recommendation) {
        const rec = document.createElement('div');
        rec.className = 'result-recommendation';
        const recLabel = document.createElement('span');
        recLabel.className = 'result-recommendation__label';
        recLabel.textContent = 'Recommendation';
        rec.appendChild(recLabel);
        renderBodyText(rec, node.recommendation, { noDoseCalc: isDoseCalcOptedOut(node.id) });
        typesetBlock(rec);
        card.appendChild(rec);
    }
    // Treatment
    if (node.treatment) {
        renderTreatment(card, node.treatment);
    }
    // Citations
    if (node.citation?.length && opts.config) {
        renderInlineCitations(card, node.citation, opts.config.citations);
    }
    // Feature 2: Progressive Disclosure Tabs
    renderProgressiveTabs(card, node);
    // Reference link
    const refLink = document.createElement('button');
    refLink.className = 'btn-text reference-link';
    refLink.textContent = '\uD83D\uDCCB Full Reference Tables';
    refLink.addEventListener('click', () => {
        const treeId = opts.treeId || '';
        router.navigate(`/reference/${treeId}`);
    });
    card.appendChild(refLink);
    // Actions
    const actions = document.createElement('div');
    actions.className = 'result-actions';
    const restartBtn = create3DButton('Start Over', {
        variant: 'charcoal',
        onClick: () => opts.onStartOver?.(),
    });
    restartBtn.style.flex = '1';
    actions.appendChild(restartBtn);
    const homeBtn = document.createElement('button');
    homeBtn.className = 'btn-text';
    homeBtn.textContent = '\u2190 All Categories';
    homeBtn.addEventListener('click', () => opts.onHome?.());
    actions.appendChild(homeBtn);
    card.appendChild(actions);
}
/** Mark structure on a result body: hanging bullets and chapter labels. textContent is unchanged. */
function markResultBody(body) {
    for (const p of Array.from(body.children)) {
        if (p.tagName !== 'P')
            continue;
        const first = p.firstChild;
        const split = first && first.nodeType === Node.TEXT_NODE ? splitLeadingBullet(first.nodeValue ?? '') : null;
        if (first && split) {
            const frag = document.createDocumentFragment();
            if (split.lead)
                frag.append(document.createTextNode(split.lead));
            const span = document.createElement('span');
            span.className = 'result-bullet';
            span.textContent = split.glyph;
            frag.append(span);
            if (split.rest)
                frag.append(document.createTextNode(split.rest));
            p.replaceChild(frag, first);
            p.classList.add('result-bullet-line');
            continue;
        }
        const kids = Array.from(p.children);
        if (isChapterLabel(p.textContent ?? '', kids.map((k) => k.tagName), kids[0]?.textContent ?? '')) {
            p.classList.add('result-chapter');
        }
    }
}
// -------------------------------------------------------------------
// Shared render helpers
// -------------------------------------------------------------------
/** Need-to-Know: Safety banner — always visible above accordion */
function renderSafetyBanner(container, node) {
    if (!node.safetyLevel)
        return;
    const banner = document.createElement('div');
    banner.className = 'safety-banner';
    if (node.safetyLevel === 'critical') {
        banner.classList.add('safety-banner--critical');
        banner.innerHTML = '<span class="safety-banner__icon">\u26D4</span> <span class="safety-banner__text">Critical Safety Point</span>';
    }
    else {
        banner.classList.add('safety-banner--warning');
        banner.innerHTML = '<span class="safety-banner__icon">\u26A0\uFE0F</span> <span class="safety-banner__text">Safety Consideration</span>';
    }
    container.appendChild(banner);
}
/** Need-to-Know: Render body with summary + accordion, or plain body if no summary */
function renderBodyWithAccordion(container, node) {
    renderMainPoint(container, node);
    const details = buildMoreDetails(node);
    if (details)
        container.appendChild(details);
}
/** The always-visible main point: the summary paragraph, or the plain body when there is no summary. */
function renderMainPoint(container, node) {
    if (node.summary) {
        // Summary paragraph (always visible)
        const summaryEl = document.createElement('p');
        summaryEl.className = 'card-summary';
        summaryEl.textContent = node.summary;
        markAnswerLine(summaryEl);
        setAnswerLines(summaryEl, { noDoseCalc: isDoseCalcOptedOut(node.id) });
        typesetInline(summaryEl);
        container.appendChild(summaryEl);
        container.classList.add('decision-card--answer-first');
    }
    else if (node.body) {
        // No summary — render body as normal (backward compatible)
        const body = document.createElement('div');
        body.className = 'decision-card__body';
        renderBodyText(body, node.body, { noDoseCalc: isDoseCalcOptedOut(node.id) });
        markAnswerLine(body);
        setAnswerLines(body, { noDoseCalc: isDoseCalcOptedOut(node.id) });
        container.appendChild(body);
        typesetBlock(body); // after append: it reads .decision-card--result from the card
        container.classList.add('decision-card--answer-first');
    }
}
/** The "More Details" accordion (full body + pearls) that goes with a summary; null when there is none. */
function buildMoreDetails(node) {
    if (!node.summary || !node.body)
        return null;
    const details = document.createElement('details');
    details.className = 'card-accordion';
    const summary = document.createElement('summary');
    summary.className = 'card-accordion__trigger';
    summary.textContent = 'More Details';
    details.appendChild(summary);
    const content = document.createElement('div');
    content.className = 'card-accordion__content';
    renderBodyText(content, node.body, { noDoseCalc: isDoseCalcOptedOut(node.id) });
    markChapters(content);
    // Pearls callout inside accordion
    if (node.pearls) {
        const pearlBox = document.createElement('div');
        pearlBox.className = 'pearl-callout';
        pearlBox.textContent = node.pearls;
        content.appendChild(pearlBox);
    }
    typesetBlock(content);
    details.appendChild(content);
    return details;
}
/** Feature 2: Progressive Disclosure Tabs (When to Use, Pearls, Evidence) */
function renderProgressiveTabs(container, node) {
    if (!node.whenToUse && !node.pearls && !node.evidence)
        return;
    const tabsContainer = document.createElement('div');
    tabsContainer.className = 'decision-card__tabs';
    if (node.whenToUse) {
        const tab = document.createElement('details');
        tab.className = 'decision-card__tab decision-card__tab--when';
        tab.innerHTML = `<summary>When to Use</summary><div class="decision-card__tab-content">${node.whenToUse}</div>`;
        tabsContainer.appendChild(tab);
    }
    if (node.pearls) {
        const tab = document.createElement('details');
        tab.className = 'decision-card__tab decision-card__tab--pearls';
        tab.innerHTML = `<summary>Clinical Pearls</summary><div class="decision-card__tab-content">${node.pearls}</div>`;
        tabsContainer.appendChild(tab);
    }
    if (node.evidence) {
        const tab = document.createElement('details');
        tab.className = 'decision-card__tab decision-card__tab--evidence';
        tab.innerHTML = `<summary>Evidence</summary><div class="decision-card__tab-content">${node.evidence}</div>`;
        tabsContainer.appendChild(tab);
    }
    container.appendChild(tabsContainer);
}
function renderNodeImages(container, node, openable = false) {
    if (!node.images || node.images.length === 0)
        return;
    const gallery = document.createElement('div');
    gallery.className = 'wizard-images';
    for (const img of node.images) {
        const figure = document.createElement('figure');
        figure.className = 'wizard-image-figure';
        const imgEl = document.createElement('img');
        imgEl.src = img.src;
        imgEl.alt = img.alt;
        imgEl.className = 'wizard-image';
        imgEl.loading = 'lazy';
        figure.appendChild(imgEl);
        if (openable)
            makeFigureOpenable(imgEl, img.caption || img.alt);
        if (img.caption) {
            const caption = document.createElement('figcaption');
            caption.className = 'wizard-image-caption';
            caption.textContent = img.caption;
            figure.appendChild(caption);
        }
        gallery.appendChild(figure);
    }
    container.appendChild(gallery);
}
/** A height-capped card figure opens the app's full-size viewer on tap, Enter or Space. */
function makeFigureOpenable(imgEl, caption) {
    imgEl.setAttribute('role', 'button');
    imgEl.setAttribute('tabindex', '0');
    imgEl.setAttribute('aria-label', 'Open full size image: ' + imgEl.alt);
    const open = () => {
        // one viewer at a time: focus stays on the figure behind it, so a second Enter must not stack another
        if (document.querySelector('.image-lightbox-overlay'))
            return;
        showImageLightbox(imgEl.src, caption);
    };
    imgEl.addEventListener('click', open);
    imgEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (!e.repeat)
                open();
        }
    });
}
function renderCalcLinks(container, node) {
    if (!node.calculatorLinks?.length)
        return;
    const linkRow = document.createElement('div');
    linkRow.className = 'wizard-calc-links';
    for (const link of node.calculatorLinks) {
        const btn = document.createElement('button');
        btn.className = 'btn-secondary wizard-calc-link';
        btn.textContent = link.label;
        // `kind` defaults to 'calculator', so every pre-existing link keeps its
        // exact current behaviour. Only entries that opt in route anywhere else.
        const route = link.kind === 'tree' ? 'tree' : link.kind === 'info' ? 'info' : 'calculator';
        // `node` deep-links into a tree via the existing /tree/:id/node/:nodeId route.
        const href = route === 'tree' && link.node
            ? `/tree/${link.id}/node/${link.node}`
            : `/${route}/${link.id}`;
        btn.addEventListener('click', () => router.navigate(href));
        linkRow.appendChild(btn);
    }
    container.appendChild(linkRow);
}
function renderTreatment(container, treatment) {
    const section = document.createElement('div');
    section.className = 'treatment-section';
    const heading = document.createElement('h2');
    heading.className = 'treatment-heading';
    heading.textContent = 'Treatment';
    section.appendChild(heading);
    // Dosing Summary Bar - quick glance at key doses
    const summary = document.createElement('div');
    summary.className = 'dosing-summary';
    // First line dosing row with confidence attribute
    const firstLineRow = document.createElement('div');
    firstLineRow.className = 'dosing-summary-row';
    if (treatment.firstLine.confidence) {
        firstLineRow.setAttribute('data-confidence', treatment.firstLine.confidence);
    }
    const firstLineConfAttr = treatment.firstLine.confidence ? ` data-confidence="${treatment.firstLine.confidence}"` : '';
    firstLineRow.innerHTML = `<span class="dosing-label">1st:</span> <span class="dosing-value"${firstLineConfAttr}>${treatment.firstLine.drug} ${treatment.firstLine.dose} ${treatment.firstLine.route}</span>`;
    summary.appendChild(firstLineRow);
    if (treatment.alternative) {
        const altRow = document.createElement('div');
        altRow.className = 'dosing-summary-row';
        if (treatment.alternative.confidence) {
            altRow.setAttribute('data-confidence', treatment.alternative.confidence);
        }
        const altConfAttr = treatment.alternative.confidence ? ` data-confidence="${treatment.alternative.confidence}"` : '';
        altRow.innerHTML = `<span class="dosing-label">Alt:</span> <span class="dosing-value"${altConfAttr}>${treatment.alternative.drug} ${treatment.alternative.dose} ${treatment.alternative.route}</span>`;
        summary.appendChild(altRow);
    }
    if (treatment.pcnAllergy) {
        const pcnRow = document.createElement('div');
        pcnRow.className = 'dosing-summary-row dosing-pcn';
        if (treatment.pcnAllergy.confidence) {
            pcnRow.setAttribute('data-confidence', treatment.pcnAllergy.confidence);
        }
        const pcnConfAttr = treatment.pcnAllergy.confidence ? ` data-confidence="${treatment.pcnAllergy.confidence}"` : '';
        pcnRow.innerHTML = `<span class="dosing-label">PCN\u2205:</span> <span class="dosing-value"${pcnConfAttr}>${treatment.pcnAllergy.drug} ${treatment.pcnAllergy.dose}</span>`;
        summary.appendChild(pcnRow);
    }
    if (treatment.otherOption) {
        const otherRow = document.createElement('div');
        otherRow.className = 'dosing-summary-row';
        if (treatment.otherOption.confidence) {
            otherRow.setAttribute('data-confidence', treatment.otherOption.confidence);
        }
        const otherConfAttr = treatment.otherOption.confidence ? ` data-confidence="${treatment.otherOption.confidence}"` : '';
        otherRow.innerHTML = `<span class="dosing-label">Other:</span> <span class="dosing-value"${otherConfAttr}>${treatment.otherOption.drug} ${treatment.otherOption.dose}</span>`;
        summary.appendChild(otherRow);
    }
    section.appendChild(summary);
    section.appendChild(renderDrugCard(treatment.firstLine));
    if (treatment.alternative) {
        const altDetails = document.createElement('details');
        altDetails.className = 'treatment-expandable';
        const altSummary = document.createElement('summary');
        altSummary.textContent = '\u25B8 Alternative regimen';
        altDetails.appendChild(altSummary);
        altDetails.appendChild(renderDrugCard(treatment.alternative));
        section.appendChild(altDetails);
    }
    if (treatment.pcnAllergy) {
        const pcnDetails = document.createElement('details');
        pcnDetails.className = 'treatment-expandable';
        const pcnSummary = document.createElement('summary');
        pcnSummary.textContent = '\u25B8 PCN allergy alternatives';
        pcnDetails.appendChild(pcnSummary);
        pcnDetails.appendChild(renderDrugCard(treatment.pcnAllergy));
        section.appendChild(pcnDetails);
    }
    if (treatment.otherOption) {
        const otherDetails = document.createElement('details');
        otherDetails.className = 'treatment-expandable';
        const otherSummary = document.createElement('summary');
        otherSummary.textContent = '\u25B8 Other option';
        otherDetails.appendChild(otherSummary);
        otherDetails.appendChild(renderDrugCard(treatment.otherOption));
        section.appendChild(otherDetails);
    }
    if (treatment.monitoring) {
        const monDetails = document.createElement('details');
        monDetails.className = 'treatment-expandable';
        const monSummary = document.createElement('summary');
        monSummary.textContent = '\u25B8 Follow-up monitoring';
        monDetails.appendChild(monSummary);
        const monBody = document.createElement('div');
        monBody.className = 'treatment-monitoring';
        renderBodyText(monBody, treatment.monitoring);
        typesetInline(monBody);
        monDetails.appendChild(monBody);
        section.appendChild(monDetails);
    }
    container.appendChild(section);
}
function renderDrugCard(drug) {
    const card = document.createElement('div');
    card.className = 'drug-regimen-card';
    // Apply confidence attribute to the card for left border coloring
    if (drug.confidence) {
        card.setAttribute('data-confidence', drug.confidence);
    }
    const drugName = document.createElement('div');
    drugName.className = 'drug-regimen-name';
    const drugStoreId = findDrugIdByName(drug.drug);
    if (drugStoreId) {
        const drugLink = document.createElement('button');
        drugLink.className = 'body-inline-link';
        drugLink.textContent = drug.drug;
        drugLink.setAttribute('data-link-type', 'drug');
        drugLink.setAttribute('data-link-id', drugStoreId);
        drugName.appendChild(drugLink);
    }
    else {
        drugName.textContent = drug.drug;
    }
    card.appendChild(drugName);
    const doseRow = document.createElement('div');
    doseRow.className = 'drug-regimen-dose';
    const doseSpan = document.createElement('span');
    doseSpan.className = 'dose-highlight';
    // Apply confidence attribute to dose highlight for color coding
    if (drug.confidence) {
        doseSpan.setAttribute('data-confidence', drug.confidence);
    }
    doseSpan.textContent = `${drug.dose} ${drug.route}`;
    doseRow.appendChild(doseSpan);
    card.appendChild(doseRow);
    const freqRow = document.createElement('div');
    freqRow.className = 'drug-regimen-detail';
    freqRow.textContent = `Frequency: ${drug.frequency}`;
    card.appendChild(freqRow);
    const durRow = document.createElement('div');
    durRow.className = 'drug-regimen-detail';
    durRow.textContent = `Duration: ${drug.duration}`;
    card.appendChild(durRow);
    if (drug.notes) {
        const notes = document.createElement('div');
        notes.className = 'drug-regimen-notes';
        renderBodyText(notes, drug.notes);
        typesetInline(notes);
        card.appendChild(notes);
    }
    return card;
}
