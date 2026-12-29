// Builds the PDF of a character sheet in the browser and starts the download. Nothing goes to the server.
import {downloadFile} from "./download.js";
import {buildSheetPdf, pdfFileName} from "@shared/pdf/sheet-pdf.js";

export const downloadPdfBytes = (bytes, fileName) => downloadFile(fileName, new Blob([bytes], {type: "application/pdf"}));

export function downloadSheetPdf ({char, result, idx, t, toast}) {
	try {
		downloadPdfBytes(buildSheetPdf({char, result, idx, t}), pdfFileName(char.name));
	} catch (e) {
		console.error("PDF export failed", e);
		toast?.(t("pdf.failed"), "error");
	}
}
