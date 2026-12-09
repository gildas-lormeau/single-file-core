import "./dom.js";
import { Window } from "npm:happy-dom@21.0.4";

// removeHiddenElements counts an element as hidden when it has opacity 0 or visibility hidden and
// an empty bounding box. An element with display: contents never has a box, whatever it shows: its
// children are laid out in its place, opacity does not apply to it, and a child can set visibility
// back to visible. Such an element was marked hidden and its visible content removed from the saved
// page. happy-dom has no layout and gives every element an empty box, which is the box a browser
// gives to a display: contents element, so the cases below are marked here as they are in a browser.
// The controls are positioned: an invisible empty box is removed only out of the flow (see
// hidden-empty-boxes.js).
const singleFile = await import("../../single-file.js");
const { helper } = singleFile;

const HIDDEN = helper.HIDDEN_CONTENT_ATTRIBUTE_NAME;
const REMOVED = helper.REMOVED_CONTENT_ATTRIBUTE_NAME;

let failed = false;

const window = new Window();
const document = window.document;
// getElementsInfo falls back to globalThis.HTMLElement and globalThis.SVGElement after the window's
// own, and reads them unguarded; a browser always has both, Deno has neither
globalThis.HTMLElement = window.HTMLElement;
globalThis.SVGElement = window.SVGElement;
document.body.innerHTML = `
	<div id="contents-opacity" style="display:contents;opacity:0"><span id="contents-opacity-content">kept</span></div>
	<div id="contents-visibility" style="display:contents;visibility:hidden"><span id="contents-visibility-content" style="visibility:visible">kept</span></div>
	<div id="empty-opacity" style="position:absolute;opacity:0"><span id="empty-opacity-content">removed</span></div>
	<div id="empty-visibility" style="position:fixed;visibility:hidden"><span id="empty-visibility-content">removed</span></div>
	<div id="none" style="display:none"><span id="none-content">removed</span></div>
`;

helper.preProcessDoc(document, window, { removeHiddenElements: true });

check("a display: contents element with opacity 0 is not marked hidden", marked("contents-opacity", HIDDEN), false);
check("its content is not marked removed", marked("contents-opacity-content", REMOVED), false);
check("a display: contents element with visibility hidden is not marked hidden", marked("contents-visibility", HIDDEN), false);
check("its content is not marked removed", marked("contents-visibility-content", REMOVED), false);
check("control: an empty box with opacity 0 is still marked hidden", marked("empty-opacity", HIDDEN), true);
check("control: its content is still marked removed", marked("empty-opacity-content", REMOVED), true);
check("control: an empty box with visibility hidden is still marked hidden", marked("empty-visibility", HIDDEN), true);
check("control: its content is still marked removed", marked("empty-visibility-content", REMOVED), true);
check("control: a display: none element is still marked hidden", marked("none", HIDDEN), true);
check("control: its content is still marked removed", marked("none-content", REMOVED), true);

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function marked(id, attributeName) {
	return document.getElementById(id).hasAttribute(attributeName);
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
