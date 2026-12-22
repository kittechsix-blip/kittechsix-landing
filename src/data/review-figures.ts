// Every review count and test result printed on #/agents (and nowhere else), with the date each is good to.
// Source: the nightly review's change log and the Kittech Daily News edition, read 2026-12-22.
// Publishing these was held earlier. Set SHOW_REVIEW_FIGURES to false to take all of them off the page.

export const SHOW_REVIEW_FIGURES: boolean = true;

export type Night = { night: string; mymedkitt: number; myvertigo: number; run: 'ran' | 'finished part of its list' | 'finished nothing' };

const part = 'finished part of its list' as const;
const night = (day: number, mymedkitt: number, myvertigo: number, run: Night['run'] = 'ran'): Night =>
  ({ night: `2026-12-${String(day).padStart(2, '0')}`, mymedkitt, myvertigo, run });

/** As of 2026-12-21. */
export const NIGHTS: Night[] = [
  night(2, 23, 8), night(3, 0, 8), night(4, 69, 10), night(5, 23, 13), night(6, 0, 0), night(7, 38, 10), night(8, 40, 11),
  night(9, 21, 0), night(10, 45, 0), night(11, 0, 0), night(12, 5, 0), night(13, 0, 0), night(14, 68, 0),
  night(15, 51, 0, part), night(16, 45, 0, part), night(17, 43, 0, part), night(18, 58, 0, part), night(19, 0, 0, part),
  night(20, 0, 0, 'finished nothing'), night(21, 53, 0),
];

/** As of 2026-12-21. */
export const CHANGES = { asOf: '2026-12-21', written: 642, nights: 15, myMedKitt: 582, consults: 163, myVertigo: 60 };

/** The Kittech Daily News test of 2026-12-22. */
export const MORNING_TEST = { asOf: '2026-12-22', boardStyle: 10, answered: 8, notFound: 1, notTestable: 1, vertigoCases: 2, vertigoAgrees: 1, vertigoPartly: 1 };
