// The parts of the pages that the hosted edition and the server edition have from the Ledger itself. The page of a 5etools
// site has `site.jsx` in place of this file, with the same exports. `client/vite.config.js` chooses behind the name `@edition`.
export {useOwnFilter as useListFilter} from "../components/ListFilter.jsx";

/** The text of an entry of the rules data. `children` is the text as the Ledger shows it. */
export const EntryText = ({children}) => children;

/** Whether a window that is not from the Ledger has the keyboard. */
export const otherWindowOpen = () => false;
