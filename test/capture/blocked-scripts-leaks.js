import "./dom.js";

// Three ways a script of the page ended up running in the saved page although blockScripts was on
// (measured in Chrome 158 with the saved pages, 2026-12-09):
// - the filename data is written as JSON into <script type="application/json">, where the
//   serializer escapes nothing: a title holding "</script>" closed the element and what followed
//   became markup. "<" is now written as \u003c, which JSON.parse reads back unchanged;
// - every script carrying the attribute of that element was kept, so a page could mark a script
//   of its own with it. Only the JSON element is kept;
// - the content of an SVG file referenced by a <use> is inlined after the scripts were removed,
//   with the scripts, event handlers and javascript: links of the file. The file a <use>
//   references never runs scripts in the original page, so they are removed whatever the option.
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const SAVED_PAGE_URL = "file:///home/user/page.html";
const ICONS_URL = "https://example.com/icons.svg";
const WHOLE_URL = "https://example.com/whole.svg";
const SCRIPT_URL = "https://example.com/script.svg";
const FILENAME_DATA_OPTIONS = { saveFilenameTemplateData: true, filenameTemplate: "{page-title}.html", filenameMaxLength: 192, filenameReplacementCharacter: "_", filenameReplacedCharacters: [] };
const DATA_ELEMENT = /<script type="?application\/json"? data-single-file-options(?:="")?>(.*?)<\/script>/s;
const ICONS = "<svg xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\">" +
	"<symbol id=\"icon\"><script>leak(1)</script><rect width=\"9\" height=\"9\" onclick=\"leak(2)\" onbegin=\"leak(3)\"/>" +
	"<a href=\"javascript:leak(4)\"><circle r=\"2\"/></a><a xlink:href=\" JavaScript:leak(5)\"><circle r=\"3\"/></a>" +
	"<a href=\"https://example.com/kept\"><circle r=\"4\"/></a></symbol></svg>";
const WHOLE = "<svg xmlns=\"http://www.w3.org/2000/svg\" onload=\"leak(6)\"><script>leak(7)</script><rect width=\"5\" height=\"5\"/></svg>";
const SCRIPT = "<svg xmlns=\"http://www.w3.org/2000/svg\"><script id=\"code\">leak(8)</script></svg>";

let failed = false;

{
	const title = "a</script><script>leak(0)</script><!--<script>";
	const page = html("<p>text</p>", "<title>" + title.replace(/</g, "&lt;") + "</title>");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, blockScripts: true, ...FILENAME_DATA_OPTIONS });
	const data = content.match(DATA_ELEMENT);
	check("the filename data element is written", Boolean(data), true);
	check("it holds no \"<\"", data && data[1].includes("<"), false);
	check("the title is read back as it was", getTitle(data), title);
	check("no script follows it", (content.match(/<script/g) || []).length, 1);
	const saved = await capture({ [PAGE_URL]: { body: content } }, { url: PAGE_URL, content, blockScripts: true, ...FILENAME_DATA_OPTIONS });
	const savedData = saved.match(DATA_ELEMENT);
	check("saved again, the element still holds no \"<\"", savedData && savedData[1].includes("<"), false);
	check("saved again, the title is still the same", getTitle(savedData), title);
}
{
	const page = html("<script data-single-file-options>leak(9)</script><script type=\"text/javascript\" data-single-file-options>leak(10)</script>" +
		"<script type=\"application/json\" data-single-file-options>{\"title\":\"kept\"}</script><script type=\"application/ld+json\">{\"name\":\"kept\"}</script><p>text</p>");
	const content = await capture({ [SAVED_PAGE_URL]: { body: page } }, { url: SAVED_PAGE_URL, content: page, blockScripts: true });
	check("a script marked with the attribute of the filename data is emptied", content.includes("leak("), false);
	check("the JSON element of the filename data is kept", content.includes("{\"title\":\"kept\"}"), true);
	check("control: structured data is kept", content.includes("{\"name\":\"kept\"}"), true);
}
// The event handler attributes. No suite saw them removed before the test DOM listed the handler
// properties as a browser does (see dom.js).
{
	const page = html("<p id=\"html\" onclick=\"leak(11)\" onmouseover=\"leak(12)\" once data-onclick=\"kept\">text</p><svg><rect id=\"svg\" onclick=\"leak(13)\"/></svg>");
	const blocked = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, blockScripts: true });
	check("an event handler attribute is removed with the scripts", blocked.includes("leak("), false);
	check("control: an attribute that only begins like one is kept", / once[ >]/.test(blocked) && /data-onclick="?kept/.test(blocked), true);
	const kept = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, blockScripts: false });
	check("control: it is kept with the scripts", kept.includes("leak(11)") && kept.includes("leak(13)"), true);
}
for (const blockScripts of [true, false]) {
	const label = blockScripts ? "" : " (scripts kept)";
	const page = html("<svg id=\"symbol\"><use href=\"" + ICONS_URL + "#icon\"/></svg><svg id=\"whole\"><use href=\"" + WHOLE_URL + "\"/></svg>" +
		"<svg id=\"script\"><use href=\"" + SCRIPT_URL + "#code\"/></svg>");
	const content = await capture({
		[PAGE_URL]: { body: page },
		[ICONS_URL]: { body: ICONS, contentType: "image/svg+xml" },
		[WHOLE_URL]: { body: WHOLE, contentType: "image/svg+xml" },
		[SCRIPT_URL]: { body: SCRIPT, contentType: "image/svg+xml" }
	}, { url: PAGE_URL, content: page, blockScripts });
	const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
	check("the inlined file brings no code" + label, content.includes("leak("), false);
	check("nor a script element" + label, doc.querySelectorAll("script").length, 0);
	check("control: the symbol is inlined with its content" + label, doc.querySelectorAll("#symbol > defs > symbol circle").length, 3);
	check("control: an ordinary link of the file is kept" + label, content.includes("https://example.com/kept"), true);
	check("control: the whole file is inlined" + label, doc.querySelectorAll("#whole > defs > svg > rect").length, 1);
	check("a fragment that is a script is not inlined" + label, doc.querySelector("#script").children.length, 1);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function getTitle(data) {
	try {
		return JSON.parse(data[1]).title;
	} catch (error) {
		return "not parsed: " + error.message;
	}
}

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
