// The text and condition functions of the templates, on the cases that used to go wrong.
// A numeric result of 0 was lost (the position of a match at the start of a value, the length of
// an empty value), %replace refused an empty replacement and so could not remove a text, and an
// empty expected value never matched in %if-equals, %if-not-equals and %switch because an empty
// argument is passed as undefined. The functions reading the page or the query of its address
// (%page-element-text, %page-element-attribute, %url-search-*) left the slashes of their value in
// a file name, where they make folders the page chooses; {page-title} always replaced them. In an
// infobar the slashes are kept.
// The functions counting or cutting a value work on characters, as the "ch" length limit does:
// they used to count UTF-16 units, so %substring could return half an emoji. A value contains an
// empty text, which %if-contains denied, and the replacement of %replace is a plain text in which
// "$" has no special meaning.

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
// The slashes of these values are replaced when the value reaches the file name, not before, so a
// function around the value still sees them. Replaced at once, "%if-contains<…|/|…>" never found a
// slash and "%replace<…|/|->" had nothing to replace.
check("a function around the text of an element finds its slash", await format("%if-contains<%page-element-text<h1>|/|yes|no>"), "yes");
check("a function around it can replace the slash", await format("%replace<%page-element-text<h1>|/|->"), "Sec-tion");
check("a function around the value of a search parameter can replace it", await format("%replace<%url-search-value<0>|/|->"), "x-y");
check("a slash left by the function around it is replaced", await format("%lowercase<%page-element-text<h1>>"), "sec_tion");
check("through two functions too", await format("%uppercase<%lowercase<%page-element-text<h1>>>"), "SEC_TION");
check("next to a slash written by the template", await format("a/%lowercase<%page-element-text<h1>>"), "a/sec_tion");
check("in an infobar it is kept", await format("%lowercase<%page-element-text<h1>>", { dontReplaceSlash: true }), "sec/tion");
// a variable has its slashes replaced at once, as before, so a slash the function writes stays a folder separator
check("a slash written around a variable stays a folder separator", await format("%replace<{page-title}|t|/>"), "Ti/le");

check("a substring does not cut a character", await format("%substring<a😀bc|1|2>"), "😀");
check("a substring after an emoji", await format("%substring<a😀bc|2>"), "bc");
check("a substring of plain characters", await format("%substring<abcdef|1|3>"), "bc");
check("a substring with swapped bounds", await format("%substring<abcdef|4|2>"), "cd");
check("a substring with a bound out of range", await format("%substring<abcdef|-2|100>"), "abcdef");
check("the length counts characters", await format("%length<a😀b>"), "3");
check("the position counts characters", await format("%index-of<😀abc|b>"), "2");
check("the start position counts characters", await format("%index-of<😀a😀a|a|2>"), "3");
check("the last position counts characters", await format("%last-index-of<😀a😀a|a>"), "3");
check("the last position from a start position", await format("%last-index-of<😀a😀a|a|2>"), "1");
// a start position that is not a number is no start position for the last match, as lastIndexOf
// does: it was read as 0, so nothing was found. An empty text is found at the start, where the
// text "undefined" was searched for
check("a last match with a start position that is not a number", await format("%last-index-of<abcabc|b|x>"), "4");
check("an empty text is found at the start", await format("%index-of<x|>"), "0");
check("the text undefined is not what an empty text finds", await format("%index-of<abundefined|>"), "0");
check("an empty text is found at the end by the last match", await format("%last-index-of<abc|>"), "3");
check("the padding counts characters", await format("%pad-left<😀|3|0>"), "00😀");
check("the padding does not cut a character", await format("%pad-right<a|4|😀x>"), "a😀x😀");
check("the padding of plain characters", await format("%pad-left<ab|5|xy>"), "xyxab");
check("a value long enough is not padded", await format("%pad-left<1234|3|0>"), "1234");
check("a first character outside the basic plane", await format("%capitalize<𐐨x>"), "𐐀x");
check("a combining accent inside a word does not start another word", await format("%titlecase<e\u0301cole-a\u0301rbol>"), "E\u0301cole-A\u0301rbol");
check("a word after an emoji with a variation selector", await format("%titlecase<☀️vacation>"), "☀️Vacation");
check("a leading combining mark before the first letter", await format("%titlecase<\u0301hotel>"), "\u0301Hotel");

check("a value contains an empty text", await format("%if-contains<abc||yes|no>"), "yes");
check("a value does not lack an empty text", await format("%if-not-contains<abc||yes|no>"), "no");
check("a contained text", await format("%if-contains<abc|b|yes|no>"), "yes");
check("a text that is not contained", await format("%if-not-contains<abc|x|yes|no>"), "yes");

check("a dollar sign in a replacement", await format("%replace<a$b|$|$$>"), "a$$b");
check("a replacement pattern is a plain text", await format("%replace<a-b|-|$&>"), "a$&b");

// The functions that encode or decode a value write slashes of their own: the "/" of the base64
// alphabet, and the "%2F" a value holds. In a file name they made folders out of the text of a
// page (a title of "???" was saved as the file "_html" in a folder "Pz8"). They are replaced like
// the slashes of a page value; a slash the argument already had stays a folder separator
check("the slash of a base64 text is replaced", await format("%encode-base64<???>"), "Pz8_");
check("a slash decoded from base64 is replaced", await format("%decode-base64<YS9i>"), "a_b");
check("a slash decoded from an escape is replaced", await format("%decode-uri-component<a%2Fb>"), "a_b");
check("a slash of the argument stays a folder separator", await format("x/%decode-uri-component<y/a%2Fb>"), "x/y/a_b");
check("a function around it finds the decoded slash", await format("%replace<%decode-uri-component<a%2Fb>|/|->"), "a-b");
check("an infobar keeps the decoded slash", await format("%decode-uri-component<a%2Fb> %decode-base64<YS9i> %encode-base64<???>", { dontReplaceSlash: true }), "a/b a/b Pz8/");

// an empty argument is the default value of the functions that have one: it gave nothing
check("the first value of the search string by default", await format("%url-search-value<>"), "x_y");
check("the first name of the search string by default", await format("%url-search-name<>"), "q");
check("the date in the default locale", await format("%date-locale<>") != "", true);
check("the time in the default locale", await format("%time-locale<>") != "", true);
check("the date and time in the default locale", await format("%datetime-locale<>") != "", true);
check("a custom date in the default locale", await format("%datetime-custom<|numeric>") != "", true);
check("a function without a default still gives nothing", await format("[%lowercase<>]"), "[]");

if (failed) {
	Deno.exit(1);
}
