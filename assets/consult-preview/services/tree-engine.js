// MedKitt — Tree Engine
// Manages tree traversal: start, navigate, go back, record answers, save/restore.
import { getSlot, saveSlot, closeSlot, createSlot } from './open-consults.js';
export class TreeEngine {
    bindSlot(id) {
        this.slotId = id;
    }
    getSlotId() {
        return this.slotId;
    }
    setDisplayProvider(provider) {
        this.displayProvider = provider;
    }
    constructor(nodes) {
        this.session = null;
        this.displayProvider = null;
        /** The open-consult slot (services/open-consults.ts) this engine saves into. Held by the screen, never read from shared storage. */
        this.slotId = null;
        this.nodes = new Map();
        for (const node of nodes) {
            this.nodes.set(node.id, node);
        }
    }
    /** Start a new tree session from the entry node */
    startTree(treeId, entryNodeId) {
        const entryNode = this.nodes.get(entryNodeId);
        if (!entryNode) {
            throw new Error(`Entry node not found: ${entryNodeId}`);
        }
        this.session = {
            treeId,
            currentNodeId: entryNodeId,
            history: [],
            answers: {},
            startedAt: Date.now(),
        };
        this.saveSession();
        return entryNode;
    }
    /** Get the current node */
    getCurrentNode() {
        if (!this.session)
            return null;
        return this.nodes.get(this.session.currentNodeId) ?? null;
    }
    /** Get the current session */
    getSession() {
        return this.session;
    }
    /** Navigate to a node by selecting an option.
     *  Records the answer and pushes current node to history. */
    selectOption(optionIndex) {
        if (!this.session)
            return null;
        const currentNode = this.nodes.get(this.session.currentNodeId);
        if (!currentNode?.options || optionIndex >= currentNode.options.length) {
            return null;
        }
        const option = currentNode.options[optionIndex];
        // Record the answer (option label keyed by node ID)
        this.session.answers[currentNode.id] = option.label;
        // Push current to history for back navigation
        this.session.history.push(this.session.currentNodeId);
        // Navigate to next node
        this.session.currentNodeId = option.next;
        this.saveSession();
        return this.nodes.get(option.next) ?? null;
    }
    /** Navigate forward via the default `next` pointer (for info nodes) */
    continueToNext() {
        if (!this.session)
            return null;
        const currentNode = this.nodes.get(this.session.currentNodeId);
        if (!currentNode?.next)
            return null;
        // Push current to history
        this.session.history.push(this.session.currentNodeId);
        // Navigate
        this.session.currentNodeId = currentNode.next;
        this.saveSession();
        return this.nodes.get(currentNode.next) ?? null;
    }
    /** Go back one step in the history */
    goBack() {
        if (!this.session || this.session.history.length === 0)
            return null;
        const previousId = this.session.history.pop();
        // Remove the answer for the node we're leaving, unless that node is still on the kept path
        // (a landing on an already-answered card must not lose its answer on Back).
        if (!this.session.history.includes(this.session.currentNodeId)) {
            delete this.session.answers[this.session.currentNodeId];
        }
        this.session.currentNodeId = previousId;
        this.saveSession();
        return this.nodes.get(previousId) ?? null;
    }
    /** Check if we can go back */
    canGoBack() {
        return this.session !== null && this.session.history.length > 0;
    }
    /** Get a node by ID (for lookups) */
    getNode(id) {
        return this.nodes.get(id) ?? null;
    }
    /** Get the module number of the current node */
    getCurrentModule() {
        const node = this.getCurrentNode();
        return node?.module ?? null;
    }
    /** Get all nodes in the tree (for full-tree scanning) */
    getAllNodes() {
        return Array.from(this.nodes.values());
    }
    /** Get how many modules the tree has (max module number) */
    getTotalModules() {
        let max = 0;
        for (const node of this.nodes.values()) {
            if (node.module > max)
                max = node.module;
        }
        return max;
    }
    /** Path-aware section counter.
     *
     *  Returns the rank (1-based position) of the current node's module
     *  within the *ordered list of distinct modules visited on this path*,
     *  plus the total count of distinct modules visited so far.
     *
     *  This guarantees:
     *   - Counter always STARTS at §1/1 (no §0).
     *   - Counter is MONOTONIC along any single path (never goes backwards).
     *   - Counter never overstates progress with a misleading "max possible"
     *     denominator — only modules the user has actually visited count.
     *
     *  Returns null if no session is active or no current node exists. */
    getPathPosition() {
        if (!this.session)
            return null;
        const currentNode = this.getCurrentNode();
        if (!currentNode || typeof currentNode.module !== 'number')
            return null;
        // Build the ordered list of modules visited along the current path.
        // history[] holds the nodeIds of nodes the user already left behind,
        // in chronological order. Append the current node at the end.
        const visitedNodeIds = [...this.session.history, this.session.currentNodeId];
        const distinctModulesInOrder = [];
        for (const nodeId of visitedNodeIds) {
            const node = this.nodes.get(nodeId);
            if (!node || typeof node.module !== 'number')
                continue;
            if (!distinctModulesInOrder.includes(node.module)) {
                distinctModulesInOrder.push(node.module);
            }
        }
        // Rank of the current node's module within that ordered list.
        const rank = distinctModulesInOrder.indexOf(currentNode.module) + 1;
        if (rank < 1)
            return null;
        return { rank, total: distinctModulesInOrder.length };
    }
    /** Jump back to a specific point in the history.
     *  Truncates history to the given index and removes answers after that point. */
    jumpToHistory(index) {
        if (!this.session || index < 0 || index >= this.session.history.length)
            return null;
        const targetId = this.session.history[index];
        // Remove answers for nodes after the target
        const removedIds = this.session.history.slice(index);
        for (const id of removedIds) {
            delete this.session.answers[id];
        }
        // Also remove answer for current node (we're leaving it)
        delete this.session.answers[this.session.currentNodeId];
        // Truncate history to just before the target
        this.session.history = this.session.history.slice(0, index);
        // Set current node to the target
        this.session.currentNodeId = targetId;
        this.saveSession();
        return this.nodes.get(targetId) ?? null;
    }
    /** Jump back to the entry node, clearing all history and answers but keeping session alive */
    goToEntry(entryNodeId) {
        if (!this.session)
            return null;
        this.session.history = [];
        this.session.answers = {};
        this.session.currentNodeId = entryNodeId;
        this.saveSession();
        return this.nodes.get(entryNodeId) ?? null;
    }
    /** Jump directly to any node in the tree (e.g., from a summary page).
     *  Clears history and answers — treats the target as a fresh starting point. */
    jumpToNode(nodeId) {
        if (!this.session)
            return null;
        const node = this.nodes.get(nodeId);
        if (!node)
            return null;
        this.session.history = [];
        this.session.answers = {};
        this.session.currentNodeId = nodeId;
        this.saveSession();
        return node;
    }
    /** Land on a node from search / a link / a pasted route WITHOUT erasing the session ("keep your answers").
     *
     *  Rule (stored shape unchanged, no migration):
     *   - Nothing to lose (history and answers both empty): same as jumpToNode.
     *   - Otherwise `answers` and `history` are kept verbatim. The card the clinician was on is pushed onto
     *     `history` (unless it is already there) so header Back returns to it, then the landed card becomes current.
     *     The pushed card was the active, unanswered one. A leftover answer under its id (the clinician answered it,
     *     then pressed Back, which withdraws the answer but leaves the value until the next step) is removed here,
     *     so a withdrawn answer is never shown as an answered step. The card shows on the path as its title alone.
     *   - Landing on the card already current: no change. Landing on a card already in `history`: it is NOT pushed
     *     again (history never gains a duplicate for it); only the current card changes.
     *   Back walks history from the end as always. Restart (goToEntry) still clears everything. */
    landOnNode(nodeId) {
        if (!this.session)
            return null;
        const node = this.nodes.get(nodeId);
        if (!node)
            return null;
        const s = this.session;
        if (s.history.length === 0 && Object.keys(s.answers).length === 0)
            return this.jumpToNode(nodeId);
        if (s.currentNodeId === nodeId)
            return node;
        const left = s.currentNodeId;
        if (left && !s.history.includes(left)) {
            delete s.answers[left];
            s.history.push(left);
        }
        s.currentNodeId = nodeId;
        this.saveSession();
        return node;
    }
    display(session) {
        if (this.displayProvider)
            return this.displayProvider(session);
        return { title: '', waitingOn: '', lastQuestion: null, lastAnswer: null };
    }
    /** Save the current session into this engine's open-consult slot */
    saveSession() {
        if (this.session && this.slotId) {
            saveSlot(this.slotId, this.session, this.display(this.session), Date.now());
        }
    }
    /** Replace the live session with a copy of `snapshot` and persist it (Reset -> Undo). */
    adoptSession(snapshot) {
        this.session = JSON.parse(JSON.stringify(snapshot));
        this.saveSession();
    }
    /** Restore this engine's slot if it is for this consult.
     *  Returns the current node if the slot exists and is valid, null otherwise. */
    restoreSession(treeId) {
        if (!this.slotId)
            return null;
        const slot = getSlot(this.slotId, Date.now());
        if (!slot || slot.session.treeId !== treeId)
            return null;
        // A brand-new slot has no position yet: the caller starts the consult in it.
        if (slot.session.currentNodeId === '')
            return null;
        // The tree changed under a saved position: drop that slot and start fresh in a new one.
        if (!this.nodes.has(slot.session.currentNodeId)) {
            closeSlot(slot.id, Date.now());
            // Through the capped path: null (none free) is the caller's cue to refuse, not to bypass the cap.
            this.slotId = createSlot(treeId, Date.now())?.id ?? null;
            return null;
        }
        this.session = slot.session;
        // A migrated slot has no display strings yet: fill them on its first restore.
        if (!slot.title)
            this.saveSession();
        return this.nodes.get(slot.session.currentNodeId) ?? null;
    }
    /** Get the answer history as an array of {nodeId, answer} for display */
    getAnswerHistory() {
        if (!this.session)
            return [];
        const result = [];
        for (const nodeId of this.session.history) {
            const answer = this.session.answers[nodeId];
            const node = this.nodes.get(nodeId);
            if (answer !== undefined && node) {
                result.push({
                    nodeId,
                    nodeTitle: node.title,
                    answer: String(answer),
                });
            }
        }
        return result;
    }
}
