// A note that another page of a party starts, for example the report of a fight. It is only in the memory of this tab
// until the DM saves it on the page "Notes".
const drafts = new Map();

export const startNote = (partyId, note) => drafts.set(partyId, note);

/** The started note of a party, or null. The page "Notes" reads it and then drops it. */
export const startedNote = partyId => drafts.get(partyId) || null;

export const dropNote = partyId => drafts.delete(partyId);
