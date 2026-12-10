// The variables giving a part of the address are percent-decoded, as {url-href} and {url-pathname}
// are: {url-search}, {url-hash}, {url-username} and {url-password} used to be left encoded, so a
// space was written "%20" in an infobar and "％20" in a file name. The search string keeps the
// encoding of its reserved characters ("%26" inside a value must not become a separator); the three
// others are single components and are decoded entirely. A malformed sequence leaves the value as
// it is.

globalThis.window = globalThis;
globalThis.document = {};
globalThis.Document = class Document { };
globalThis.MutationObserver = class MutationObserver { observe() { } };
const { evalTemplate } = await import("../../modules/template-formatter.js");

let failed = false;

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}

function format(template, url) {
	return evalTemplate(template, { url, title: "Title", info: {}, filenameReplacementCharacter: "_" });
}

const URL_ENCODED = "https://jo%20hn:pw%40d@example.com/page?q=x%20y&r=a%26b#chap%20ter%C3%A9";
check("the search string", await format("{url-search}", URL_ENCODED), "q=x y&r=a%26b");
check("the hash", await format("{url-hash}", URL_ENCODED), "chap teré");
check("the user name", await format("{url-username}", URL_ENCODED), "jo hn");
check("the password", await format("{url-password}", URL_ENCODED), "pw@d");
check("a malformed hash is left as it is", await format("{url-hash}", "https://example.com/#100%ZZ"), "100%ZZ");
check("a malformed search string is left as it is", await format("{url-search}", "https://example.com/?rate=100%ZZ"), "rate=100%ZZ");
// one escape that cannot be decoded left the whole value encoded: the others are decoded
const URL_MALFORMED = "https://example.com/caf%C3%A9/%E0%A4%A?x=%C3%A9&y=%E0%A4%A#%C3%A9%E0%A4%A";
check("the search string around a malformed escape", await format("{url-search}", URL_MALFORMED), "x=é&y=%E0%A4%A");
check("the hash around a malformed escape", await format("{url-hash}", URL_MALFORMED), "é%E0%A4%A");
check("the path around a malformed escape", await format("{url-pathname-flat}", URL_MALFORMED), "_café_%E0%A4%A");
check("an escape cut after a decoded one", await format("{url-hash}", "https://example.com/#%C3%A9%C3"), "é%C3");
check("a reserved character stays encoded in the search string", await format("{url-search}", "https://example.com/?a=%26%C3&b=%C3%A9"), "a=%26%C3&b=é");
check("the function decodes around a malformed escape", await format("%decode-uri-component<%C3%A9%E0%A4>", "https://example.com/"), "é%E0%A4");

// a caller that passes no referrer used to get the text "undefined"
check("an absent referrer is empty", await format("[{url-referrer}{url-referrer-flat}]", "https://example.com/"), "[]");

if (failed) {
	Deno.exit(1);
}
