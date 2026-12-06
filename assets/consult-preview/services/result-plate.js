/**
 * Pure rules for the result-card closing plate. No DOM access: the caller passes plain strings.
 * Neither function changes a character of text; they only say where a marking class may go.
 */
/** Split a paragraph's leading "• " off so the glyph can hang. lead + glyph + rest === text. */
export function splitLeadingBullet(text) {
    const m = /^(\s*)•\s/.exec(text);
    if (!m)
        return null;
    const lead = m[1];
    return { lead, glyph: m[0].slice(lead.length), rest: text.slice(m[0].length) };
}
/**
 * A paragraph is a chapter label only when its single element child is a <strong> whose trimmed
 * text is the whole paragraph and ends with ':'.
 */
export function isChapterLabel(paragraphText, childElementTags, firstChildText) {
    if (childElementTags.length !== 1 || childElementTags[0] !== 'STRONG')
        return false;
    const t = paragraphText.trim();
    return firstChildText.trim() === t && t.endsWith(':');
}
