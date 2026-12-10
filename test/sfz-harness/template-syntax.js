// The syntax of the templates: what is plain text, what is escaped, and the length limits.
// A template used to be rejected as a whole, which made the save fail, as soon as it held a "|"
// or a ">" outside a function call ("{page-title} | {url-hostname}"), or a "%" or a "{" that did
// not start a call or a variable ("100% done"). They are plain text now, and so is a call or a
// variable that is not well formed: it is written as it is instead of failing the save.
// The help lists the characters a backslash escapes: "\<" and "\}" kept their backslash, and
// "\[" did not exist, so a text in brackets after a variable ("{page-title}[2024]") could only
// be read as a length limit. In an argument a doubled backslash used to vanish with the
// character after it.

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

const OPTIONS = {
	url: "https://example.com/page",
	title: "A | B > 100% {cool} <b>",
	info: { heading: "Héading" },
	filenameReplacementCharacter: "_"
};

async function format(template) {
	try {
		// the context of an infobar keeps every character as it is
		return await evalTemplate(template, { ...OPTIONS }, null, null, { dontReplaceSlash: true });
	} catch (error) {
		return "threw " + error.message;
	}
}

check("a pipe outside a call", await format("{page-heading} | x"), "Héading | x");
check("a greater-than sign outside a call", await format("a > b"), "a > b");
check("a percent sign before a space", await format("100% done"), "100% done");
check("a percent sign at the end", await format("50%"), "50%");
check("a percent sign before a word", await format("a%b"), "a%b");
check("an opening brace alone", await format("a { b"), "a { b");
check("empty braces", await format("{}"), "{}");
check("a name with an uppercase letter", await format("{Page-Heading}"), "{Page-Heading}");
check("a call that is not closed", await format("%lowercase<A"), "%lowercase<A");
check("a variable that is not closed", await format("{page-heading"), "{page-heading");
check("a space before the arguments", await format("%lowercase <A>"), "%lowercase <A>");
check("a percent sign in an argument", await format("%lowercase<100%>"), "100%");
check("an opening brace in an argument", await format("%lowercase<A{B>"), "a{b");
check("an encoded value in an argument", await format("%decode-uri<a%20b>"), "a b");
check("a call after a plain percent sign", await format("100% %lowercase<A>"), "100% a");

check("a call", await format("%lowercase<A>"), "a");
check("a pipe separates the arguments", await format("%if-empty<|x>"), "x");
check("a greater-than sign closes a call", await format("%lowercase<A>B>"), "aB>");
check("a nested call", await format("%uppercase<%substring<{page-heading}|0|2>>"), "HÉ");
check("an unknown variable is empty", await format("[{unknown}]"), "[]");
check("a value holding special characters", await format("%lowercase<{page-title}>"), "a | b > 100% {cool} <b>");

check("an escaped percent sign", await format("\\%lowercase<A>"), "%lowercase<A>");
check("escaped braces", await format("\\{page-heading\\}"), "{page-heading}");
check("an escaped pipe in an argument", await format("%lowercase<A\\|B>"), "a|b");
check("an escaped greater-than sign in an argument", await format("%lowercase<A\\>B>"), "a>b");
check("an escaped less-than sign", await format("a \\< b"), "a < b");
check("escaped brackets", await format("a \\[1\\] b"), "a [1] b");
check("a backslash before another character", await format("a\\b"), "a\\b");
check("a doubled backslash", await format("a\\\\b"), "a\\\\b");
check("a doubled backslash in an argument", await format("%lowercase<A\\\\B>"), "a\\\\b");
check("a backslash at the end", await format("a\\"), "a\\");

check("a limit in bytes", await format("{page-heading}[3]"), "Hé");
check("a limit in characters", await format("{page-heading}[3ch]"), "Héa");
check("a limit on a call", await format("%uppercase<{page-heading}>[3ch]"), "HÉA");
check("a text in brackets is not a limit", await format("{page-heading}[draft]"), "Héading[draft]");
check("a number in brackets is a limit", await format("{page-heading}[2024]"), "Héading");
check("an escaped bracket is not a limit", await format("{page-heading}\\[2024]"), "Héading[2024]");

// a deep nesting that is never closed must not take long: each level is tried as a call first
const startTime = Date.now();
check("unclosed nested calls are plain text", await format("%a<".repeat(40)), "%a<".repeat(40));
check("unclosed nested calls are parsed quickly", Date.now() - startTime < 2000, true);

// calls nested too deeply overflowed the stack of the parser, near 1,500 levels in Chrome, which
// made the save fail: a page saved with its filename data can carry such a template. Past 100
// levels the template is written as it is. The names of the built-in properties of an object
// are not variables or functions either: "{constructor}" made the save fail
check("100 nested calls are evaluated", await format("%lowercase<".repeat(100) + "X" + ">".repeat(100)), "x");
check("101 nested calls are plain text", await format("%lowercase<".repeat(101) + "X" + ">".repeat(101)), "%lowercase<".repeat(101) + "X" + ">".repeat(101));
check("5,000 nested calls do not fail", await format("%lowercase<".repeat(5000) + "X" + ">".repeat(5000)), "%lowercase<".repeat(5000) + "X" + ">".repeat(5000));
check("5,000 unclosed calls do not fail", await format("%lowercase<".repeat(5000) + "X"), "%lowercase<".repeat(5000) + "X");
check("101 calls in a row are not nested", await format("%lowercase<A>".repeat(101)), "a".repeat(101));
check("an escaped bracket does not count as a level", await format("\\<".repeat(200) + "%lowercase<A>"), "<".repeat(200) + "a");
check("the name of a built-in property is an unknown variable", await format("[{constructor}]"), "[]");
check("the name of a built-in property is an unknown function", await format("[%constructor<a>]"), "[]");

if (failed) {
	Deno.exit(1);
}
