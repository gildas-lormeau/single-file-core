// The extractor finds the references to the entries by looking for their names in the text of the
// page and of its stylesheets. It used to replace every occurrence, so an address that merely ends
// with the name of an entry was altered as well: the link https://example.com/my-images/1.png of a
// page holding an entry images/1.png was displayed as https://example.com/my-blob:null/..., a dead
// link, and a blocked image left as a link in a stylesheet was lost the same way. A name is now a
// reference only where a URL can begin. The first list holds every form the writer and the
// serialization of a page give to a reference, the second the addresses that must come back intact.
//
// The last check states the limit: a name standing alone in the text of the page is still replaced.

import "./dom-stub.js";
import * as zip from "../../vendor/zip/zip.js";
globalThis.zip = zip;
const { extract } = await import("../../processors/compression/compression-extract.js");

const NAME = "images/1.png";
const DATA_URI = "data:image/png;base64,iVBORw==";
const HTML_REFERENCES = [
	"<img src=images/1.png>",
	"<img src=\"images/1.png\">",
	"<img src='images/1.png'>",
	"<img src = images/1.png>",
	"<img srcset=\"images/1.png 1x, images/1.png 2x\">",
	"<img srcset=\"images/1.png 1x,images/1.png 2x\">",
	"<svg><image xlink:href=images/1.png></image><use href=\"images/1.png#a\"></use></svg>",
	"<p style=\"background:url(images/1.png)\"></p>",
	"<p style=\"background:url(&quot;images/1.png&quot;)\"></p>",
	"<p style='background:url(&#39;images/1.png&#39;)'></p>",
	"<style>p{background:url(images/1.png),url( images/1.png )}</style>",
	"<script>CSS.paintWorklet.addModule(\"images/1.png\")</script>"
];
const CSS_REFERENCES = [
	"a{background:url(images/1.png)}",
	"b{background:url(\"images/1.png\")}",
	"i{background:image-set(\"images/1.png\" 1x,'images/1.png' 2x)}"
];
const HTML_ADDRESSES = [
	"<a href=https://example.com/my-images/1.png>1</a>",
	"<a href=\"https://example.com/images/1.png\">2</a>",
	"<a href=https://example.com/view?file=images/1.png>3</a>",
	"<a href=https://example.com/view?a=1&amp;file=images/1.png>4</a>",
	"<img src=https://example.com/été-images/1.png>"
];
const CSS_ADDRESSES = [
	"u{background:url(https://example.com/images/1.png)}",
	"s{background:url(//example.com/my-images/1.png)}"
];

let failed = false;

const { docContent, resources } = await extractPage();
const stylesheet = resources.find(resource => resource.filename == "stylesheet_0.css").textContent;
HTML_REFERENCES.forEach(reference => check(reference, docContent.includes(reference.replaceAll(NAME, DATA_URI)), true));
CSS_REFERENCES.forEach(reference => check(reference, stylesheet.includes(reference.replaceAll(NAME, DATA_URI)), true));
HTML_ADDRESSES.forEach(address => check(address, docContent.includes(address), true));
CSS_ADDRESSES.forEach(address => check(address, stylesheet.includes(address), true));
check("the stylesheet is inlined", docContent.includes("<link rel=stylesheet href=data:text/css;base64,"), true);
check("the import of a stylesheet is inlined", stylesheet.startsWith("@import \"data:text/css;base64,"), true);
check("the frame is inlined", docContent.includes("<iframe src=data:text/html;base64,"), true);
check("a link ending with the name of a frame", docContent.includes("<a href=https://example.com/frames/0/index.html>"), true);
check("a name alone in the text is still replaced", docContent.includes("<p>see " + DATA_URI + "</p>"), true);

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

async function extractPage() {
	const writer = new zip.ZipWriter(new zip.BlobWriter("application/zip"), { useWebWorkers: false });
	await writer.add("index.html", new zip.TextReader("<!DOCTYPE html><html><head><link rel=stylesheet href=stylesheet_0.css></head><body>" +
		HTML_REFERENCES.join("") + HTML_ADDRESSES.join("") +
		"<iframe src=frames/0/index.html></iframe><a href=https://example.com/frames/0/index.html>5</a><p>see images/1.png</p></body></html>"));
	await writer.add("stylesheet_0.css", new zip.TextReader("@import \"stylesheet_1.css\";" + CSS_REFERENCES.join("") + CSS_ADDRESSES.join("")));
	await writer.add("stylesheet_1.css", new zip.TextReader("p{color:red}"));
	await writer.add("frames/0/index.html", new zip.TextReader("<!DOCTYPE html><p>frame</p>"));
	await writer.add(NAME, new zip.Uint8ArrayReader(new Uint8Array([0x89, 0x50, 0x4E, 0x47])));
	return extract(await writer.close(), { noBlobURL: true, zipOptions: { useWebWorkers: false } });
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
