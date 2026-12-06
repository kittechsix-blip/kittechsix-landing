// myMedKitt — Open consults
// Several consult positions kept at once (one "slot" each), so an interrupted clinician can
// return to exactly where they were. Pure module: no DOM, storage only through storage.ts,
// and every clock reading comes in through a `now` argument so tests control time.
// Holds navigation state and verbatim display snapshots only: no patient identifiers, no labels.
import { storageGet, storageSet, storageRemove } from './storage.js';
export const OPEN_CONSULTS_KEY = 'mymedkitt_open_consults';
/** The pre-slots single saved position. Read once, for migration, then removed. */
const LEGACY_SESSION_KEY = 'em-tree-session';
/** One-shot sessionStorage flags (consumed when read), passed the way medkitt-tree-entry is. */
export const OPEN_FROM_HOME_KEY = 'medkitt-open-from-home'; // value: the slot id tapped on Home
export const OPEN_CAP_MESSAGE_KEY = 'medkitt-open-cap-message';
export const OPEN_CAP_MESSAGE = 'Six consults are open. Close one first.';
export const MAX_OPEN = 6;
export const STALE_MS = 12 * 60 * 60 * 1000;
export const EXPIRE_MS = 24 * 60 * 60 * 1000;
/** Fixed order; the first unused one is assigned. None is red or green (the app reserves those). */
export const SLOT_COLOURS = [
    { name: 'Blue', hex: '#2563EB' },
    { name: 'Purple', hex: '#7C3AED' },
    { name: 'Gold', hex: '#CA8A04' },
    { name: 'Cyan', hex: '#0891B2' },
    { name: 'Slate', hex: '#475569' },
    { name: 'Magenta', hex: '#C026D3' },
];
const MAX_CLOSED = 50;
export function colourName(slot) {
    return (SLOT_COLOURS[slot.colour] ?? SLOT_COLOURS[0]).name;
}
export function colourHex(slot) {
    return (SLOT_COLOURS[slot.colour] ?? SLOT_COLOURS[0]).hex;
}
const SLOT_INK_DARK = '#1E0803';
/** UI only: the ink for text on a slot colour, white or near-black, whichever has more WCAG contrast. A bad hex gets white. */
export function slotInk(hex) {
    const lum = (h) => {
        const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(h || '');
        if (!m)
            return null;
        const lin = (c) => { const v = parseInt(c, 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
        return 0.2126 * lin(m[1]) + 0.7152 * lin(m[2]) + 0.0722 * lin(m[3]);
    };
    const L = lum(hex);
    if (L === null)
        return '#FFFFFF';
    const dark = lum(SLOT_INK_DARK);
    return 1.05 / (L + 0.05) >= (L + 0.05) / (dark + 0.05) ? '#FFFFFF' : SLOT_INK_DARK;
}
/** A slot is empty when it has no history, no answers and is still on the node it started at (a jump makes it non-empty). */
export function isEmptySlot(slot) {
    return (slot.session.history.length === 0 &&
        Object.keys(slot.session.answers).length === 0 &&
        slot.session.currentNodeId === slot.startNodeId);
}
export function isStale(slot, now) {
    return now - slot.touchedAt > STALE_MS;
}
/** `less than 1 min`, `N min`, `N h`, `N h M min`. */
export function formatAge(ms) {
    const mins = Math.floor(Math.max(0, ms) / 60000);
    if (mins < 1)
        return 'less than 1 min';
    if (mins < 60)
        return `${mins} min`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------
function validSession(s) {
    if (!s || typeof s !== 'object')
        return false;
    const o = s;
    return (typeof o['treeId'] === 'string' && o['treeId'] !== '' &&
        typeof o['currentNodeId'] === 'string' &&
        Array.isArray(o['history']) &&
        !!o['answers'] && typeof o['answers'] === 'object' && !Array.isArray(o['answers']) &&
        typeof o['startedAt'] === 'number');
}
function cleanSlot(raw) {
    if (!raw || typeof raw !== 'object')
        return null;
    const o = raw;
    if (typeof o['id'] !== 'string' || o['id'] === '')
        return null;
    if (typeof o['colour'] !== 'number' || !Number.isInteger(o['colour']) || o['colour'] < 0 || o['colour'] >= SLOT_COLOURS.length)
        return null;
    if (typeof o['touchedAt'] !== 'number')
        return null;
    if (!validSession(o['session']))
        return null;
    const str = (v) => (typeof v === 'string' ? v : '');
    const strOrNull = (v) => (typeof v === 'string' ? v : null);
    return {
        id: o['id'],
        colour: o['colour'],
        touchedAt: o['touchedAt'],
        session: o['session'],
        startNodeId: str(o['startNodeId']),
        ...(o['legacy'] === true ? { legacy: true } : {}),
        title: str(o['title']),
        waitingOn: str(o['waitingOn']),
        lastQuestion: strOrNull(o['lastQuestion']),
        lastAnswer: strOrNull(o['lastAnswer']),
    };
}
function write(state) {
    storageSet(OPEN_CONSULTS_KEY, state);
}
function startNodeOf(session) {
    return session.history[0] ?? session.currentNodeId;
}
/** Loads state, migrating the legacy key once. Expired slots are dropped only when `expire` is set (listing); a slot a screen holds is never expired by a save. */
function read(now, expire = false) {
    const raw = storageGet(OPEN_CONSULTS_KEY, undefined);
    let state = { v: 1, slots: [], closed: [] };
    let dirty = false;
    if (raw === undefined || raw === null) {
        // Absent (or unreadable): one-time migration of the legacy single session.
        const legacy = storageGet(LEGACY_SESSION_KEY, null);
        if (legacy !== null) {
            if (validSession(legacy)) {
                state.slots.push({
                    id: `m${now.toString(36)}`,
                    colour: 0,
                    touchedAt: now,
                    session: legacy,
                    startNodeId: startNodeOf(legacy),
                    legacy: true,
                    title: '',
                    waitingOn: '',
                    lastQuestion: null,
                    lastAnswer: null,
                });
                dirty = true;
            }
            storageRemove(LEGACY_SESSION_KEY);
        }
    }
    else if (typeof raw === 'object' && raw['v'] === 1 && Array.isArray(raw['slots'])) {
        const r = raw;
        const seen = new Set();
        for (const s of r['slots']) {
            const c = cleanSlot(s);
            if (c && !seen.has(c.id)) {
                seen.add(c.id);
                state.slots.push(c);
            }
        }
        if (Array.isArray(r['closed']))
            state.closed = r['closed'].filter((x) => typeof x === 'string');
        if (state.slots.length !== r['slots'].length)
            dirty = true;
    }
    if (expire) {
        const kept = state.slots.filter(s => now - s.touchedAt <= EXPIRE_MS);
        if (kept.length !== state.slots.length) {
            state.slots = kept;
            dirty = true;
        }
    }
    if (dirty)
        write(state);
    return state;
}
function positionSigOf(s) {
    return JSON.stringify([s.currentNodeId, s.history, s.answers]);
}
/** Signature of where a session is and what it holds; changes whenever the position or an answer changes. */
export function positionSig(s) {
    return positionSigOf(s);
}
function firstUnusedColour(state) {
    const used = new Set(state.slots.map(s => s.colour));
    for (let i = 0; i < SLOT_COLOURS.length; i++)
        if (!used.has(i))
            return i;
    return state.slots.length % SLOT_COLOURS.length;
}
export function newSlotId(now) {
    return `c${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
/** Colour for a slot created by a save (the two-tabs race can make a seventh): one no non-empty slot uses, else the oldest slot's. */
function upsertColour(state) {
    const live = state.slots.filter(s => !isEmptySlot(s));
    const used = new Set(live.map(s => s.colour));
    for (let i = 0; i < SLOT_COLOURS.length; i++)
        if (!used.has(i))
            return i;
    const oldest = [...live].sort((a, b) => a.touchedAt - b.touchedAt)[0];
    return oldest ? oldest.colour : 0;
}
function blankSlot(id, treeId, colour, now) {
    return {
        id,
        colour,
        touchedAt: now,
        session: { treeId, currentNodeId: '', history: [], answers: {}, startedAt: now },
        startNodeId: '',
        title: '',
        waitingOn: '',
        lastQuestion: null,
        lastAnswer: null,
    };
}
// ---------------------------------------------------------------------------
// API. A consult screen holds its own slot id; nothing here is "the active slot".
// ---------------------------------------------------------------------------
/**
 * Non-empty, unexpired slots: fresh first by touchedAt (newest first), then stale ones. Expired and empty slots are
 * removed from storage, except `keepId`: the slot the calling screen holds (it is empty until the first answer).
 */
export function listOpen(now, keepId = null) {
    const state = read(now, true);
    const keep = state.slots.filter(s => !isEmptySlot(s) || s.id === keepId);
    const live = keep.filter(s => !isEmptySlot(s));
    if (keep.length !== state.slots.length) {
        state.slots = keep;
        write(state);
    }
    const byNewest = (a, b) => b.touchedAt - a.touchedAt;
    const fresh = live.filter(s => !isStale(s, now)).sort(byNewest);
    const stale = live.filter(s => isStale(s, now)).sort(byNewest);
    return [...fresh, ...stale];
}
export function getSlot(id, now) {
    return read(now).slots.find(s => s.id === id) ?? null;
}
/** A new empty slot for a consult, or null when MAX_OPEN non-empty slots already exist. */
export function createSlot(treeId, now) {
    const state = read(now);
    if (state.slots.filter(s => !isEmptySlot(s)).length >= MAX_OPEN)
        return null;
    const slot = blankSlot(newSlotId(now), treeId, firstUnusedColour(state), now);
    state.slots.push(slot);
    write(state);
    return slot;
}
/**
 * Writes the session + display snapshot into slot `id`. Refuses (false) when the stored slot is for a different
 * consult, or when the slot was closed on purpose. A slot that is simply missing (expired, discarded) is re-created
 * under the same id so answers are never dropped. touchedAt moves only if position or answers changed.
 */
export function saveSlot(id, session, display, now) {
    const state = read(now);
    let slot = state.slots.find(s => s.id === id);
    if (!slot) {
        if (state.closed.includes(id))
            return false;
        slot = blankSlot(id, session.treeId, upsertColour(state), now);
        state.slots.push(slot);
    }
    else if (slot.session.treeId !== session.treeId) {
        return false;
    }
    const changed = positionSigOf(session) !== positionSigOf(slot.session);
    if (slot.startNodeId === '')
        slot.startNodeId = startNodeOf(session);
    slot.session = JSON.parse(JSON.stringify(session));
    slot.title = display.title;
    slot.waitingOn = display.waitingOn;
    slot.lastQuestion = display.lastQuestion;
    slot.lastAnswer = display.lastAnswer;
    if (changed)
        slot.touchedAt = now;
    write(state);
    return true;
}
/** True when the slot was closed on purpose (on any screen), so a screen still showing it can say so. */
export function isClosed(id, now) {
    return read(now).closed.includes(id);
}
/** A consult opened at a landing node (search result, deep link) and not yet answered starts there: read-and-leave stays empty. */
export function rebaseStart(id, now) {
    const state = read(now);
    const slot = state.slots.find(s => s.id === id);
    if (!slot || slot.session.history.length > 0 || Object.keys(slot.session.answers).length > 0)
        return;
    if (slot.startNodeId === slot.session.currentNodeId)
        return;
    slot.startNodeId = slot.session.currentNodeId;
    write(state);
}
/** Closes a slot on purpose; its id cannot be revived by a late save from another tab. */
export function closeSlot(id, now) {
    const state = read(now);
    state.slots = state.slots.filter(s => s.id !== id);
    if (!state.closed.includes(id))
        state.closed.push(id);
    if (state.closed.length > MAX_CLOSED)
        state.closed = state.closed.slice(-MAX_CLOSED);
    write(state);
}
/** A screen stops holding a slot: an empty one is discarded (not "closed": a late save may re-create it). */
export function releaseSlot(id, now) {
    const state = read(now);
    const slot = state.slots.find(s => s.id === id);
    if (slot && isEmptySlot(slot)) {
        state.slots = state.slots.filter(s => s.id !== id);
        write(state);
    }
}
/** Another non-empty slot for the same consult, newest first. `exceptId` may be null. */
export function findOtherFor(treeId, exceptId, now) {
    const others = read(now).slots
        .filter(s => s.id !== exceptId && s.session.treeId === treeId && !isEmptySlot(s))
        .sort((a, b) => b.touchedAt - a.touchedAt);
    return others[0] ?? null;
}
/** The migrated legacy slot for this consult, if it has not been taken yet. */
export function findLegacy(treeId, now) {
    return read(now).slots.find(s => s.legacy === true && s.session.treeId === treeId) ?? null;
}
export function clearLegacy(id, now) {
    const state = read(now);
    const slot = state.slots.find(s => s.id === id);
    if (slot && slot.legacy) {
        delete slot.legacy;
        write(state);
    }
}
