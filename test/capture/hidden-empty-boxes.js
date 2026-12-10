import "./dom.js";
import { Window } from "npm:happy-dom@21.0.4";

// removeHiddenElements counts an element as hidden when it has opacity 0 or visibility hidden and
// an empty bounding box, and saves it without its content under display: none. Two cases were wrong
// (measured in Chrome 158 with default options, 2026-12-09):
// - in the flow, an empty box still takes room: an empty inline-block with margins holds its line
//   and its margins, a flex or grid item its gap. Hidden, the content after it moved. Such a box is
//   now removed only when it is absolutely or fixed positioned, where it moves nothing;
// - `visibility` is inherited and a descendant can set it back to `visible`: the text of such a
//   descendant of an empty hidden box was removed with the rest. An element with a visible
//   descendant is kept. Opacity cannot be undone by a descendant, so it needs no such test.
// happy-dom has no layout and gives every element an empty box, so only the position and the
// visibility decide here.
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
	<span id="flow-opacity" style="display:inline-block;opacity:0;margin:0 30px"><span id="flow-opacity-content">kept</span></span>
	<div id="flow-visibility" style="visibility:hidden;margin:10px"></div>
	<div id="float-opacity" style="float:left;opacity:0;margin:10px"></div>
	<div id="absolute-opacity" style="position:absolute;opacity:0"><span id="absolute-opacity-content" style="visibility:visible">removed</span></div>
	<div id="fixed-visibility" style="position:fixed;visibility:hidden"><span id="fixed-visibility-content">removed</span></div>
	<div id="absolute-visible-child" style="position:absolute;visibility:hidden"><p><span id="visible-content" style="visibility:visible">kept</span></p><span id="hidden-sibling">hidden</span></div>
	<div id="absolute-counter" style="position:absolute;visibility:hidden;counter-increment:step 5"></div>
	<div id="absolute-counter-reset" style="position:absolute;opacity:0;counter-reset:step"></div>
	<div id="absolute-anchor" style="position:absolute;visibility:hidden;anchor-name:--anchor"></div>
	<div id="absolute-none" style="position:absolute;visibility:hidden;counter-increment:none"></div>
	<input list="choices"><datalist id="choices" style="display:none"><option id="choice" value="one"></option></datalist>
`;

helper.preProcessDoc(document, window, { removeHiddenElements: true });

check("an empty box with opacity 0 in the flow is not marked hidden", marked("flow-opacity", HIDDEN), false);
check("its content is not marked removed", marked("flow-opacity-content", REMOVED), false);
check("an empty box with visibility hidden in the flow is not marked hidden", marked("flow-visibility", HIDDEN), false);
check("a floated one neither", marked("float-opacity", HIDDEN), false);
check("an absolutely positioned empty box with opacity 0 is marked hidden", marked("absolute-opacity", HIDDEN), true);
check("its content is marked removed, whatever its visibility", marked("absolute-opacity-content", REMOVED), true);
check("a fixed empty box with visibility hidden is marked hidden", marked("fixed-visibility", HIDDEN), true);
check("its content is marked removed", marked("fixed-visibility-content", REMOVED), true);
check("with a visible descendant it is not marked hidden", marked("absolute-visible-child", HIDDEN), false);
check("the visible descendant is not marked removed", marked("visible-content", REMOVED), false);
check("nor is its hidden sibling, which takes no room and shows nothing", marked("hidden-sibling", REMOVED), false);
// A box that shows nothing and takes no room can still be read by the rest of the page: it steps or
// resets a counter, or it is the anchor another box is positioned against. Removed, the numbers
// after it changed (5 live, 0 saved) and the anchored box went back to the corner of the page
// (measured in Chrome 158 and Firefox 161, 2026-12-10).
check("an invisible empty box stepping a counter is not marked hidden", marked("absolute-counter", HIDDEN), false);
check("one resetting a counter neither", marked("absolute-counter-reset", HIDDEN), false);
check("one naming an anchor neither", marked("absolute-anchor", HIDDEN), false);
check("control: counter-increment:none changes nothing", marked("absolute-none", HIDDEN), true);
// A datalist is never displayed (the style attribute stands here for the rule of the browser, which
// the test DOM does not have), but its options are the suggestions of the input naming it: marked
// hidden, it was saved empty and the input of the saved page offered nothing (seen 2026-12-10).
check("a datalist is not marked hidden", marked("choices", HIDDEN), false);
check("its options are not marked removed", marked("choice", REMOVED) || marked("choice", HIDDEN), false);

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function marked(id, attributeName) {
	return document.getElementById(id).hasAttribute(attributeName);
}

function check(label, actual, expected) {
	const pass = actual === expected;
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + actual);
	if (!pass) {
		console.log("     expected: " + expected);
		failed = true;
	}
}
