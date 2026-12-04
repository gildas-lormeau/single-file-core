// {url-last-segment} falls back to the host when the pathname has no last segment. A URL whose
// address ends with two slashes ("https://example.com/docs//") matches neither the pathname nor the
// address pattern, and a third fallback then called .match() on the null it had just tested, so
// formatFilename threw a TypeError, which getPageData() does not catch.

globalThis.window = globalThis;
globalThis.document = {};
globalThis.Document = class Document { };
globalThis.MutationObserver = class MutationObserver { observe() { } };
const { formatFilename } = await import("../../modules/template-formatter.js");

let failed = false;

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}

async function format(filenameTemplate, url) {
	try {
		return (await formatFilename("", null, {
			url,
			title: "Title",
			info: {},
			filenameTemplate,
			filenameReplacementCharacter: "_",
			filenameReplacedCharacters: [],
			filenameReplacementCharacters: [],
			backgroundSave: true,
			filenameMaxLengthUnit: "chars",
			filenameMaxLength: 1024
		})).replace(/\.html$/, "");
	} catch (error) {
		return "threw " + error;
	}
}

const TEMPLATE = "{url-last-segment}.{filename-extension}";
check("the last segment without its extension", await format(TEMPLATE, "https://example.com/docs/page.html"), "page");
check("a trailing slash", await format(TEMPLATE, "https://example.com/docs/"), "docs");
check("the host for an empty pathname", await format(TEMPLATE, "https://example.com/"), "example");
check("the host when the address ends with two slashes", await format(TEMPLATE, "https://example.com/docs//"), "example");
check("the host when the pathname is two slashes", await format(TEMPLATE, "https://example.com//"), "example");

if (failed) {
	Deno.exit(1);
}
