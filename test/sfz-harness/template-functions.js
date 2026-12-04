// The text and condition functions of the templates, on the cases that used to go wrong.
// A numeric result of 0 was lost (the position of a match at the start of a value, the length of
// an empty value), %replace refused an empty replacement and so could not remove a text, and an
// empty expected value never matched in %if-equals, %if-not-equals and %switch because an empty
// argument is passed as undefined. The functions reading the page or the query of its address
// (%page-element-text, %page-element-attribute, %url-search-*) left the slashes of their value in
// a file name, where they make folders the page chooses; {page-title} always replaced them. In an
// infobar the slashes are kept.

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

// stands for the saved document: one element whose text and attribute hold a slash
const doc = { querySelector: () => ({ textContent: "Sec/tion", getAttribute: () => "at/tr" }) };

function format(template, context) {
	return evalTemplate(template, {
		url: "https://example.com/page?q=x/y&a/b=1",
		title: "Title",
		info: { heading: "" },
		filenameReplacementCharacter: "_"
	}, null, doc, context);
}

check("a match at the start of the value", await format("%index-of<abcabc|a>"), "0");
check("a last match at the start of the value", await format("%last-index-of<abc|a>"), "0");
check("a match further in the value", await format("%index-of<abcabc|b>"), "1");
check("no match", await format("%index-of<abcabc|z>"), "-1");
check("the position 0 can be tested", await format("%if-equals<%index-of<abc|a>|0|yes|no>"), "yes");
check("the length of a value", await format("%length<abc>"), "3");
check("the length of an empty value", await format("%length<>"), "0");
check("the length of an empty variable", await format("%length<{page-heading}>"), "0");

check("a replacement", await format("%replace<a-b-c|-|_>"), "a_b_c");
check("an empty replacement removes the text", await format("%replace<a-b-c|-|>"), "abc");
check("a removed space", await format("%replace<a b| |>"), "ab");
check("an empty search leaves the value", await format("%replace<a-b||_>"), "a-b");

check("an empty value equals an empty expected value", await format("%if-equals<{page-heading}||yes|no>"), "yes");
check("a value does not equal an empty expected value", await format("%if-equals<a||yes|no>"), "no");
check("an empty value is not different from an empty expected value", await format("%if-not-equals<{page-heading}||yes|no>"), "no");
check("a value is different from an empty expected value", await format("%if-not-equals<a||yes|no>"), "yes");
check("an empty case of a switch", await format("%switch<{page-heading}||empty|other>"), "empty");
check("an empty case does not hide the next ones", await format("%switch<a||empty|a|first|other>"), "first");
check("an empty result of a switch", await format("[%switch<a|a||other>]"), "[]");

check("the text of an element in a file name", await format("%page-element-text<h1>"), "Sec_tion");
check("the attribute of an element in a file name", await format("%page-element-attribute<h1|class>"), "at_tr");
check("the value of a search parameter in a file name", await format("%url-search-value<0>"), "x_y");
check("the value of a named search parameter in a file name", await format("%url-search-named-value<q>"), "x_y");
check("the name of a search parameter in a file name", await format("%url-search-name<1>"), "a_b");
check("the text of an element in an infobar", await format("%page-element-text<h1>", { dontReplaceSlash: true }), "Sec/tion");
check("the value of a search parameter in an infobar", await format("%url-search-value<0>", { dontReplaceSlash: true }), "x/y");
// a slash the template itself writes is a folder separator and stays one
check("a slash written by the template", await format("%replace<a-b|-|/>"), "a/b");

if (failed) {
	Deno.exit(1);
}
