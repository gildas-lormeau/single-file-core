import "./dom.js";

// A script element whose type is not executable holds data, and a page can display it with CSS: the
// code blocks of the Red Hat design system show the <script type="text/plain"> they are given with
// `::slotted(script) { display: inline }`. Every script was removed with blockScripts, so the code
// was missing from the saved page (gildas-lormeau/SingleFile#2122, measured in Chrome 159).
//
// core/helper.js marks the scripts whose text is drawn, which needs layout and cannot be seen here:
// the marker is written in the pages below. The type is checked when the scripts are removed, since
// a page can write the marker on a script of its own.
import { capture, html } from "./common.js";
import * as helper from "../../core/helper.js";

const PAGE_URL = "https://example.com/page.html";
const MARKER = helper.DISPLAYED_SCRIPT_ATTRIBUTE_NAME;
const KEPT_TYPES = ["text/plain", "text/sample-javascript", "text/x-template", "application/json", " Text/Plain ; charset=utf-8"];
const REMOVED_TYPES = [null, "", "module", "importmap", "speculationrules", "text/javascript", "application/javascript", "application/x-javascript",
	"text/ecmascript", "text/javascript1.5", "text/jscript", "text/livescript", " Text/JavaScript ; charset=utf-8"];
const CODE = "a  &&  b\n\tc < d";

let failed = false;

for (const type of KEPT_TYPES) {
	const script = await getSavedScript(type, MARKER);
	check("a displayed script is kept with its text: " + JSON.stringify(type), script && script.textContent, CODE);
	check("its marker is removed: " + JSON.stringify(type), script && script.hasAttribute(MARKER), false);
	check("control: a script that is not displayed is removed: " + JSON.stringify(type), (await getSavedScript(type, "")), null);
}
for (const type of REMOVED_TYPES) {
	check("a script that can run is removed, even marked: " + JSON.stringify(type), (await getSavedScript(type, MARKER)), null);
}
{
	const page = html("<div><template shadowrootmode=\"open\"><script type=\"text/plain\" " + MARKER + ">shadow code</script><script " + MARKER + ">leak(1)</script></template></div>");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, blockScripts: true });
	check("a displayed script is kept in a shadow root", content.includes("shadow code"), true);
	check("a script that can run is removed from a shadow root", content.includes("leak("), false);
	check("no marker is left in a shadow root", content.includes(MARKER), false);
}

console.log(failed ? "FAILED" : "all checks passed");
Deno.exit(failed ? 1 : 0);

async function getSavedScript(type, marker) {
	const page = html("<script id=\"code\" " + (type === null ? "" : "type=\"" + type + "\" ") + marker + ">" + CODE + "</script><p>text</p>");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, blockScripts: true, compressHTML: true });
	return new globalThis.DOMParser().parseFromString(content, "text/html").getElementById("code");
}

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
