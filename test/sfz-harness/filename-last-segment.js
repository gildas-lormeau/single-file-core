// {url-last-segment} is the last segment of the pathname that is not empty, without its extension,
// and the host name when the pathname has none. It used to throw a TypeError on an address ending
// with two slashes ("https://example.com/docs//"), which getPageData() does not catch, to give the
// query or the fragment when the pathname ended with a slash ("?q=1" for "/docs/?q=1"), and to
// mangle the host ("www.example" for "www.example.com", "localhost:3000" with the port).
// %url-segment shares the rule for its last segment: it used to repeat it when the pathname ended
// with a slash, to give the host on an empty pathname and to leave the last segment encoded.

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
const SEGMENTS_TEMPLATE = "(%url-segment<0>)(%url-segment<1>)(%url-segment<2>)(%url-segment<3>).{filename-extension}";
check("the last segment without its extension", await format(TEMPLATE, "https://example.com/docs/page.html"), "page");
check("a segment starting with a dot is kept", await format("page-" + TEMPLATE, "https://example.com/docs/.config"), "page-.config");
check("an encoded segment is decoded", await format(TEMPLATE, "https://example.com/caf%C3%A9.html"), "café");
check("a trailing slash", await format(TEMPLATE, "https://example.com/docs/"), "docs");
// a pathname ending with a slash names a folder: what follows its last dot is not an extension
check("a dotted folder keeps its name", await format(TEMPLATE, "https://example.com/zip.js/"), "zip.js");
check("a dotted file under a dotted folder", await format(TEMPLATE, "https://example.com/v1.2/index.html"), "index");
check("a trailing slash and a query", await format(TEMPLATE, "https://example.com/docs/?q=1"), "docs");
check("a trailing slash and a fragment", await format(TEMPLATE, "https://example.com/docs/#top"), "docs");
check("an address ending with two slashes", await format(TEMPLATE, "https://example.com/docs//"), "docs");
check("the host for an empty pathname", await format(TEMPLATE, "https://www.example.com/"), "www.example.com");
check("the host for an empty pathname and a query", await format(TEMPLATE, "https://example.com/?q=1"), "example.com");
check("the host without its port", await format(TEMPLATE, "http://localhost:3000/"), "localhost");
check("the host when the pathname is two slashes", await format(TEMPLATE, "https://example.com//"), "example.com");

check("segments of a pathname", await format(SEGMENTS_TEMPLATE, "https://example.com/a/b/page.html"), "()(a)(b)(page)");
check("segments of a pathname ending with a slash", await format(SEGMENTS_TEMPLATE, "https://example.com/docs/"), "()(docs)()()");
check("segments of an empty pathname", await format(SEGMENTS_TEMPLATE, "https://example.com/"), "()()()()");
check("segments of dotted folders", await format(SEGMENTS_TEMPLATE, "https://example.com/zip.js/v1.2/"), "()(zip.js)(v1.2)()");
check("segments are decoded", await format(SEGMENTS_TEMPLATE, "https://example.com/a%20b/caf%C3%A9.html"), "()(a b)(café)()");

// an encoded dot is a dot: the last segment kept the extension it hides, the segment function removed it
check("an encoded dot before the extension", await format(TEMPLATE, "https://example.com/x/name%2Etxt"), "name");
check("the same segment by its position", await format("%url-segment<2>", "https://example.com/x/name%2Etxt"), "name");

if (failed) {
	Deno.exit(1);
}
