// Wording the Circle page already shows today, shared so the forum pages say the same thing in the same words.
export const HOUSE_RULES: readonly string[] = [
  'No patient-identifying information, ever.',
  'Discussion among members is not medical advice or care.',
  'Your first post is reviewed before it appears.',
  'Be the colleague you are at the bedside.',
];
export const STATUS_LABELS: Readonly<Record<string, string>> = { open: 'Open', planned: 'Planned', building: 'Building', shipped: 'Shipped' };

export const ROOMS: ReadonlyArray<readonly [string, string]> = [
  ['Cases and Medicine', 'Talk through cases and the medicine behind them, colleague to colleague.'],
  ['Using the Apps', 'How you use the apps at work, and where they get in your way.'],
  ['Ideas', 'What the apps should do next. Every idea shows where it stands.'],
  ['Content Requests', 'Ask for a consult, a calculator or a topic to be added.'],
  ['Vertigo content', 'Discuss vertigo assessment, bedside examination, and clinical teaching resources for emergency physicians.'],
];

export const BOARD_TITLES: Readonly<Record<string, string>> = { 'cases-and-medicine': 'Cases and Medicine', 'using-the-apps': 'Using the Apps', ideas: 'Ideas', 'content-requests': 'Content Requests' };
