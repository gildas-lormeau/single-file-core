import "./dom.js";

// An SVG file shown as an image runs nothing: the browser draws it and ignores its scripts. But the
// file was saved as it was received, and a stored SVG file is a document as soon as it is opened on
// its own. Measured with the CLI on core 1.33.0 in Chrome 159 and Firefox 162 (2026-12-18), with a
// page showing a scripted SVG file in an <img> and saved without its scripts:
// - the image of the saved page opened in a tab ran the script, with no origin and no storage;
// - the image of an opened archive, opened in the tab, ran it with the origin of the site serving
//   the archive and its storage;
// - the file extracted from the archive and opened from the disk ran it.
// With the scripts removed, every SVG file the capture fetches is now written back from its cleaned
// content, as the files of <object> and <embed> are (`embedded-objects.js`): the images and the
// backgrounds, in a page and in an archive. A file that cannot be read as an SVG image
// is not saved, since nothing can tell what a browser would make of it.
import { capture, captureArchive, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const getSVG = id => "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 4 4\" onload=\"run()\"><view id=\"view\" viewBox=\"0 0 2 2\"/>" +
	"<rect id=\"kept-" + id + "\" width=\"4\" height=\"4\" fill=\"green\" onclick=\"run()\"/><script>run()</script><a href=\"javascript:run()\"><text>a</text></a></svg>";
const PNG = "PNG-BYTES run()";
const NAMES = ["image", "set", "poster", "background", "inline", "attribute", "nested", "fragment", "unlabelled"];
const PAGE = html(
	"<img id=\"image\" src=\"/img/image.svg\">" +
	"<img id=\"set\" srcset=\"/img/set.svg 2x\">" +
	"<video id=\"poster\" poster=\"/img/poster.svg\"></video>" +
	"<div id=\"background\"></div>" +
	"<div id=\"inline\" style=\"background-image: url(/img/inline.svg)\"></div>" +
	"<table><tr><td id=\"attribute\" background=\"/img/attribute.svg\"></td></tr></table>" +
	"<svg><image id=\"nested\" href=\"/img/nested.svg\"/></svg>" +
	"<img id=\"fragment\" src=\"/img/fragment.svg#view\">" +
	"<img id=\"unlabelled\" src=\"/img/unlabelled.svg\">" +
	"<img id=\"broken\" src=\"/img/broken.svg\">" +
	"<img id=\"other\" src=\"/img/other.svg\">" +
	"<img id=\"png\" src=\"/img/picture.png\">",
	"<style>#background { background-image: url(/img/background.svg); }</style>");
const RESOURCES = {
	[PAGE_URL]: { body: PAGE },
	"https://example.com/img/unlabelled.svg": { body: getSVG("unlabelled"), contentType: "application/octet-stream" },
	"https://example.com/img/broken.svg": { body: "<svg xmlns=\"http://www.w3.org/2000/svg\"><script>run()</script><g>", contentType: "image/svg+xml" },
	"https://example.com/img/other.svg": { body: "<html xmlns=\"http://www.w3.org/1999/xhtml\"><body><script>run()</script></body></html>", contentType: "image/svg+xml" },
	"https://example.com/img/picture.png": { body: PNG, contentType: "image/png" }
};
NAMES.filter(name => name != "unlabelled").forEach(name => RESOURCES["https://example.com/img/" + name + ".svg"] = { body: getSVG(name), contentType: "image/svg+xml" });

let failed = false;

{
	const content = await capture(RESOURCES, { url: PAGE_URL, content: PAGE, blockScripts: true });
	const decoded = decodeAll(content);
	// The answer of the server names another kind for `unlabelled.svg`: its data: URI is not an SVG
	// image for a browser, which downloads it when it is opened, and it is left as it is.
	const labelled = NAMES.filter(name => name != "unlabelled");
	check("every SVG file is saved", labelled.filter(name => !decoded.includes("id=\"kept-" + name + "\"")), []);
	check("no script is left in the SVG files of a page", getScripts(decodeAll(content, "image/svg\\+xml").substring(content.length)), []);
	check("control: a file the server gives another kind is left as it is", decoded.includes("id=\"kept-unlabelled\"") && decoded.includes("<script>run()</script>"), true);
	check("a file that cannot be read as an SVG image is not saved", ["broken", "other"].map(id => getAttribute(content, id, "src")), ["data:,", "data:,"]);
	check("control: a file of another kind is not rewritten", decodeDataURI(getAttribute(content, "png", "src")), PNG);

	const kept = await capture(RESOURCES, { url: PAGE_URL, content: PAGE, blockScripts: false });
	check("control: the scripts are kept when the scripts of the page are", NAMES.filter(name => !decodeAll(kept).includes("id=\"kept-" + name + "\" width=\"4\" height=\"4\" fill=\"green\" onclick=\"run()\"")), []);
}

{
	// In an archive the name of the file is what makes it an SVG image when it is opened: a file
	// named `.svg` is cleaned whatever the server called it.
	const archive = await captureArchive(RESOURCES, { url: PAGE_URL, content: PAGE, blockScripts: true });
	const files = getFiles(archive);
	const svgFiles = files.filter(file => file.name.endsWith(".svg"));
	check("an archive stores every SVG file", NAMES.filter(name => !svgFiles.some(file => file.text.includes("id=\"kept-" + name + "\""))), []);
	check("no script is left in the SVG files of an archive", svgFiles.filter(file => getScripts(file.text).length).map(file => file.name), []);
	check("an archive stores no file that cannot be read as an SVG image", files.filter(file => file.text.includes("<g>") || file.text.includes("<body>")).map(file => file.name), []);
	check("control: an archive stores a file of another kind as it is", files.filter(file => file.name.endsWith(".png")).map(file => file.text), [PNG]);
	check("no script is left in the archive but in the file of another kind", files.filter(file => file.text.includes("run(")).map(file => file.name.split(".").pop()), ["png"]);

	const kept = await captureArchive(RESOURCES, { url: PAGE_URL, content: PAGE, blockScripts: false });
	check("control: an archive keeps the scripts when the scripts of the page are", getFiles(kept).filter(file => file.name.endsWith(".svg") && file.text.includes("<script>run()</script>")).length >= NAMES.length - 1, true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function getScripts(text) {
	return ["<script", "onload", "onclick", "javascript:", "run("].filter(value => text.includes(value));
}

function getAttribute(content, id, name) {
	const element = new globalThis.DOMParser().parseFromString(content, "text/html").getElementById(id);
	return element && element.getAttribute(name);
}

function getFiles(archive) {
	return Object.values(archive.resources).filter(Array.isArray).flat().map(resource => ({ name: resource.name, text: typeof resource.content == "string" ? resource.content : new TextDecoder().decode(new Uint8Array(resource.content)) }));
}

function decodeDataURI(dataURI) {
	const index = dataURI.indexOf(",");
	const data = decodeURIComponent(dataURI.substring(index + 1));
	return /;\s*base64\s*$/i.test(dataURI.substring(0, index)) ? new TextDecoder().decode(Uint8Array.from(globalThis.atob(data), character => character.charCodeAt(0))) : data;
}

// The page followed by the decoded content of every data: URI it holds, in an attribute or in a
// style sheet, to look for a text wherever it is stored.
function decodeAll(content, mediaType = "[a-z/+-]+") {
	return content + Array.from(content.matchAll(new RegExp("data:" + mediaType + ";base64,[A-Za-z0-9+/=]+", "g"))).map(match => decodeDataURI(match[0])).join("\n");
}

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
