import "./dom.js";

// With the scripts removed, an <object> or an <embed> is discarded as plugin content unless it is an
// SVG image, a PDF or an HTML document. It was recognised by `.svg` or `.pdf` in its URL, and an
// <object> by an SVG `type` as well. A saved page holds data: URIs, which carry no extension: saving
// it again removed every <embed> and every <object> without a type (seen on a probe page saved twice
// with the CLI, 2026-12-17). An <embed> with a type and a PDF <object> whose URL has no extension
// (`/doc?id=1`) were removed on the first save for the same reason. They are now also recognised by
// the `type` of both elements, PDF included, and by the media type of a data: URI.
//
// A page re-saved from an opened archive holds blob: URLs, which say nothing at all: the <object> and
// the <embed> without a type were still removed (CLI, Chromium and Firefox, 2026-12-17). The capture
// now writes the media type of the SVG or PDF file it fetched in the `type` of an element that has
// none, so that the element is recognised whatever its URL becomes.
import { capture, captureArchive, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const SVG = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"4\" height=\"4\"></svg>";
const PDF = "%PDF-1.4";
const SVG_DATA_URI = "data:image/svg+xml;base64," + btoa(SVG);
const PDF_DATA_URI = "data:application/pdf;base64," + btoa(PDF);
const KEPT = [
	["an object with an SVG URL", "<object id=\"k1\" data=\"/img/a.svg\"></object>", SVG_DATA_URI, "image/svg+xml"],
	["an embed with an SVG URL", "<embed id=\"k2\" src=\"/img/a.svg\">", SVG_DATA_URI, "image/svg+xml"],
	["an object with a PDF URL", "<object id=\"k3\" data=\"/doc/a.pdf\"></object>", PDF_DATA_URI, "application/pdf"],
	["an embed with a PDF URL", "<embed id=\"k4\" src=\"/doc/a.pdf\">", PDF_DATA_URI, "application/pdf"],
	["an object with an SVG type", "<object id=\"k5\" type=\"image/svg+xml\" data=\"/chart?id=1\"></object>", SVG_DATA_URI, "image/svg+xml"],
	["an embed with an SVG type", "<embed id=\"k6\" type=\"image/svg+xml\" src=\"/chart?id=1\">", SVG_DATA_URI, "image/svg+xml"],
	["an object with a PDF type", "<object id=\"k7\" type=\"application/pdf\" data=\"/doc?id=1\"></object>", PDF_DATA_URI, "application/pdf"],
	["an embed with a PDF type", "<embed id=\"k8\" type=\"application/pdf\" src=\"/doc?id=1\">", PDF_DATA_URI, "application/pdf"],
	["an object with an SVG data: URI", "<object id=\"k9\" data=\"" + SVG_DATA_URI + "\"></object>", SVG_DATA_URI, null],
	["an embed with a PDF data: URI", "<embed id=\"k10\" src=\"" + PDF_DATA_URI + "\">", PDF_DATA_URI, null]
];
const DISCARDED = [
	["control: a plugin object", "<object id=\"d1\" type=\"application/x-shockwave-flash\" data=\"/movie.swf\"></object>"],
	["control: a plugin embed", "<embed id=\"d2\" src=\"/movie.swf\">"],
	["control: an object of an unknown kind", "<object id=\"d3\" data=\"/thing\"></object>"],
	["control: an embed with another data: URI", "<embed id=\"d4\" src=\"data:application/x-shockwave-flash;base64,AAAA\">"]
];
const PAGE = html(KEPT.concat(DISCARDED).map(([, element]) => element).join(""));
const RESOURCES = {
	[PAGE_URL]: { body: PAGE },
	"https://example.com/img/a.svg": { body: SVG, contentType: "image/svg+xml" },
	"https://example.com/chart?id=1": { body: SVG, contentType: "image/svg+xml" },
	"https://example.com/doc/a.pdf": { body: PDF, contentType: "application/pdf" },
	"https://example.com/doc?id=1": { body: PDF, contentType: "application/pdf" },
	"https://example.com/movie.swf": { body: "SWF", contentType: "application/x-shockwave-flash" },
	"https://example.com/thing": { body: "THING", contentType: "application/octet-stream" }
};

let failed = false;

const saved = await capture(RESOURCES, { url: PAGE_URL, content: PAGE });
checkPage(saved, "");
// The second save starts from the saved file alone: nothing can be fetched again.
checkPage(await capture({ [PAGE_URL]: { body: saved } }, { url: PAGE_URL, content: saved }), " (page saved twice)");

{
	// In an archive the files are stored beside the page, and opening it replaces their names with
	// blob: URLs: the type is what is left to recognise them.
	const { content } = await captureArchive(RESOURCES, { url: PAGE_URL, content: PAGE });
	const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
	check("an archive writes the type of an object", doc.getElementById("k1").getAttribute("type"), "image/svg+xml");
	check("an archive writes the type of an embed", doc.getElementById("k4").getAttribute("type"), "application/pdf");
	check("an archive keeps a type of the page", doc.getElementById("k7").getAttribute("type"), "application/pdf");
}

{
	// The type is the one of the answer, never a guess from the URL: a file that is neither an SVG
	// image nor a PDF gets none, and a type of the page is left as written.
	const page = html("<object id=\"other\" data=\"/doc/b.pdf\"></object><object id=\"typed\" type=\"IMAGE/SVG+XML\" data=\"/img/a.svg\"></object>");
	const content = await capture({ ...RESOURCES, [PAGE_URL]: { body: page }, "https://example.com/doc/b.pdf": { body: "ZIP", contentType: "application/zip" } }, { url: PAGE_URL, content: page });
	const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
	check("control: another kind of file gets no type", doc.getElementById("other").getAttribute("type"), null);
	check("control: a type of the page is not rewritten", doc.getElementById("typed").getAttribute("type"), "IMAGE/SVG+XML");
}

{
	// An SVG file in an <object> or an <embed> is a document of its own, which runs its scripts: with
	// the scripts removed from the page, the saved page still ran them (script element and `onload`
	// attribute, captures by Chromium and Firefox, saved pages opened in Chrome 159 and Firefox,
	// 2026-12-17). The file is now cleaned as the page is, whether it is fetched or already written in
	// the page as a data: URI, which is the case of a page saved before this change. A file that is
	// not an SVG image or a PDF, or that cannot be read as one, is not embedded at all.
	const scriptedSVG = "<?xml-stylesheet href=\"data:text/xsl,x\"?><svg xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" width=\"4\" height=\"4\" onload=\"run()\">" +
		"<rect id=\"kept\" width=\"4\" height=\"4\" fill=\"green\" onclick=\"run()\"/><script>run()</script><a href=\"javascript:run()\"><text>a</text></a><a xlink:href=\" JavaScript:run()\"><text>b</text></a>" +
		"<a id=\"link\" href=\"https://example.com/\"><set attributeName=\"href\" to=\"javascript:run()\"/><animate attributeName=\"href\" values=\"#a; javascript:run()\"/></a>" +
		"<foreignObject><iframe xmlns=\"http://www.w3.org/1999/xhtml\" srcdoc=\"&lt;script&gt;run()&lt;/script&gt;\"></iframe></foreignObject></svg>";
	const xhtml = "<html xmlns=\"http://www.w3.org/1999/xhtml\"><body><script>run()</script></body></html>";
	const page = html(
		"<object id=\"fetched\" data=\"/img/scripted.svg\"></object><embed id=\"embedded\" src=\"/img/scripted.svg\">" +
		"<object id=\"written\" data=\"data:image/svg+xml;base64," + btoa(scriptedSVG) + "\"></object>" +
		"<embed id=\"encoded\" src=\"data:image/svg+xml," + encodeURIComponent(scriptedSVG) + "\">" +
		"<object id=\"clean\" data=\"" + SVG_DATA_URI + "\"></object>" +
		"<object id=\"xhtml\" type=\"image/svg+xml\" data=\"/img/page.svg\"></object>" +
		"<object id=\"broken\" data=\"/img/broken.svg\"></object>" +
		"<object id=\"html\" type=\"image/svg+xml\" data=\"data:text/html,%3Cscript%3Erun()%3C/script%3E\"></object>" +
		"<embed id=\"pdf\" src=\"" + PDF_DATA_URI + "\">");
	const resources = {
		...RESOURCES,
		[PAGE_URL]: { body: page },
		"https://example.com/img/scripted.svg": { body: scriptedSVG, contentType: "image/svg+xml" },
		"https://example.com/img/page.svg": { body: xhtml, contentType: "application/xhtml+xml" },
		"https://example.com/img/broken.svg": { body: "<svg xmlns=\"http://www.w3.org/2000/svg\"><script>run()</script><g>", contentType: "image/svg+xml" }
	};
	const content = await capture(resources, { url: PAGE_URL, content: page, blockScripts: true });
	const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
	const getURL = id => doc.getElementById(id).getAttribute("data") || doc.getElementById(id).getAttribute("src");
	for (const id of ["fetched", "embedded", "written", "encoded"]) {
		const svg = decodeDataURI(getURL(id));
		check("an SVG file loses its scripts (" + id + ")", ["<script", "onload", "onclick", "javascript:", "<iframe", "xml-stylesheet", "run()"].filter(text => svg.toLowerCase().includes(text)), []);
		check("and keeps the rest (" + id + ")", ["id=\"kept\"", "fill=\"green\"", "id=\"link\"", "https://example.com/"].filter(text => !svg.includes(text)), []);
	}
	check("control: an SVG file without script is not rewritten", getURL("clean"), SVG_DATA_URI);
	check("control: a PDF is not rewritten", getURL("pdf"), PDF_DATA_URI);
	check("a file of another kind is not embedded", [getURL("xhtml"), getURL("html")].map(url => !url || url == "data:,"), [true, true]);
	check("an SVG file that cannot be read is not embedded", !getURL("broken") || getURL("broken") == "data:,", true);
	check("no script is left in the saved page", content.includes("run()") || content.includes(btoa("run()").slice(0, 6)) && decodeAll(content).includes("run()"), false);

	const kept = await capture(resources, { url: PAGE_URL, content: page, blockScripts: false });
	check("control: the scripts are kept when the scripts of the page are", decodeAll(kept).includes("<script>run()</script>"), true);

	const archive = await captureArchive(resources, { url: PAGE_URL, content: page, blockScripts: true });
	const files = Object.values(archive.resources).filter(Array.isArray).flat().map(resource => typeof resource.content == "string" ? resource.content : new TextDecoder().decode(new Uint8Array(resource.content)));
	check("an archive stores the SVG file without its scripts", files.filter(file => file.includes("id=\"kept\"")).map(file => file.includes("run()")), [false]);
	check("an archive stores no script", files.some(file => file.includes("run()")) || decodeAll(archive.content).includes("run()"), false);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function checkPage(content, label) {
	const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
	KEPT.forEach(([elementLabel, element, expectedURL, expectedType]) => {
		const savedElement = doc.getElementById(getId(element));
		check(elementLabel + label, savedElement && (savedElement.getAttribute("data") || savedElement.getAttribute("src")), expectedURL);
		check("the type of " + elementLabel + label, savedElement && savedElement.getAttribute("type"), expectedType);
	});
	DISCARDED.forEach(([elementLabel, element]) => check(elementLabel + label, doc.getElementById(getId(element)), null));
}

function decodeDataURI(dataURI) {
	const index = dataURI.indexOf(",");
	const data = decodeURIComponent(dataURI.substring(index + 1));
	return dataURI.substring(0, index).endsWith(";base64") ? new TextDecoder().decode(Uint8Array.from(globalThis.atob(data), character => character.charCodeAt(0))) : data;
}

// The page with every data: URI it holds decoded, to look for a text wherever it is stored.
function decodeAll(content) {
	return content.replace(/data:[a-z/+-]+(?:;base64)?,[^"\s>]*/g, dataURI => {
		try {
			return decodeDataURI(dataURI.replaceAll("&amp;", "&"));
		} catch {
			return dataURI;
		}
	});
}

function getId(element) {
	return element.match(/id="([^"]+)"/)[1];
}

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
