import { capture, captureArchive, helper, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const IMAGE_ATTRIBUTE_NAME = helper.IMAGE_ATTRIBUTE_NAME;
const HIDING_RULE = "{display:none!important}";
const PLACEHOLDER = "data:image/svg+xml,<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"120\" height=\"80\"></svg>";
const NATURAL_SIZE = { width: 120, height: 80 };

let failed = false;

// An image the page displayed and the capture cannot get (a failed request, an answer that is no
// image) was written `src="data:,"` and hidden with `display:none`. Its space collapsed and what
// surrounds it moved: on a page of 28 layouts (size attributes, CSS sizes, aspect-ratio, flex, grid,
// float, table, srcset, picture), with every image refused to the capture, none kept its layout,
// in Chrome 158 and in Firefox 161. The content script now reports the natural size of an image
// that is displayed, and such an image is given a transparent SVG of that size: 27 of the 28
// layouts are then the ones of a save that got the images, in both browsers, in an archive and
// after a second save. The one left is an SVG image with a viewBox and no size, for which the
// browser reports 300x150.
{
	const page = await capturePage("<img id=\"lost\" src=\"lost.png\" alt=\"text\" " + IMAGE_ATTRIBUTE_NAME + "=\"0\">", [{ currentSrc: "https://example.com/lost.png", naturalSize: NATURAL_SIZE }]);
	check("a displayed image that cannot be fetched gets a placeholder of its natural size", getAttribute(page, "lost", "src"), PLACEHOLDER);
	check("no hiding rule is added for it", page.includes(HIDING_RULE), false);
}

// What the content script did not see displayed is hidden as before: an image that was not loaded
// yet has no natural size.
{
	const page = await capturePage("<img id=\"pending\" src=\"lost.png\" " + IMAGE_ATTRIBUTE_NAME + "=\"0\">", [{ currentSrc: "https://example.com/lost.png" }]);
	check("an image without natural size is still emptied", getAttribute(page, "pending", "src"), "data:,");
	check("and hidden", page.includes(HIDING_RULE), true);
}

// An image that was broken on the page shows as broken (see broken-images.js), it is not replaced.
{
	const page = await capturePage("<img id=\"broken\" src=\"lost.png\" " + IMAGE_ATTRIBUTE_NAME + "=\"0\">", [{ currentSrc: "https://example.com/lost.png", broken: true }]);
	check("a broken image is left as it is", getAttribute(page, "broken", "src"), "data:,");
}

// The image the capture did get is untouched.
{
	const page = await capturePage("<img id=\"saved\" src=\"saved.png\" " + IMAGE_ATTRIBUTE_NAME + "=\"0\">", [{ currentSrc: "https://example.com/saved.png", naturalSize: NATURAL_SIZE }]);
	check("control: a fetched image is embedded", getAttribute(page, "saved", "src").startsWith("data:image/png;base64,"), true);
}

// An image may have a srcset and no src. The candidates that cannot be fetched are dropped (see
// srcset-failed-candidates.js), and when none is left the image is given an empty src, which is what
// makes it a lost image like the others. It used to keep `srcset="data:, 2x"`, which the hiding
// rule, naming `src`, never matched: it stayed as a broken image.
{
	const images = [{ currentSrc: "https://example.com/lost.png", naturalSize: NATURAL_SIZE }];
	const page = await capturePage("<img id=\"lost\" srcset=\"lost.png 2x\" sizes=\"100px\" " + IMAGE_ATTRIBUTE_NAME + "=\"0\">", images, { removeAlternativeImages: false });
	check("an image left with empty candidates only gets the placeholder", getAttribute(page, "lost", "src"), PLACEHOLDER);
	check("and loses its srcset and sizes", [getAttribute(page, "lost", "srcset"), getAttribute(page, "lost", "sizes")].join(), ",");
}
{
	const images = [{ currentSrc: "https://example.com/saved.png", naturalSize: NATURAL_SIZE }];
	const page = await capturePage("<img id=\"partial\" src=\"lost.png\" srcset=\"saved.png 2x\" " + IMAGE_ATTRIBUTE_NAME + "=\"0\">", images, { removeAlternativeImages: false });
	check("an image with a candidate that was fetched keeps it", /<img id="partial"[^>]*srcset="data:image\/png;base64,[^"]+ 2x"/.test(page), true);
	check("and gets no placeholder", page.includes("data:image/svg+xml"), false);
}

// In a picture the sources come before the img: an emptied one would be chosen and shown as a
// broken image in place of the placeholder.
{
	const images = [{ currentSrc: "https://example.com/lost.png", naturalSize: NATURAL_SIZE }];
	const page = await capturePage("<picture><source srcset=\"lost.png\" media=\"(min-width: 100px)\"><img id=\"lost\" src=\"lost2.png\" " + IMAGE_ATTRIBUTE_NAME + "=\"0\"></picture>", images, { removeAlternativeImages: false });
	check("in a picture the img gets the placeholder", getAttribute(page, "lost", "src"), PLACEHOLDER);
	check("and the emptied sources are removed", page.includes("<source"), false);
}

// `blockImages` is a request to drop the images: nothing was lost, and the page is left as that
// option always made it.
{
	const page = await capturePage("<img id=\"blocked\" src=\"saved.png\" " + IMAGE_ATTRIBUTE_NAME + "=\"0\">", [{ currentSrc: "https://example.com/saved.png", naturalSize: NATURAL_SIZE }], { blockImages: true });
	check("with blockImages the image is emptied as before", getAttribute(page, "blocked", "src"), "data:,");
	check("and hidden", page.includes(HIDING_RULE), true);
}

// The same in an archive, where nothing is stored for the image.
{
	const content = html("<img id=\"lost\" src=\"lost.png\" " + IMAGE_ATTRIBUTE_NAME + "=\"0\">");
	const pageData = await captureArchive({ [PAGE_URL]: { body: content } }, { url: PAGE_URL, content, images: [{ currentSrc: "https://example.com/lost.png", naturalSize: NATURAL_SIZE }] });
	check("in an archive the image gets the placeholder too", getAttribute(pageData.content, "lost", "src"), PLACEHOLDER);
	check("and no file is stored for it", pageData.resources.images.length, 0);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function capturePage(body, images, options = {}) {
	const content = html(body);
	const resources = {
		[PAGE_URL]: { body: content },
		"https://example.com/saved.png": { body: "PNG saved.png", contentType: "image/png" }
	};
	return capture(resources, { url: PAGE_URL, content, images, ...options });
}

// read through a parser: the placeholder holds the characters a pattern on the markup would stop at
function getAttribute(page, id, name) {
	const element = new globalThis.DOMParser().parseFromString(page, "text/html").getElementById(id);
	return element && element.getAttribute(name);
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
