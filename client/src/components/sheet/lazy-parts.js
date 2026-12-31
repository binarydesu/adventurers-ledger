// The parts of the sheet that not every player opens. The browser loads each one only when somebody needs it.
import {lazyComponent, part} from "../../lib/parts.jsx";

const companions = part(() => import("./Companions.jsx"));
export const CompanionsTab = lazyComponent(companions, "CompanionsTab");

const wildShape = part(() => import("./WildShape.jsx"));
export const FormHpBox = lazyComponent(wildShape, "FormHpBox");
export const WildShapePanel = lazyComponent(wildShape, "WildShapePanel");

export const FoundryDialog = lazyComponent(part(() => import("./FoundryDialog.jsx")), "FoundryDialog", {dialog: true});
export const ItemDialog = lazyComponent(part(() => import("../ItemDialog.jsx")), "ItemDialog", {dialog: true});
export const MovementDialog = lazyComponent(part(() => import("./MovementDialog.jsx")), "MovementDialog", {dialog: true});
export const OfficialSheetDialog = lazyComponent(part(() => import("./OfficialSheetDialog.jsx")), "OfficialSheetDialog", {dialog: true});
export const SourcesDialog = lazyComponent(part(() => import("../sources/SourcePicker.jsx")), "SourcesDialog", {dialog: true});
