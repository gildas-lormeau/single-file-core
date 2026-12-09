import "./dom.js";
import { Window } from "npm:happy-dom@21.0.4";

// The content script records the current value of every input so that the saved page shows what
// the page showed, and the capture writes it in the `value` attribute. For an input without a value
// attribute and with an empty value, that wrote `value=""`: a submit or reset button, which the
// browser labels itself when it has no value attribute, was saved with an empty label (measured on
// 2026-12-09 in Chrome 158 and Firefox 161, `<input type=submit>` saved as `<input type=submit
// value>`). Nothing is recorded for such an input. An input whose value attribute a user or a
// script emptied is still recorded, since its attribute must be overridden.
import { capture, html } from "./common.js";

const singleFile = await import("../../single-file.js");
const { helper } = singleFile;

const VALUE = helper.INPUT_VALUE_ATTRIBUTE_NAME;
const PAGE_URL = "https://example.com/page.html";

let failed = false;

{
	const window = new Window();
	const document = window.document;
	globalThis.HTMLElement = window.HTMLElement;
	globalThis.SVGElement = window.SVGElement;
	document.body.innerHTML = "<input id=\"submit\" type=\"submit\"><input id=\"empty\" type=\"text\"><input id=\"typed\" type=\"text\"><input id=\"cleared\" type=\"text\" value=\"initial\"><input id=\"valued\" type=\"submit\" value=\"Go\">";
	document.getElementById("typed").value = "typed";
	document.getElementById("cleared").value = "";
	const { markedElements } = helper.preProcessDoc(document, window, {});
	const recorded = id => document.getElementById(id).getAttribute(VALUE);
	check("a submit button without a value is not recorded", recorded("submit"), null);
	check("an empty field without a value attribute is not recorded", recorded("empty"), null);
	check("control: a typed value is recorded", recorded("typed"), "typed");
	check("control: a value attribute emptied since is recorded as empty", recorded("cleared"), "");
	check("control: a button with a value is recorded", recorded("valued"), "Go");
	helper.postProcessDoc(document, markedElements);
}
{
	const page = html("<input type=\"submit\"><input type=\"text\" value=\"initial\" " + VALUE + "=\"\"><input type=\"submit\" " + VALUE + "=\"Go\">");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page });
	check("control: the capture writes the recorded values and no other", content.match(/<input[^>]*>/g), ["<input type=\"submit\">", "<input type=\"text\" value>", "<input type=\"submit\" value=\"Go\">"]);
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
