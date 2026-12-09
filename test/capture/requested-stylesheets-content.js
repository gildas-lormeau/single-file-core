import "./dom.js";
import { Window } from "npm:happy-dom@21.0.4";

// How `preProcessDoc` in core/helper.js reads the rules of a <style> a script changed and the
// stylesheets adopted by the document. It read them through `cssText`, which loses a var()
// shorthand partly overridden by a longhand (see stylesheet-rules-source-text.js). It now asks the
// page script first, with the request already used for the stylesheets adopted by a shadow root,
// dispatched on the <style> element or on the document, and reads the rules itself only when
// nothing answers: a page whose policy blocks the page script is saved as before. An answer gets
// the rewrite of infinite values the rules read through `cssText` already got.
//
// The page script is played here by a listener on the document. The sheets are plain objects, as in
// disabled-stylesheets.js: the test DOM gives a <style> no sheet a script could have changed.

// the helper keeps the CustomEvent class it finds when it is loaded, and the test DOM only
// dispatches the events of its own window: one window serves the whole suite
const window = new Window();
globalThis.HTMLElement = window.HTMLElement;
globalThis.SVGElement = window.SVGElement;
globalThis.CustomEvent = window.CustomEvent;
const singleFile = await import("../../single-file.js");
const { helper } = singleFile;

const REQUEST_EVENT = "single-file-request-get-adopted-stylesheets";
const RESPONSE_EVENT = "single-file-response-get-adopted-stylesheets";
const MARK = helper.STYLESHEET_ATTRIBUTE_NAME;

let failed = false;

{
	const document = getPage();
	const requestTargets = [];
	const listener = event => {
		requestTargets.push(event.target);
		const adoptedStyleSheets = event.target == document ? ["p{padding:var(--p);padding-left:0}"] : ["p{margin:var(--m);margin-left:5px}", "@media (width<infinity * 1px){a{color:red}}"];
		event.target.dispatchEvent(new window.CustomEvent(RESPONSE_EVENT, { detail: { adoptedStyleSheets } }));
	};
	document.addEventListener(REQUEST_EVENT, listener);
	const { stylesheets, adoptedStyleSheets } = helper.preProcessDoc(document, window, {});
	document.removeEventListener(REQUEST_EVENT, listener);
	check("the rules of a changed style are the ones the page script answers", stylesheets[Number(document.getElementById("changed").getAttribute(MARK))], "p{margin:var(--m);margin-left:5px}\n@media (width<3.40282e38px){a{color:red}}");
	check("the adopted stylesheets of the document are the ones the page script answers", adoptedStyleSheets, ["p{padding:var(--p);padding-left:0}"]);
	check("control: a style no script changed is not asked", requestTargets.includes(document.getElementById("unchanged")), false);
}
{
	const document = getPage();
	const { stylesheets, adoptedStyleSheets } = helper.preProcessDoc(document, window, {});
	check("without an answer the rules of a changed style are read from its sheet", stylesheets[Number(document.getElementById("changed").getAttribute(MARK))], "p { margin-left: 5px; }");
	check("without an answer the adopted stylesheets are read from their rules", adoptedStyleSheets.map(text => text.trim()), ["p { padding-left: 0px; }"]);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function getPage() {
	const document = window.document;
	document.head.innerHTML = "<style id=\"unchanged\"></style><style id=\"changed\"></style>";
	document.body.innerHTML = "<p>text</p>";
	Object.defineProperty(document.getElementById("unchanged"), "sheet", { value: { disabled: false, cssRules: [] } });
	Object.defineProperty(document.getElementById("changed"), "sheet", { value: { disabled: false, cssRules: [{ cssText: "p { margin-left: 5px; }" }] } });
	Object.defineProperty(document, "adoptedStyleSheets", { value: [{ disabled: false, cssRules: [{ cssText: "p { padding-left: 0px; }" }] }], configurable: true });
	return document;
}

function check(label, actual, expected) {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${JSON.stringify(actual)}${ok ? "" : " (expected " + JSON.stringify(expected) + ")"}`);
	failed ||= !ok;
}
