import "./dom.js";
import { Window } from "npm:happy-dom@21.0.4";

// A script can switch a stylesheet off with `sheet.disabled = true`, which leaves no trace in the
// markup: a theme the page had switched off was saved as active, for a <style>, a <link>, a style
// of a shadow root and an adopted stylesheet (measured in Chrome 158 with default options,
// 2026-12-09). The content script now marks the style and link elements whose sheet is disabled
// and skips the disabled adopted stylesheets; the capture leaves the marked elements out, as it
// already did for a link with the `disabled` attribute.
import { capture, html } from "./common.js";

const singleFile = await import("../../single-file.js");
const { helper } = singleFile;

const DISABLED = helper.DISABLED_STYLESHEET_ATTRIBUTE_NAME;
const PAGE_URL = "https://example.com/page.html";
const SHEET_URL = "https://example.com/sheet.css";

let failed = false;

{
	const window = new Window();
	const document = window.document;
	globalThis.HTMLElement = window.HTMLElement;
	globalThis.SVGElement = window.SVGElement;
	document.head.innerHTML = "<style id=\"off\">p{color:red}</style><style id=\"on\">p{color:green}</style>";
	document.body.innerHTML = "<p>text</p>";
	// the sheet of the test DOM does not carry the flag a browser sets: the element is given the object a browser would give
	Object.defineProperty(document.getElementById("off"), "sheet", { value: { disabled: true, cssRules: [] } });
	Object.defineProperty(document.getElementById("on"), "sheet", { value: { disabled: false, cssRules: [] } });
	Object.defineProperty(document, "adoptedStyleSheets", { value: [{ disabled: true, cssRules: [{ cssText: "p{color:red}" }] }, { disabled: false, cssRules: [{ cssText: "p{color:blue}" }] }] });
	const { markedElements, adoptedStyleSheets } = helper.preProcessDoc(document, window, {});
	check("a style whose sheet is disabled is marked", document.getElementById("off").hasAttribute(DISABLED), true);
	check("control: an active style is not marked", document.getElementById("on").hasAttribute(DISABLED), false);
	check("a disabled adopted stylesheet is not read", adoptedStyleSheets.map(text => text.trim()), ["p{color:blue}"]);
	helper.postProcessDoc(document, markedElements);
	check("the mark is removed from the page after the capture", document.getElementById("off").hasAttribute(DISABLED), false);
}
for (const removeUnusedStyles of [true, false]) {
	const label = removeUnusedStyles ? "" : " (unused styles kept)";
	const page = html("<div><style " + DISABLED + ">p{color:blue}</style><p>text</p><p>last</p></div>",
		"<style>p{color:green}</style><style " + DISABLED + ">p{color:red}</style><link rel=\"stylesheet\" " + DISABLED + " href=\"" + SHEET_URL + "\"><style>div>p:nth-child(2){margin:1px}</style>");
	let requested = false;
	const content = await capture({
		[PAGE_URL]: { body: page }, [SHEET_URL]: {
			get body() {
				requested = true;
				return "p{color:red}";
			}, contentType: "text/css"
		}
	}, { url: PAGE_URL, content: page, removeUnusedStyles, compressCSS: true });
	check("the rules of a disabled style are not saved" + label, content.includes("color:red") || content.includes("color:blue"), false);
	check("the rule they would have overridden is kept" + label, content.includes("p{color:green}"), true);
	check("a disabled link is not fetched" + label, requested, false);
	check("the mark is not left in the saved page" + label, content.includes(DISABLED), false);
	check("a disabled style in the body keeps the positions of its siblings" + label, content.includes("div>p:nth-child(2){margin:1px}") && /<div><style><\/style><p>/.test(content), true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
