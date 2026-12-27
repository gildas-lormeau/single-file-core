import "./dom.js";

// An SVG file referenced by a <use> can take its colours from the page: lit.dev draws its logo from
// /images/logo.svg, whose paths read fill="var(--lit-logo-text-color, black)", and sets these
// custom properties in its dark theme. The file is fetched and inlined with the other resources,
// after the unused-styles pass, so when that pass ran nothing in the page read the properties yet:
// their declarations were removed and the logo was saved with its fallback colours. When the page
// references another SVG file, the custom properties are now pruned after the resources are
// inlined. A page without such a reference is pruned before the fetches as before, which
// custom-property-pruning.js checks.
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const SPRITE_URL = "https://example.com/sprite.svg";
const LEGACY_SPRITE_URL = "https://example.com/legacy.svg";
const ICON_URL = "https://example.com/unused.png";
const IMAGE = new Uint8Array(16).fill(0x21);
const SPRITE = "<svg xmlns=\"http://www.w3.org/2000/svg\"><symbol id=\"logo\" viewBox=\"0 0 40 40\"><rect width=\"40\" height=\"40\" fill=\"var(--sprite-color, red)\"/></symbol></svg>";
const LEGACY_SPRITE = "<svg xmlns=\"http://www.w3.org/2000/svg\"><symbol id=\"legacy\" viewBox=\"0 0 40 40\"><rect width=\"40\" height=\"40\" stroke=\"var(--legacy-color, red)\"/></symbol></svg>";
const STYLE = "<style>:root { --base: green; --sprite-color: var(--base); --legacy-color: green; --unused: url(" + ICON_URL + "); --unread: blue }</style>";

let failed = false;
let iconRequests;

{
	const content = await capturePage("<svg width=\"40\" height=\"40\"><use href=\"" + SPRITE_URL + "#logo\"/></svg>" +
		"<svg width=\"40\" height=\"40\"><use xlink:href=\"" + LEGACY_SPRITE_URL + "#legacy\"/></svg>");
	check("the file is inlined with its var()", content.includes("var(--sprite-color, red)"), true);
	check("the file referenced through xlink:href is inlined too", content.includes("var(--legacy-color, red)"), true);
	check("the custom property read by the inlined file is kept", /--sprite-color:\s*var\(--base\)/.test(content), true);
	check("the custom property it reads in turn is kept", /--base:\s*green/.test(content), true);
	check("the custom property read through xlink:href is kept", /--legacy-color:\s*green/.test(content), true);
	check("a custom property nothing reads is still removed", content.includes("--unread"), false);
	check("and so is one holding a resource", content.includes("--unused"), false);
	// Waiting for the file meant fetching every resource declared that way: the LinkedIn feed, which
	// takes its icons from another file, had 270 of them (2026-12-27). An SVG file can read a colour,
	// a reference to a gradient or a property leading to one, not an image of the page: a property
	// holding only the URL of a resource is removed before the fetches.
	check("a resource nothing reads is not fetched", iconRequests, 0);
}

{
	const content = await capturePage("<svg width=\"40\" height=\"40\"><use href=\"" + SPRITE_URL + "#logo\"/></svg><p>text</p>", "p { background: var(--used) } :root { --used: url(" + ICON_URL + "); --sprite-color: url(#gradient) }");
	check("control: a resource the page reads is fetched", iconRequests, 1);
	check("control: and kept", content.includes("--used"), true);
	check("control: a reference to a gradient read by the file is kept", /--sprite-color:\s*url\("?#gradient/.test(content), true);
}

// The control: a reference inside the page is no reason to wait, and the page is pruned as before.
{
	const content = await capturePage("<svg width=\"40\" height=\"40\"><defs><symbol id=\"local\"><rect width=\"40\" height=\"40\" fill=\"var(--sprite-color, red)\"/></symbol></defs><use href=\"#local\"/></svg>");
	check("control: a property read by a symbol of the page is kept", /--sprite-color:\s*var\(--base\)/.test(content), true);
	check("control: a property nothing reads is removed", content.includes("--legacy-color"), false);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function capturePage(body, style = "") {
	iconRequests = 0;
	return capture({
		[SPRITE_URL]: { body: SPRITE, contentType: "image/svg+xml" },
		[LEGACY_SPRITE_URL]: { body: LEGACY_SPRITE, contentType: "image/svg+xml" },
		[ICON_URL]: { body: IMAGE, contentType: "image/png", onRequest: () => iconRequests++ }
	}, { url: PAGE_URL, content: html(STYLE.replace("</style>", style + "</style>") + body), removeUnusedStyles: true, blockScripts: true });
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
