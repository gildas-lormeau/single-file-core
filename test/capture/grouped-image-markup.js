import "./dom.js";

// A grouped duplicate image keeps a transparent placeholder of its size in `src`, and the picture
// comes from a `--sf-img-N` variable. It used to be drawn as a background of the element, with
// nine `background-*` declarations emulating `object-fit` and `object-position`. Measured in
// Chrome 158, Firefox 161 and Safari on 2026-12-10: printed without background graphics (the
// default of the print dialog) such a page lost every grouped image, and an image with its own
// background colour and a padding lost the colour in the padding. With the variable in `content`
// the element stays a replaced image: the saved pages were pixel-identical to the live ones, also
// for images with a shadow or a background, which could not be grouped before.
import { capture, html, helper } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const IMAGE_URL = "https://example.com/image.png";
const IMAGE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 1, 1, 1]);
// the measurements preProcessDoc takes in the live page, which the harness does not have
const IMAGE_DATA = { replaceable: true, size: { pxWidth: 20, pxHeight: 10 } };
const PAGE = html([0, 1, 2].map(index => "<img src=\"" + IMAGE_URL + "\" " + (index == 1 ? "style=\"margin:1px\" " : "") + helper.IMAGE_ATTRIBUTE_NAME + "=\"" + index + "\">").join(""));

let failed = false;

const content = await capture({
	[PAGE_URL]: { body: PAGE },
	[IMAGE_URL]: { body: IMAGE, contentType: "image/png" }
}, { url: PAGE_URL, content: PAGE, groupDuplicateImages: true, images: [IMAGE_DATA, IMAGE_DATA, { size: IMAGE_DATA.size }] });
// the placeholder holds ">" characters, so the images are split on their start tag
const images = content.split("<img ").slice(1);
check("the three images are written", images.length, 3);
check("the picture is stored once for the two grouped images, and once in the third", count(content, "iVBORw0KGgoBAQEB"), 2);
check("one variable holds it", count(content, "--sf-img-0: url("), 1);
check("a grouped image takes the variable as content", /style="?content:\s*var\(--sf-img-\d+\)\s*!important/.test(images[0]), true);
check("nothing is drawn as a background", content.includes("background"), false);
check("the placeholder has the size of the image", images[0].includes("data:image/svg+xml") && /width=(&quot;|")20(&quot;|") height=(&quot;|")10(&quot;|")/.test(images[0]), true);
check("the inline style of the image is kept before the variable", /margin:\s*1px;\s*content:\s*var\(--sf-img-\d+\)\s*!important/.test(images[1]), true);
// The control: an image the page could not measure, or that already has a content of its own
// (preProcessDoc then leaves `replaceable` unset), keeps its picture in `src`.
check("an image that is not replaceable keeps its data in src", images[2].includes("data:image/png;base64,iVBORw0KGgoBAQEB") && !images[2].includes("content"), true);

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function count(text, needle) {
	return text.split(needle).length - 1;
}

function check(label, actual, expected) {
	const pass = actual === expected;
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + actual + (pass ? "" : " (expected " + expected + ")"));
	failed ||= !pass;
}
