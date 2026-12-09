import "./dom.js";

// With blockImages, every url() of a stylesheet or a style attribute was replaced by an empty
// resource, including a reference to an element of the page itself: `fill: url(#gradient)`,
// `clip-path: url(#clip)`, `mask`, `filter`, `marker`. These are not images to fetch, and without
// them the shape lost its fill or its clipping. A url() that is only a fragment is left as it is.
import { capture, captureArchive, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const IMAGE_URL = "https://example.com/image.png";
const PAGE = html(
	"<style>.shape { fill: url(#gradient); clip-path: url(\"#clip\"); background-image: url(" + IMAGE_URL + "); }</style>" +
	"<svg><defs><linearGradient id=\"gradient\"><stop offset=\"0\" stop-color=\"red\"/></linearGradient><clipPath id=\"clip\"><circle r=\"5\"/></clipPath>" +
	"<filter id=\"blur\"><feGaussianBlur stdDeviation=\"2\"/></filter></defs>" +
	"<rect class=\"shape\" width=\"9\" height=\"9\" style=\"filter: url(#blur); mask-image: url(" + IMAGE_URL + ")\"/></svg>");
const RESOURCES = { [PAGE_URL]: { body: PAGE }, [IMAGE_URL]: { body: new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), contentType: "image/png" } };

let failed = false;

for (const [label, save] of [["", options => capture(RESOURCES, options)], [" (archive)", async options => (await captureArchive(RESOURCES, options)).content]]) {
	const blocked = compact(await save({ url: PAGE_URL, content: PAGE, blockImages: true, removeUnusedStyles: false }));
	check("a fragment url() of a stylesheet is kept" + label, blocked.includes("fill:url(#gradient)"), true);
	check("a quoted one too" + label, /clip-path:url\("?#clip"?\)/.test(blocked), true);
	check("a fragment url() of a style attribute is kept" + label, blocked.includes("filter:url(#blur)"), true);
	check("control: the images are still blocked" + label, blocked.includes("background-image:url(data:,)") && blocked.includes("mask-image:url(data:,)"), true);
	check("control: no image is saved" + label, blocked.includes("image.png") || blocked.includes("data:image/png"), false);
	const kept = compact(await save({ url: PAGE_URL, content: PAGE, blockImages: false, removeUnusedStyles: false }));
	check("control: without blockImages the fragments were already kept" + label, kept.includes("fill:url(#gradient)") && kept.includes("filter:url(#blur)"), true);
}

function compact(content) {
	return content.replace(/:\s+/g, ":").replace(/;\s+/g, ";");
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
