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

// a caller that passes no referrer used to get the text "undefined"
check("an absent referrer is empty", await format("[{url-referrer}{url-referrer-flat}]", "https://example.com/"), "[]");

if (failed) {
	Deno.exit(1);
}
