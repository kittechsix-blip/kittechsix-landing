/**
 * Home search suggestion rows: the kind of a result as a drawn icon plus one plain word (pure, no DOM).
 * Icon names are keys of ICON_MARKUP in tool-icons.ts. Unknown kinds get no word and the generic icon.
 */
export const KIND_PLATES = new Map([
    ['consult', { icon: 'clipboard', word: 'Consult' }],
    ['node', { icon: 'target', word: 'Step' }],
    ['info', { icon: 'book', word: 'Reference' }],
    ['drug', { icon: 'pill', word: 'Drug' }],
    ['calculator', { icon: 'calculator', word: 'Calculator' }],
    ['trick', { icon: 'bolt', word: 'Trick' }],
    ['category', { icon: 'toolbox', word: 'Category' }],
]);
export function kindPlate(type) {
    return KIND_PLATES.get(type) ?? { icon: '', word: '' };
}
/**
 * In-consult search rows: the kind of a decision node as a drawn icon plus one plain word (pure, no DOM).
 * Icon names are keys of ICON_MARKUP in tool-icons.ts. Unknown kinds get the generic icon and no word.
 */
export const NODE_KIND_PLATES = new Map([
    ['info', { icon: 'book', word: 'Info' }],
    ['question', { icon: 'compass', word: 'Question' }],
    ['result', { icon: 'check', word: 'Result' }],
    ['hub', { icon: 'toolbox', word: 'Hub' }],
    ['checkbox', { icon: 'clipboard', word: 'Checklist' }],
    ['input', { icon: 'calculator', word: 'Input' }],
]);
export function nodeKindPlate(type) {
    return NODE_KIND_PLATES.get(type) ?? { icon: 'generic', word: '' };
}
