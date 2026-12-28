// The new note of a party that nobody saved yet, for example the report of a fight that the page "Initiative" starts. It
// is only in the memory of this tab. The page "Notes" writes each change to it, and drops it after a good save.
const drafts = new Map();

export const keepNote = (partyId, note) => drafts.set(partyId, note);

/** The note of a party that nobody saved yet, or null. */
export const keptNote = partyId => drafts.get(partyId) || null;

export const dropNote = partyId => drafts.delete(partyId);
