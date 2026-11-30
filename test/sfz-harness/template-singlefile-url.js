// SingleFile#1504: a saved page handed to someone else says nothing about the tool that made it,
// and the user asked for a variable to write the address of the project in the infobar. The
// {singlefile-url} variable gives it. It is a constant: it does not depend on the saved page, so
// the cases use a page of another site to show that the {url-...} variables are not involved.
//
// In an infobar the address must come out whole. In a filename it follows {url-href}: the two are
// compared rather than spelled out, the rules applied to a URL in a filename being tested elsewhere.

globalThis.window = globalThis;
globalThis.document = {};
globalThis.Document = class Document { };
globalThis.MutationObserver = class MutationObserver { observe() { } };
const { formatFilename, evalTemplate } = await import("../../modules/template-formatter.js");

const SINGLE_FILE_URL = "https://www.getsinglefile.com";
const OPTIONS = {
	title: "Title",
	info: {},
	filenameReplacementCharacter: "_",
	filenameReplacedCharacters: [],
	filenameReplacementCharacters: [],
	backgroundSave: true,
	filenameMaxLengthUnit: "chars",
	filenameMaxLength: 1024
};

let failed = false;

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${JSON.stringify(actual)}${ok ? "" : " (expected " + JSON.stringify(expected) + ")"}`);
	failed ||= !ok;
}

function evalInfobar(infobarTemplate, url = "https://example.com/page") {
	return evalTemplate(infobarTemplate, Object.assign({ url }, OPTIONS), null, null, { dontReplaceSlash: true });
}

function format(filenameTemplate, url) {
	return formatFilename("", null, Object.assign({ url, filenameTemplate }, OPTIONS));
}

check("the variable gives the address of the project in an infobar", await evalInfobar("Saved with SingleFile: {singlefile-url}"), "Saved with SingleFile: " + SINGLE_FILE_URL);
check("whatever the saved page is", await evalInfobar("{singlefile-url}", "https://other.example/a/b?c=d"), SINGLE_FILE_URL);
// the control: an unknown variable gives an empty value, so the checks above are not passed by a
// formatter that leaves the name it does not know
check("an unknown variable still gives nothing", await evalInfobar("[{singlefile-unknown}]"), "[]");
check("in a filename it is written as the address of a page is", await format("{singlefile-url}/page.{filename-extension}", "https://example.com/"), await format("{url-href}.{filename-extension}", SINGLE_FILE_URL + "/page"));

if (failed) {
	Deno.exit(1);
}
