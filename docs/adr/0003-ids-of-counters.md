# The first origin of a spell keeps the id of its counter

The play state stores the spent uses of a **Counter** under its id, and a favorite stores this id too. The id of the
counter for a free spell has only the spell, not its origin. So two origins of one spell share one counter by mistake.

The first origin keeps the old id. Each further origin of the same spell gets an id with its origin. When the
character loses the first origin, the next one takes over its spent uses. The same occurs when the character gets a new
origin that the engine reads before the first one: the new origin takes the old id with its spent uses, and the uses of
the other origin are free again. Both cases are rare, and a rest ends them.

We did not choose new ids for all of these counters. With a conversion of the stored characters, each edition and each
backup needs it. Without one, spent uses come back once, and favorites get lost. Do not make the ids uniform later
without a plan for the stored characters.
