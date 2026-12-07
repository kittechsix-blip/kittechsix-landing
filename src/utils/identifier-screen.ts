// Browser copy of the Circle forum identifier screen. A courtesy before submit: the database screen
// (circle_private.screen_text in scripts/sql/2026-12-08-circle-r2-forum.sql) is the authority.
// Pure function, no DOM. It flags and never edits. Known misses: spelled-out dates and ages, ages given as a decade,
// rare stories that identify a person. Patterns mean the same as the SQL ones (\b here, \m \M there); both run tests/fixtures/identifier-screen.json.
export type ScreenFlag = 'date' | 'age' | 'number' | 'phone' | 'email' | 'handle' | 'label' | 'name' | 'links';

const MON = '(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)';

const RULES: ReadonlyArray<{ flag: ScreenFlag; any: RegExp[] }> = [
  { flag: 'date', any: [
    new RegExp(`\\b${MON}\\.? [0-9]{1,2}(st|nd|rd|th)?,? (19|20)[0-9]{2}\\b`, 'i'),
    new RegExp(`\\b[0-9]{1,2}(st|nd|rd|th)? (of )?${MON}\\.?,? (19|20)[0-9]{2}\\b`, 'i'),
    /\b(0?[1-9]|1[0-2])[/.](0?[1-9]|[12][0-9]|3[01])[/.]([0-9]{4}|[0-9]{2})\b/,
    /\b(0?[1-9]|[12][0-9]|3[01])[/.](0?[1-9]|1[0-2])[/.](19|20)[0-9]{2}\b/,
    /\b(19|20)[0-9]{2}[/.-](0?[1-9]|1[0-2])[/.-](0?[1-9]|[12][0-9]|3[01])\b/,
    /\b(0?[1-9]|1[0-2])-(0?[1-9]|[12][0-9]|3[01])-(19|20)[0-9]{2}\b/,
    /\b(0?[1-9]|[12][0-9]|3[01])-(0?[1-9]|1[0-2])-(19|20)[0-9]{2}\b/,
  ] },
  { flag: 'age', any: [
    /\b(9[0-9]|1[0-4][0-9]) ?-? ?(yo\b|y\/o\b|y\.o\.|(yr|year)s?[- ]?old\b)/i,
    /\bage[d]? ?:? ?(9[0-9]|1[0-4][0-9])\b/i,
  ] },
  { flag: 'number', any: [/[0-9]{6,}/, /[0-9]{3}-[0-9]{2}-[0-9]{4}/] },
  { flag: 'phone', any: [
    /(^|[^0-9])(\+?1[ .-]?)?\(?[0-9]{3}\)?[ .-]?[0-9]{3}[ .-][0-9]{4}([^0-9]|$)/,
    /\+[0-9][0-9 .()-]{7,}[0-9]/,
  ] },
  { flag: 'email', any: [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/] },
  { flag: 'handle', any: [/(^|[^A-Za-z0-9._%+-])@[A-Za-z0-9_]{2,}/] },
  { flag: 'label', any: [/\b(mrn|dob|date of birth|medical records?)\b/i] },
  { flag: 'name', any: [/\b(Mr|Mrs|Ms|Dr)\b\.? [A-Z][a-z]+/] },
];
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
  for (const r of RULES) if (r.any.some(re => re.test(n))) out.push(r.flag);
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
