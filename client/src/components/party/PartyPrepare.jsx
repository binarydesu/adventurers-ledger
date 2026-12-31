// What the DM prepares: encounters, NPCs, roll tables and loot.
import {useCallback, useRef, useState} from "react";
import {Npcs} from "../npc/Npcs.jsx";
import {Encounters} from "./Encounters.jsx";
import {RollTables} from "./RollTables.jsx";
import {LootDrops} from "./LootDrops.jsx";

/** `active` is true while the page shows. The parts stay while it does not, so that half filled forms keep their text. */
export function PartyPrepare ({party, sidekicks, onParty, onTreasury, active}) {
	const lootRef = useRef(null);
	const [drops, setDrops] = useState([]);
	const [openedDrop, setOpenedDrop] = useState(null);
	const [npcsAt, setNpcsAt] = useState(0); // goes up with each change of the NPCs
	// The encounters need the list of all monsters and come last. The parts below wait, so that no button moves away.
	const [planned, setPlanned] = useState(false);
	const onReady = useCallback(() => setPlanned(true), []);
	const openDrop = (dropId, show) => {
		setOpenedDrop({id: dropId});
		if (show) lootRef.current?.scrollIntoView({block: "start"});
	};
	return <>
		<Encounters party={party} sidekicks={sidekicks} onParty={onParty} npcsAt={npcsAt} active={active} drops={drops} onDrop={openDrop}
			onReady={onReady} />
		<div hidden={!planned}>
			<Npcs party={party} active={active} onChange={() => setNpcsAt(n => n + 1)} />
			<RollTables party={party} active={active} />
			<div ref={lootRef} className="party-loot"><LootDrops party={party} onTreasury={onTreasury} onDrops={setDrops} opened={openedDrop} /></div>
		</div>
	</>;
}
