import { capture, helper, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const IMAGE_ATTRIBUTE_NAME = helper.IMAGE_ATTRIBUTE_NAME;
const HIDING_RULE = "{display:none!important}";

let failed = false;

// An image left without content gets `src="data:,"`, and a rule added to the page hid every such
// image with `display:none`. The rule exists for an image the page displayed and the capture could
// not save: Firefox draws an icon for it. An image that was already broken on the page (a 404) went
// through the same rule, and that changed the layout: a broken image keeps its box and still counts
// as a flex item, so on blog.dera.page the `column-gap` of the logo disappeared with it and the
// title moved by 8.8px. Browsers render `data:,` exactly as they render a 404 (measured in Chrome 158
// and Firefox 161), so the image the content script reports as broken is now marked and left out of
// the rule, and the saved page shows what the page showed.
{
	const images = [{ currentSrc: "https://example.com/missing.png", broken: true }];
	const page = await capturePage("<img id=\"logo\" src=\"missing.png\" alt=\"\" height=\"35\" " + IMAGE_ATTRIBUTE_NAME + "=\"0\">", images);
	check("a broken image that cannot be fetched is emptied and marked", /<img id="logo"[^>]*src="data:,"[^>]*data-sf-broken/.test(page), true);
	check("no hiding rule is added for it", page.includes(HIDING_RULE), false);
}

// The image the page displayed and the capture could not get is still hidden.
{
	const images = [{ currentSrc: "https://example.com/missing.png" }];
	const page = await capturePage("<img id=\"photo\" src=\"missing.png\" " + IMAGE_ATTRIBUTE_NAME + "=\"0\">", images);
	check("a displayed image that cannot be fetched is emptied without the mark", /<img id="photo"[^>]*src="data:,"/.test(page) && !/<img[^>]*data-sf-broken/.test(page), true);
	check("the hiding rule is added and leaves the marked images out", page.includes("img[src=\"data:,\"]:not([data-sf-broken]),source[src=\"data:,\"]" + HIDING_RULE), true);
}

// Both on one page: the rule is there for the second image and must not reach the first.
{
	const images = [{ currentSrc: "https://example.com/missing.png", broken: true }, { currentSrc: "https://example.com/gone.png" }];
	const page = await capturePage(
		"<img id=\"logo\" src=\"missing.png\" " + IMAGE_ATTRIBUTE_NAME + "=\"0\">" +
		"<img id=\"photo\" src=\"gone.png\" " + IMAGE_ATTRIBUTE_NAME + "=\"1\">", images);
	check("the broken image is marked next to an image that is not", /<img id="logo"[^>]*data-sf-broken/.test(page) && !/<img id="photo"[^>]*data-sf-broken/.test(page), true);
	check("the rule is added", page.includes(":not([data-sf-broken])"), true);
}

// The page failed to load the image and the capture gets it (an image an extension blocked, a
// server that answered late): it is embedded as before, and the mark, which only says how to treat
// an empty source, does not stay.
{
	const images = [{ currentSrc: "https://example.com/small.png", broken: true }];
	const page = await capturePage("<img id=\"logo\" src=\"small.png\" " + IMAGE_ATTRIBUTE_NAME + "=\"0\">", images);
	check("a broken image the capture can fetch is embedded", /<img id="logo"[^>]*src="data:image\/png;base64,/.test(page), true);
	check("it loses the mark", /<img[^>]*data-sf-broken/.test(page), false);
}

// A broken image without alternative text nor size has an empty box, and `removeHiddenElements`
// empties such an image without requesting it. It stays a flex item on the page, so it is marked
// too; it is still not requested.
{
	const requested = [];
	const images = [{ currentSrc: "https://example.com/small.png", broken: true, size: { pxWidth: 0, pxHeight: 0 } }];
	const page = await capturePage("<img id=\"logo\" src=\"small.png\" " + IMAGE_ATTRIBUTE_NAME + "=\"0\">", images, { removeHiddenElements: true }, requested);
	check("a broken image with an empty box is emptied and marked", /<img id="logo"[^>]*src="data:,"[^>]*data-sf-broken/.test(page), true);
	check("it is not requested", requested.includes("small.png"), false);
	check("no hiding rule is added for it", page.includes(HIDING_RULE), false);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function capturePage(body, images, options = {}, requested = []) {
	const content = html(body);
	const resources = {
		[PAGE_URL]: { body: content },
		"https://example.com/small.png": { body: "PNG small.png", contentType: "image/png", onRequest: () => requested.push("small.png") }
	};
	return capture(resources, { url: PAGE_URL, content, images, ...options });
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
