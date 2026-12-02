import { capture, captureArchive, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const SAVED = { body: "PNG saved.png", contentType: "image/png" };

let failed = false;

// A srcset candidate that could not be fetched was written `data:, 2x`. That is not one candidate:
// a URL in a srcset ends at whitespace and loses its trailing commas, so `data:, 2x` reads as the
// URL `data:` followed by the URL `2x`. Measured in Chrome 158 and Firefox 161, at pixel ratios 1
// and 2: neither requests `2x`, and both SELECT `data:`. `<img src="saved" srcset="data:, 2x">`
// shows a broken image although its src was saved, and so does a picture whose source holds such a
// candidate; with width descriptors Firefox picks `data:` over a saved candidate at ratio 1. One
// failed candidate broke an image that had a saved fallback. A candidate without content is now
// dropped, and the srcset goes with its last candidate.
{
	const page = await capturePage("<img id=\"probe\" src=\"saved.png\" srcset=\"lost.png 2x\">");
	check("a failed candidate is dropped and the saved src is what is left", [hasAttribute(page, "probe", "srcset"), getAttribute(page, "probe", "src").startsWith("data:image/png;base64,")].join(), "false,true");
}
{
	const page = await capturePage("<img id=\"probe\" srcset=\"saved.png 300w, lost.png 600w\" sizes=\"150px\">");
	check("among several candidates only the failed one is dropped", /^data:image\/png;base64,[^ ]+ 300w$/.test(getAttribute(page, "probe", "srcset")), true);
	check("the sizes stay with the srcset", getAttribute(page, "probe", "sizes"), "150px");
}
{
	const page = await capturePage("<picture><source id=\"source\" srcset=\"lost.png 2x\"><img id=\"probe\" src=\"saved.png\"></picture>");
	check("a source loses a srcset made of failed candidates", hasAttribute(page, "source", "srcset"), false);
	check("and the img keeps its saved src", getAttribute(page, "probe", "src").startsWith("data:image/png;base64,"), true);
}

// With no src and no candidate left, the image has nothing that says it is empty. It is given the
// empty src every other image without content has, which the rule hiding them goes by.
{
	const page = await capturePage("<img id=\"probe\" srcset=\"lost.png 2x\" sizes=\"100px\">");
	check("an image left without candidate nor src gets an empty src", getAttribute(page, "probe", "src"), "data:,");
	check("and loses its srcset and sizes", [hasAttribute(page, "probe", "srcset"), hasAttribute(page, "probe", "sizes")].join(), "false,false");
	check("so that it is hidden", page.includes("{display:none!important}"), true);
}

// Nothing of the form `data:, 2x` is written any more, in a page or in an archive.
{
	const body = "<img src=\"saved.png\" srcset=\"lost.png 2x\"><img srcset=\"lost.png 300w, lost2.png 600w\">";
	const page = await capturePage(body);
	const content = html(body);
	const pageData = await captureArchive({ [PAGE_URL]: { body: content }, "https://example.com/saved.png": SAVED }, { url: PAGE_URL, content, removeAlternativeImages: false });
	check("no empty candidate is written in a page", /data:,\s+[\d.]+[wx]/.test(page), false);
	check("nor in an archive", /data:,\s+[\d.]+[wx]/.test(pageData.content), false);
}

// Control: candidates that are fetched are all kept.
{
	const page = await capturePage("<img id=\"probe\" src=\"saved.png\" srcset=\"saved.png 1x, saved2.png 2x\">", { "https://example.com/saved2.png": SAVED });
	check("control: fetched candidates are kept", /^data:image\/png;base64,[^ ]+ 1x, data:image\/png;base64,[^ ]+ 2x$/.test(getAttribute(page, "probe", "srcset")), true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

// the alternative images are kept, or the srcset would be removed whatever its candidates
function capturePage(body, pageResources = {}) {
	const content = html(body);
	return capture({ [PAGE_URL]: { body: content }, "https://example.com/saved.png": SAVED, ...pageResources }, { url: PAGE_URL, content, removeAlternativeImages: false });
}

function getElement(page, id) {
	return new globalThis.DOMParser().parseFromString(page, "text/html").getElementById(id);
}

function getAttribute(page, id, name) {
	return getElement(page, id).getAttribute(name);
}

function hasAttribute(page, id, name) {
	return getElement(page, id).hasAttribute(name);
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
