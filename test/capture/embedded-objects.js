import "./dom.js";

// With the scripts removed, an <object> or an <embed> is discarded as plugin content unless it is an
// SVG image, a PDF or an HTML document. It was recognised by `.svg` or `.pdf` in its URL, and an
// <object> by an SVG `type` as well. A saved page holds data: URIs, which carry no extension: saving
// it again removed every <embed> and every <object> without a type (seen on a probe page saved twice
// with the CLI, 2026-12-17). An <embed> with a type and a PDF <object> whose URL has no extension
// (`/doc?id=1`) were removed on the first save for the same reason. They are now also recognised by
// the `type` of both elements, PDF included, and by the media type of a data: URI.
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const SVG = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"4\" height=\"4\"></svg>";
const PDF = "%PDF-1.4";
const SVG_DATA_URI = "data:image/svg+xml;base64," + btoa(SVG);
const PDF_DATA_URI = "data:application/pdf;base64," + btoa(PDF);
const KEPT = [
	["an object with an SVG URL", "<object id=\"k1\" data=\"/img/a.svg\"></object>", SVG_DATA_URI],
	["an embed with an SVG URL", "<embed id=\"k2\" src=\"/img/a.svg\">", SVG_DATA_URI],
	["an object with a PDF URL", "<object id=\"k3\" data=\"/doc/a.pdf\"></object>", PDF_DATA_URI],
	["an embed with a PDF URL", "<embed id=\"k4\" src=\"/doc/a.pdf\">", PDF_DATA_URI],
	["an object with an SVG type", "<object id=\"k5\" type=\"image/svg+xml\" data=\"/chart?id=1\"></object>", SVG_DATA_URI],
	["an embed with an SVG type", "<embed id=\"k6\" type=\"image/svg+xml\" src=\"/chart?id=1\">", SVG_DATA_URI],
	["an object with a PDF type", "<object id=\"k7\" type=\"application/pdf\" data=\"/doc?id=1\"></object>", PDF_DATA_URI],
	["an embed with a PDF type", "<embed id=\"k8\" type=\"application/pdf\" src=\"/doc?id=1\">", PDF_DATA_URI],
	["an object with an SVG data: URI", "<object id=\"k9\" data=\"" + SVG_DATA_URI + "\"></object>", SVG_DATA_URI],
	["an embed with a PDF data: URI", "<embed id=\"k10\" src=\"" + PDF_DATA_URI + "\">", PDF_DATA_URI]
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

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function checkPage(content, label) {
	const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
	KEPT.forEach(([elementLabel, element, expectedURL]) => {
		const savedElement = doc.getElementById(getId(element));
		check(elementLabel + label, savedElement && (savedElement.getAttribute("data") || savedElement.getAttribute("src")), expectedURL);
	});
	DISCARDED.forEach(([elementLabel, element]) => check(elementLabel + label, doc.getElementById(getId(element)), null));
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
