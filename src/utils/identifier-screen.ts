// Browser copy of the Circle forum identifier screen. A courtesy before submit: the database screen
// (circle_private.screen_text in scripts/sql/2026-12-08-circle-r2-forum.sql) is the authority.
// Pure function, no DOM. It flags and never edits. Known misses: spelled-out dates and ages, ages given as a decade, "92F", dates without a year,
// rare stories that identify a person. Patterns mean the same as the SQL ones (\b here, \m \M there); both run tests/fixtures/identifier-screen.json.
export type ScreenFlag = 'date' | 'age' | 'number' | 'phone' | 'email' | 'handle' | 'label' | 'name' | 'links';

const MON = '(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)';

type Src = 'full' | 'nu' | 'dt';
const RULES: ReadonlyArray<{ flag: ScreenFlag; src: Src; any: RegExp[] }> = [
  { flag: 'date', src: 'dt', any: [
    new RegExp(`\\b${MON}\\.? [0-9]{1,2}(st|nd|rd|th)?,? (19|20)[0-9]{2}\\b`, 'i'),
    new RegExp(`\\b[0-9]{1,2}(st|nd|rd|th)? (of )?${MON}\\.?,? (19|20)[0-9]{2}\\b`, 'i'),
    /\b(0?[1-9]|1[0-2])[/.](0?[1-9]|[12][0-9]|3[01])[/.]([0-9]{4}|[0-9]{2})\b/,
    /\b(0?[1-9]|[12][0-9]|3[01])[/.](0?[1-9]|1[0-2])[/.](19|20)[0-9]{2}\b/,
    /\b(19|20)[0-9]{2}[/.-](0?[1-9]|1[0-2])[/.-](0?[1-9]|[12][0-9]|3[01])\b/,
    /\b(0?[1-9]|1[0-2])-(0?[1-9]|[12][0-9]|3[01])-(19|20)[0-9]{2}\b/,
    /\b(0?[1-9]|[12][0-9]|3[01])-(0?[1-9]|1[0-2])-(19|20)[0-9]{2}\b/,
  ] },
  { flag: 'age', src: 'full', any: [
    /\b(9[0-9]|1[0-4][0-9]) ?-? ?(yo\b|y\/o\b|y\.o\.|(yr|year)s?[- ]?old\b)/i,
    /\bage[d]? ?:? ?(9[0-9]|1[0-4][0-9])\b/i,
    /\b(9[0-9]|1[0-4][0-9]) ?(yom|yof|m|male|female)\b/i,
  ] },
  { flag: 'number', src: 'nu', any: [/[0-9]{6,}/, /[0-9]{3}-[0-9]{2}-[0-9]{4}/] },
  { flag: 'phone', src: 'full', any: [
    /(^|[^0-9])(\+?1[ .-]?)?\(?[0-9]{3}\)?[ .-]?[0-9]{3}[ .-][0-9]{4}([^0-9]|$)/,
    /\+[0-9][0-9 .()-]{7,}[0-9]/,
  ] },
  { flag: 'email', src: 'full', any: [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/] },
  { flag: 'handle', src: 'full', any: [/(^|[^A-Za-z0-9._%+-])@[A-Za-z_][A-Za-z0-9_]+/] },
  { flag: 'label', src: 'full', any: [/\b(mrn|date of birth)\b/i, /\bmedical record (number\b|no\b\.?|#)/i, /\bDOB\b/] },
  { flag: 'name', src: 'full', any: [/\b(Mr|Mrs|Ms|Dr)\b\.? [A-Z][a-z]+/] },
];
// Links and citation ids (PubMed, DOI, PMC) carry long numbers and /yyyy/mm/dd/ paths: the number and date rules do not read them.
// Version strings ("version 1.2.10", "iOS 17.2.1") are not read by the date rule. Trailing units exempt a long number ("2400000 units").
const CITE = /(https?:\/\/[^ ]+|\b(pmid|pmc(id)?|doi):? ?[^ ]+)/gi;
const VERSION = /\b(v|version|ios|android|build) ?[0-9]+(\.[0-9]+)+/gi;
const UNIT = /[0-9]{6,} ?(units?|iu|cells?|\/?[µμ]?u?l|\/mm3|k\/[µμ]l|copies|mcg|mg|g|ml|l)\b/gi;
const LINK = /(https?:\/\/|www\.)[^ ]+/gi;
const ORDER: ScreenFlag[] = ['date', 'age', 'number', 'phone', 'email', 'handle', 'label', 'name', 'links'];

/** NFKC, drop zero-width characters and the soft hyphen, collapse whitespace. */
export function normalizeForScreen(t: string): string {
  return (t ?? '').normalize('NFKC').replace(/[​-‍﻿­]/g, '').replace(/\s+/g, ' ').replace(/^ | $/g, '');
}

export function screenText(text: string): ScreenFlag[] {
  const n = normalizeForScreen(text);
  if (n === '') return [];
  const out: ScreenFlag[] = [];
  const nu = n.replace(CITE, ' ').replace(UNIT, ' ');
  const dt = n.replace(CITE, ' ').replace(VERSION, ' ');
  for (const r of RULES) { const text = r.src === 'nu' ? nu : r.src === 'dt' ? dt : n; if (r.any.some(re => re.test(text))) out.push(r.flag); }
  if ((n.match(LINK) ?? []).length > 2) out.push('links');
  return out;
}

/** Union over several fields, in the fixed order. */
export function screenMany(texts: Array<string | null | undefined>): ScreenFlag[] {
  const seen = new Set<ScreenFlag>();
  for (const t of texts) if (t) for (const f of screenText(t)) seen.add(f);
  return ORDER.filter(f => seen.has(f));
}

const WORDS: Record<ScreenFlag, string> = {
  date: 'a full date', age: 'an age over 89', number: 'a long number, such as a record or ID number', phone: 'a phone number',
  email: 'an email address', handle: 'a social media handle', label: 'a record-number or date-of-birth label',
  name: "a person's name with a title", links: 'more than two links',
};

/** Plain words for the author, or null when nothing was flagged. Same wording as the database. */
export function describeFlags(flags: readonly ScreenFlag[]): string | null {
  if (flags.length === 0) return null;
  return `This post was held for a moderator because it may contain ${flags.map(f => WORDS[f]).join(', ')}. ` +
    'Posts here must not identify a patient: no names, dates, ages over 89, contact details or record numbers. If it is fine as written, the moderator will release it.';
}
