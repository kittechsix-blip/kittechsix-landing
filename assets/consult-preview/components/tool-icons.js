// myMedKitt — one drawn line-icon set for the app chrome (tool rail, Tools list, header, tab bar, search).
// Icons are decorative: aria-hidden, stroke in currentColor; the accessible name stays the visible label.
// Tool icons are chosen from the emoji each tool already carries in src/data/toolbar-configs.ts (the data is not edited).
// An emoji with no fitting drawing, and any emoji whose meaning would clash with the tool's label, gets the one neutral
// generic icon: we never guess. Static markup only (never user text).
const ICON_MARKUP = {
    'search': '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    'home': '<path d="M4 11l8-7 8 7"/><path d="M6 9.5V19a1 1 0 0 0 1 1h3.5v-5.5h3V20H17a1 1 0 0 0 1-1V9.5"/>',
    'pill': '<g transform="rotate(-45 12 12)"><rect x="2.5" y="8.5" width="19" height="7" rx="3.5"/><path d="M12 8.5v7"/></g>',
    'calculator': '<rect x="5" y="3" width="14" height="18" rx="2"/><rect x="8" y="6" width="8" height="3.5" rx=".6"/><path d="M8.5 13h.01M12 13h.01M15.5 13h.01M8.5 16.5h.01M12 16.5h.01M15.5 16.5h.01"/>',
    'clipboard': '<rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2.5" width="6" height="3.5" rx="1"/><path d="M8.5 11h7M8.5 14.5h7M8.5 18h4"/>',
    'stop': '<path d="M8.5 3h7L21 8.5v7L15.5 21h-7L3 15.5v-7z"/><path d="M8 12h8"/>',
    'syringe': '<g transform="rotate(45 12 12)"><rect x="9" y="5" width="6" height="9.5" rx="1"/><path d="M12 14.5V21M8 5h8M12 5V2.5M9 8.5h2M9 11h2"/></g>',
    'flask': '<path d="M9.5 3h5M10.5 3v6.2L5 19a1.5 1.5 0 0 0 1.3 2.2h11.4A1.5 1.5 0 0 0 19 19l-5.5-9.8V3M7.5 15h9"/>',
    'drop': '<path d="M12 3.5s6 6.2 6 10.3a6 6 0 0 1-12 0c0-4.1 6-10.3 6-10.3z"/>',
    'bars': '<path d="M5 20V11M12 20V4M19 20v-6"/>',
    'trend': '<path d="M3.5 17l6-6 4 4 7-8M15 7h5.5v5.5"/>',
    'trenddown': '<path d="M3.5 7l6 6 4-4 7 8M15 17h5.5v-5.5"/>',
    'siren': '<path d="M7 18v-5a5 5 0 0 1 10 0v5"/><rect x="4" y="18" width="16" height="3" rx="1"/><path d="M12 3v2M4.5 6.5l1.5 1.4M19.5 6.5L18 7.9M2.5 12.5H4M20 12.5h1.5"/>',
    'bolt': '<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"/>',
    'steth': '<path d="M7 3H5.5v6a4.5 4.5 0 0 0 9 0V3H13"/><path d="M10 13.5V16a4.5 4.5 0 0 0 9 0v-2.5"/><circle cx="19" cy="12" r="1.8"/>',
    'warning': '<path d="M12 3.5L21.5 20h-19z"/><path d="M12 10v4.5M12 17.2h.01"/>',
    'clock': '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.5M9.5 2.5h5"/>',
    'alarm': '<circle cx="12" cy="13" r="7"/><path d="M12 9.5V13l2.5 1.5M4 5.5L7.5 3M20 5.5L16.5 3"/>',
    'ruler': '<g transform="rotate(-45 12 12)"><rect x="1.5" y="8.5" width="21" height="7" rx="1"/><path d="M6 8.5v3M10 8.5v3M14 8.5v3M18 8.5v3"/></g>',
    'scale': '<path d="M12 4v16M7 20h10M4 7h16M6.5 7L3.5 14h6zM17.5 7l-3 7h6z"/>',
    'pin': '<path d="M12 21s6.5-5.8 6.5-11a6.5 6.5 0 0 0-13 0c0 5.2 6.5 11 6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    'note': '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
    'book': '<path d="M12 6c-1.7-1.3-4-2-7-2v13c3 0 5.3.7 7 2 1.7-1.3 4-2 7-2V4c-3 0-5.3.7-7 2zM12 6v13"/>',
    'calendar': '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
    'target': '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    'refresh': '<path d="M20 11a8 8 0 0 0-14.5-3.5M4 4v4h4M4 13a8 8 0 0 0 14.5 3.5M20 20v-4h-4"/>',
    'repeat': '<path d="M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3"/>',
    'check': '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
    'tick': '<path d="M5 12.5l4.5 4.5L19 7"/>',
    'flame': '<path d="M12 21a6 6 0 0 0 6-6c0-3-2-5-3.5-7-.3 1.8-1.2 3-2.5 3.5C12 9 12 6 10.5 3 8 6 6 9 6 15a6 6 0 0 0 6 6z"/>',
    'thermo': '<path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z"/><path d="M12 9v8"/>',
    'camera': '<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    'image': '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M3 17l5-5 4 4 3-3 6 6"/>',
    'hospital': '<rect x="4" y="5" width="16" height="16" rx="1.5"/><path d="M12 9v6M9 12h6"/>',
    'link': '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    'toolbox': '<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M9 8V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18M11 12.5h2"/>',
    'more': '<circle cx="5.5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="18.5" cy="12" r="1"/>',
    'back': '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    'reset': '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3.5 4v5h5"/>',
    'exit': '<path d="M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5"/><path d="M10 8l-4 4 4 4M6 12h10"/>',
    'chev-left': '<path d="M15 5l-7 7 7 7"/>',
    'chev-right': '<path d="M9 5l7 7-7 7"/>',
    'flag': '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    'shield': '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
    'noentry': '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
    'heart': '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z"/>',
    'heartbeat': '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z"/><path d="M7 12h2.5l1.5-2.5 2 5 1.5-2.5H17"/>',
    'heart-organ': '<path d="M12 20.5S4.5 16 4.5 10.3A4.2 4.2 0 0 1 9 6.3c1.3 0 2.3.6 3 1.7.7-1.1 1.7-1.7 3-1.7a4.2 4.2 0 0 1 4.5 4C19.5 16 12 20.5 12 20.5z"/><path d="M10 6.5V3.5M14 6.5c0-1.5 1-2.5 2.5-3"/>',
    'scissors': '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="M8 7.5L20 18M8 16.5L20 6"/>',
    'microscope': '<path d="M9.5 3.5l3.6 1.6-2 4.8-3.6-1.6z"/><path d="M8.2 9.2a5 5 0 0 0 .6 7.6 5.5 5.5 0 0 0 8 -1.8M5 21h14M12 20.5v-4"/>',
    'lungs': '<path d="M12 4v7M12 11l-3.5 3M12 11l3.5 3"/><path d="M9.5 8C6.5 8.5 4 14 4 18c0 1.7 1.3 2.5 2.7 2 1.8-.6 2.8-2 2.8-4.2z"/><path d="M14.5 8c3 .5 5.5 6 5.5 10 0 1.7-1.3 2.5-2.7 2-1.8-.6-2.8-2-2.8-4.2z"/>',
    'brain': '<path d="M12 5v14"/><path d="M12 5.5A3 3 0 0 0 6.5 7 3.2 3.2 0 0 0 4.5 11a3.2 3.2 0 0 0 1.5 3.8A3 3 0 0 0 9 19a3 3 0 0 0 3 -1.5"/><path d="M12 5.5A3 3 0 0 1 17.5 7a3.2 3.2 0 0 1 2 4 3.2 3.2 0 0 1-1.5 3.8A3 3 0 0 1 15 19a3 3 0 0 1-3-1.5"/>',
    'baby': '<circle cx="12" cy="8.5" r="4.5"/><path d="M9.5 8.8h.01M14.5 8.8h.01M10.3 11.2c.9.7 2.5.7 3.4 0"/><path d="M6 21a6 6 0 0 1 12 0"/><path d="M12 4a1.6 1.6 0 0 1 1.8 1.2"/>',
    'shuffle': '<path d="M3.5 7h3.5a4 4 0 0 1 3.2 1.6l3.6 4.8A4 4 0 0 0 17 15h3.5M3.5 17H7a4 4 0 0 0 3.2-1.6M13.8 8.6A4 4 0 0 1 17 7h3.5"/><path d="M18 4.5L20.5 7 18 9.5M18 12.5l2.5 2.5-2.5 2.5"/>',
    'bandage': '<g transform="rotate(-45 12 12)"><rect x="2.5" y="8" width="19" height="8" rx="4"/><rect x="9" y="8" width="6" height="8"/><path d="M11 10.5h.01M13 10.5h.01M11 13.5h.01M13 13.5h.01"/></g>',
    'eye': '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    'bone': '<path d="M8 16l8-8"/><circle cx="5.8" cy="15.2" r="2.2"/><circle cx="8.8" cy="18.2" r="2.2"/><circle cx="15.2" cy="5.8" r="2.2"/><circle cx="18.2" cy="8.8" r="2.2"/>',
    'dna': '<path d="M7 3c0 6 10 6 10 12v3M17 3c0 6-10 6-10 12v3"/><path d="M8.2 7.5h7.6M8.2 16.5h7.6"/>',
    'wind': '<path d="M3 9h10a2.5 2.5 0 1 0-2.5-2.5M3 13h15a2.5 2.5 0 1 1-2.5 2.5M3 17h7"/>',
    'xray': '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M12 7v10M8.5 9.5h7M9 12.5h6M9.5 15.5h5"/>',
    'compass': '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    'hand': '<path d="M8 12V6.5a1.5 1.5 0 0 1 3 0V11M11 10.5V4.5a1.5 1.5 0 0 1 3 0V11M14 10V6a1.5 1.5 0 0 1 3 0v6M8 12.5L6.5 11a1.5 1.5 0 0 0-2.2 2l3.2 5.5a5 5 0 0 0 4.4 2.5H14a5 5 0 0 0 5-5v-4"/>',
    'pointer': '<path d="M10 11V5a1.5 1.5 0 0 1 3 0v6M13 10.5a1.5 1.5 0 0 1 3 0V13M16 12a1.5 1.5 0 0 1 3 0v3.5a5.5 5.5 0 0 1-5.5 5.5h-1.2a5 5 0 0 1-4-2L5.5 14.5a1.5 1.5 0 0 1 2.3-1.8L10 14.5"/>',
    'phone': '<path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A16.5 16.5 0 0 1 4.5 5.5a2 2 0 0 1 2-2z"/>',
    'speaker': '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    'map': '<path d="M3.5 6l5.5-2 6 2 5.5-2v14l-5.5 2-6-2-5.5 2z"/><path d="M9 4v14M15 6v14"/>',
    'gear': '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8"/><circle cx="12" cy="12" r="6.5"/>',
    'tooth': '<path d="M7.5 4c-2.5 0-4 2-3.5 4.5.4 2 1.2 3 1.5 5C6 16.5 6.5 20 8 20c1.2 0 1-4 4-4s2.8 4 4 4c1.5 0 2-3.5 2.5-6.5.3-2 1.1-3 1.5-5C20 6 18.5 4 16.5 4c-1.5 0-2.5 1-4.5 1S9 4 7.5 4z"/>',
    'chat': '<path d="M4 5.5h16v10H11l-4.5 4v-4H4z"/><path d="M8 9.5h8M8 12.5h5"/>',
    'ambulance': '<path d="M2.5 17V7.5h11V17M13.5 10.5h4l3 3.5V17h-7M2.5 17h2"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/><path d="M8 9.5v4M6 11.5h4"/>',
    'bed': '<path d="M3 19V6M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6"/><circle cx="7" cy="11.5" r="1.8"/>',
    'magnet': '<path d="M6 3v9a6 6 0 0 0 12 0V3M6 7.5h4M14 7.5h4M6 3h4v4.5H6zM14 3h4v4.5h-4z"/>',
    'puzzle': '<path d="M10 4.5a2 2 0 0 1 4 0V7h4v3.5h-1.5a2 2 0 0 0 0 4H18V18h-4v-1.5a2 2 0 0 0-4 0V18H6v-4h1.5a2 2 0 0 0 0-4H6V7h4z"/>',
    'generic': '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="1.2"/>',
    'dot-red': '<circle cx="12" cy="12" r="7" fill="#D93025" stroke="currentColor" stroke-width="1"/>',
    'dot-blue': '<circle cx="12" cy="12" r="7" fill="#1A73E8" stroke="currentColor" stroke-width="1"/>',
    'dot-yellow': '<circle cx="12" cy="12" r="7" fill="#F9C400" stroke="currentColor" stroke-width="1"/>',
    'dot-green': '<circle cx="12" cy="12" r="7" fill="#2E9E2E" stroke="currentColor" stroke-width="1"/>',
    'dot-purple': '<circle cx="12" cy="12" r="7" fill="#8E44AD" stroke="currentColor" stroke-width="1"/>',
    'dot-orange': '<circle cx="12" cy="12" r="7" fill="#F57C00" stroke="currentColor" stroke-width="1"/>',
    'dot-white': '<circle cx="12" cy="12" r="7" fill="#FFFFFF" stroke="currentColor" stroke-width="1"/>',
    'dot-black': '<circle cx="12" cy="12" r="7" fill="#1A1A1A" stroke="currentColor" stroke-width="1"/>',
    'dot-brown': '<circle cx="12" cy="12" r="7" fill="#8D5B3A" stroke="currentColor" stroke-width="1"/>',
    'sq-red': '<rect x="5" y="5" width="14" height="14" rx="2" fill="#D93025" stroke="currentColor" stroke-width="1"/>',
    'sq-blue': '<rect x="5" y="5" width="14" height="14" rx="2" fill="#1A73E8" stroke="currentColor" stroke-width="1"/>',
    'sq-yellow': '<rect x="5" y="5" width="14" height="14" rx="2" fill="#F9C400" stroke="currentColor" stroke-width="1"/>',
    'sq-green': '<rect x="5" y="5" width="14" height="14" rx="2" fill="#2E9E2E" stroke="currentColor" stroke-width="1"/>',
    'sq-purple': '<rect x="5" y="5" width="14" height="14" rx="2" fill="#8E44AD" stroke="currentColor" stroke-width="1"/>',
    'sq-orange': '<rect x="5" y="5" width="14" height="14" rx="2" fill="#F57C00" stroke="currentColor" stroke-width="1"/>',
    'sq-white': '<rect x="5" y="5" width="14" height="14" rx="2" fill="#FFFFFF" stroke="currentColor" stroke-width="1"/>',
    'sq-black': '<rect x="5" y="5" width="14" height="14" rx="2" fill="#1A1A1A" stroke="currentColor" stroke-width="1"/>',
    'sq-brown': '<rect x="5" y="5" width="14" height="14" rx="2" fill="#8D5B3A" stroke="currentColor" stroke-width="1"/>',
};
export const ICON_NAMES = new Set(Object.keys(ICON_MARKUP));
export const GENERIC_ICON = 'generic';
/** emoji (variation selectors stripped) -> drawn icon. Only mappings where the drawing says what the emoji said. */
export const TOOL_EMOJI_ICON = {
    '\u{1F9EE}': 'calculator', '\u{1F4CB}': 'clipboard', '\u{1F489}': 'syringe', '\u{1F48A}': 'pill', '\u{1F9EA}': 'flask',
    '\u{1FA78}': 'drop', '\u{1F4A7}': 'drop', '\u{1F4CA}': 'bars', '\u{1F4C8}': 'trend', '\u{1F4C9}': 'trenddown',
    '\u{1F6A8}': 'siren', '⚡': 'bolt', '\u{1FA7A}': 'steth', '⚠': 'warning', '⏱': 'clock', '⏰': 'alarm',
    '\u{1F4CF}': 'ruler', '⚖': 'scale', '\u{1F4CD}': 'pin', '\u{1F4DD}': 'note', '\u{1F4C4}': 'note', '\u{1F4D6}': 'book',
    '\u{1F4DA}': 'book', '\u{1F4C5}': 'calendar', '\u{1F3AF}': 'target', '\u{1F504}': 'refresh', '\u{1F503}': 'refresh',
    '\u{1F501}': 'repeat', '✅': 'check', '✓': 'tick', '\u{1F525}': 'flame', '\u{1F321}': 'thermo',
    '\u{1F4F7}': 'camera', '\u{1F5BC}': 'image', '\u{1F3E5}': 'hospital', '\u{1F3E0}': 'home', '\u{1F517}': 'link',
    '\u{1F50D}': 'search', '\u{1F50E}': 'search', '\u{1F9F0}': 'toolbox', '\u{1F6E1}': 'shield', '❤': 'heart',
    '\u{1F493}': 'heartbeat', '✂': 'scissors', '\u{1F6A9}': 'flag', '\u{1F52C}': 'microscope', '\u{1FAC1}': 'lungs',
    '\u{1F9E0}': 'brain', '\u{1F476}': 'baby', '\u{1F500}': 'shuffle', '\u{1FAC0}': 'heart-organ', '\u{1FA79}': 'bandage',
    '\u{1F441}': 'eye', '\u{1F9B4}': 'bone', '\u{1F9EC}': 'dna', '\u{1F4A8}': 'wind', '\u{1FA7B}': 'xray',
    '\u{1F9ED}': 'compass', '✋': 'hand', '\u{1F446}': 'pointer', '\u{1F4DE}': 'phone', '☎': 'phone',
    '\u{1F50A}': 'speaker', '\u{1F5FA}': 'map', '⚙': 'gear', '\u{1F527}': 'gear', '\u{1F6E0}': 'gear',
    '\u{1F9B7}': 'tooth', '\u{1F4AC}': 'chat', '\u{1F691}': 'ambulance', '\u{1F6CF}': 'bed', '\u{1F6CC}': 'bed',
    '\u{1F9F2}': 'magnet', '\u{1F9E9}': 'puzzle',
    // plain colour dots: the colour is data (blood-draw tube tops, grey zone ...), drawn as a filled dot with an ink edge
    '\u{1F534}': 'dot-red', '\u{1F535}': 'dot-blue', '\u{1F7E1}': 'dot-yellow', '\u{1F7E2}': 'dot-green', '\u{1F7E3}': 'dot-purple',
    '\u{1F7E0}': 'dot-orange', '\u26AA': 'dot-white', '\u26AB': 'dot-black', '\u{1F7E4}': 'dot-brown',
    '\u{1F7E5}': 'sq-red', '\u{1F7E6}': 'sq-blue', '\u{1F7E8}': 'sq-yellow', '\u{1F7E9}': 'sq-green', '\u{1F7EA}': 'sq-purple',
    '\u{1F7E7}': 'sq-orange', '\u2B1C': 'sq-white', '\u2B1B': 'sq-black', '\u{1F7EB}': 'sq-brown',
};
const PROHIBITION_EMOJI = {
    '\u{1F6D1}': 'stop', '⛔': 'noentry', '\u{1F6AB}': 'noentry', '❌': 'noentry',
};
// A stop / no-entry emoji is red today. It keeps its drawing and the danger red only when the tool really is a do-not list
// (the consult's Stop page, contraindications, drugs to avoid). Any other tool that borrowed those emoji gets the neutral generic icon.
const PROHIBITION_LABEL = /^(stop\b|do not|contra|avoid|drugs? avoid|enema ci|pitfalls|no-treat|can.t ac|halt meds|no stress)/i;
const PROHIBITION_ID = /(^|-)(stop|contra|contraindications|avoid)(-|$)/;
// Two tools that open a do-not gate under another name: "HyperNa" (Do not give HTS to correct hypernatremia) and "Procainamide" (the WCT procainamide gate).
const PROHIBITION_GATE_ID = /^(hyperna|proc-gate)$/;
const stripVS = (s) => s.replace(/[︎️]/g, '').trim();
/** Which drawn icon a toolbar item gets. Pure: the item's emoji, label and id are only read. */
export function resolveToolIcon(item) {
    const e = stripVS(item.icon);
    const prohibition = PROHIBITION_EMOJI[e];
    if (prohibition) {
        return PROHIBITION_LABEL.test(item.label.trim()) || PROHIBITION_ID.test(item.id) || PROHIBITION_GATE_ID.test(item.id)
            ? { name: prohibition, danger: true }
            : { name: GENERIC_ICON, danger: false };
    }
    return { name: TOOL_EMOJI_ICON[e] ?? GENERIC_ICON, danger: false };
}
/** Build an aria-hidden stroke icon. `cls` carries size and stroke styling (see style.css). */
export function createIcon(name, cls = 'tool-icon', danger = false) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('class', danger ? `${cls} ${cls}--danger` : cls);
    const known = ICON_NAMES.has(name) ? name : GENERIC_ICON;
    svg.setAttribute('data-icon', known);
    svg.innerHTML = ICON_MARKUP[known]; // static markup defined above, never user text
    return svg;
}
