// myMedKitt — 3D Glossy Button Factory
// Pure CSS 3D metallic buttons per PRD Section 7.
// No image assets — all depth via gradients + shadows.
import { getCategoryColors } from '../services/category-service.js';
/** Shift a hex color's RGB channels by a percentage (-100 to +100) */
function adjustBrightness(hex, percent) {
    const num = parseInt(hex.replace('#', ''), 16);
    const r = Math.min(255, Math.max(0, ((num >> 16) & 0xFF) + Math.round(2.55 * percent)));
    const g = Math.min(255, Math.max(0, ((num >> 8) & 0xFF) + Math.round(2.55 * percent)));
    const b = Math.min(255, Math.max(0, (num & 0xFF) + Math.round(2.55 * percent)));
    return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}
/** Build a 4-stop metallic gradient string from a base hex color */
export function buildSpecialtyGradient(base) {
    const top = adjustBrightness(base, 22);
    const midHigh = adjustBrightness(base, 5);
    const midLow = adjustBrightness(base, -10);
    const bottom = adjustBrightness(base, -25);
    return `linear-gradient(to bottom, ${top} 0%, ${midHigh} 40%, ${midLow} 60%, ${bottom} 100%)`;
}
/** Get a specialty gradient for a category ID (used by dashboard) */
export function getSpecialtyGradient(specialtyId) {
    const colors = getCategoryColors();
    const entry = colors[specialtyId];
    if (!entry)
        return 'linear-gradient(to bottom, #6a6a6a 0%, #4a4a4a 40%, #3a3a3a 60%, #2a2a2a 100%)';
    return buildSpecialtyGradient(entry.card);
}
/** Line icons for the plate buttons (brand: no emoji icons). Stroke styling lives in CSS (.plate-icon). */
const PLATE_ICON_PATHS = {
    share: [
        'M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.7 1.7',
        'M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.7-1.7',
    ],
    home: ['M3 11.5 12 4l9 7.5', 'M5.5 10v10h13V10', 'M10 20v-6h4v6'],
};
export function createPlateIcon(kind) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'plate-icon');
    for (const d of PLATE_ICON_PATHS[kind]) {
        const path = document.createElementNS(ns, 'path');
        path.setAttribute('d', d);
        svg.appendChild(path);
    }
    return svg;
}
/** Create a 3D glossy button element */
export function create3DButton(label, opts = {}) {
    const btn = document.createElement('button');
    btn.className = 'btn-3d notranslate';
    btn.type = 'button';
    btn.setAttribute('translate', 'no');
    const variant = opts.variant ?? 'charcoal';
    switch (variant) {
        case 'yes':
            btn.classList.add('selected-yes');
            break;
        case 'no':
            btn.classList.add('selected-no');
            break;
        case 'critical':
            btn.classList.add('btn-3d--critical');
            break;
        case 'urgent':
            btn.classList.add('btn-3d--urgent');
            break;
        case 'dimmed':
            btn.classList.add('btn-3d--dimmed');
            break;
        case 'specialty':
            // v4 Framed: one umber key for every specialty (colour is position, not category); the class carries the look.
            btn.classList.add('btn-3d-specialty');
            break;
        // 'charcoal' uses default CSS styling
    }
    const labelSpan = document.createElement('span');
    labelSpan.className = 'option-label';
    labelSpan.textContent = label;
    btn.appendChild(labelSpan);
    if (opts.description) {
        const desc = document.createElement('span');
        desc.className = 'decision-card__option-desc';
        desc.textContent = opts.description;
        btn.appendChild(desc);
    }
    if (opts.disabled) {
        btn.disabled = true;
        btn.style.opacity = '0.5';
        btn.style.pointerEvents = 'none';
    }
    if (opts.onClick) {
        btn.addEventListener('click', opts.onClick);
    }
    return btn;
}
