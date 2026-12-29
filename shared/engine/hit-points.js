// The hit points that a level gives without a roll.

/** The fixed value of the rules for a hit die: 5 for a d8. */
export const averageHp = faces => Math.floor(faces / 2) + 1;
