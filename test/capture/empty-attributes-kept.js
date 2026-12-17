import "./dom.js";

// The HTML compression removed an empty `class`, `id`, `style`, `lang` or `dir` attribute. An empty
// attribute is still an attribute: `[class]`, `:not([class])` and `[id=""]` see it, and `lang=""`
// stops the language of an ancestor from being inherited, so `:lang()` rules changed their matches
// in the saved page (measured in Chrome 158 with default options, 2026-12-09). They are kept.
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const PAGE = html(
	"<style>p:not([class]) { color: red; } [id=\"\"] { margin: 1px; } p:lang(en) { padding: 1px; } form[method=\"get\"] { display: grid; } [class^=\"icon-\"] { display: inline-block; }</style>" +
	"<div lang=\"en\"><p class=\"\" id=\"\" lang=\"\" dir=\"\" style=\"\">empty</p><p class=\"  \">spaces</p><p>bare</p><p class=\"named\">named</p></div>" +
	"<form id=\"search\" method=\"get\"><input type=\"search\"></form><form id=\"upper\" method=\"GET\"></form><form id=\"implicit\"></form>" +
	"<span id=\"icon\" class=\" icon-home\">Home</span><span id=\"return\" class=\"a&#13;b\" title=\"c&#13;d\" data-note=\"e&#13;\">Return</span>");

let failed = false;

for (const compressHTML of [true, false]) {
	const label = compressHTML ? "" : " (HTML not compressed)";
	const content = await capture({ [PAGE_URL]: { body: PAGE } }, { url: PAGE_URL, content: PAGE, compressHTML, removeUnusedStyles: false });
	const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
	const [emptyElement, spacesElement, bareElement, namedElement] = doc.querySelectorAll("p");
	check("empty class, id, lang, dir and style attributes are kept" + label, ["class", "id", "lang", "dir", "style"].map(name => emptyElement.getAttribute(name)), ["", "", "", "", ""]);
	check("a class attribute holding only spaces is kept" + label, spacesElement.hasAttribute("class"), true);
	check("control: no attribute is added" + label, bareElement.attributes.length, 0);
	check("a class prefix selector still excludes a leading space" + label, doc.getElementById("icon").matches("[class^=\"icon-\"]"), false);
	check("a carriage return in a class is kept" + label, doc.getElementById("return").getAttribute("class"), "a\rb");
	// The HTML parser turns a literal CR into LF, whatever the attribute: it is written as a character reference.
	check("no attribute contains a literal CR for the HTML parser to turn into LF" + label, content.includes("\r"), false);
	check("a carriage return in other attributes is kept" + label, ["title", "data-note"].map(name => doc.getElementById("return").getAttribute(name)), ["c\rd", "e\r"]);
	check("control: a class name is kept" + label, namedElement.getAttribute("class"), "named");
	// GET is the default submission method, but a stylesheet can select the explicit attribute.
	check("the search form still matches the method selector" + label, doc.getElementById("search").matches("form[method=\"get\"]"), true);
	check("the form method keeps its original case" + label, doc.getElementById("upper").getAttribute("method"), "GET");
	check("control: no method is added to a form" + label, doc.getElementById("implicit").hasAttribute("method"), false);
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
