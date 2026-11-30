// SingleFile#1504: a saved page handed to someone else says nothing about the tool that made it,
// and the user asked for a variable to write the address of the project in the infobar. The
// {singlefile-url} variable gives it. It is a constant: it does not depend on the saved page, so
// the cases use a page of another site to show that the {url-...} variables are not involved.
//
// In an infobar the address must come out whole. In a filename it follows {url-href}: the two are
// compared rather than spelled out, the rules applied to a URL in a filename being tested elsewhere.
//
// The same issue asked for the version that saved the page, because two versions do not save a
// page the same way. Core cannot know it: it is a library, and what a user knows is the version of
// the extension or of the command line tool. The caller says who it is in the applicationName and
// applicationVersion options, given back by {singlefile-name} and {singlefile-version}. A caller
// that says nothing gives two empty values, the other users of the library being under no
// obligation. The two values also come out of {options-text}, which lists every option.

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

function evalInfobar(infobarTemplate, url = "https://example.com/page", options = {}) {
	return evalTemplate(infobarTemplate, Object.assign({ url }, OPTIONS, options), null, null, { dontReplaceSlash: true });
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

const CALLER = { applicationName: "single-file-cli", applicationVersion: "2.30.0" };
check("the name and the version of the caller are given back", await evalInfobar("{singlefile-name} {singlefile-version}", undefined, CALLER), "single-file-cli 2.30.0");
check("a caller that says nothing gives two empty values", await evalInfobar("[{singlefile-name}][{singlefile-version}]"), "[][]");
check("the dots of a version survive in a filename", await formatFilename("", null, Object.assign({ url: "https://example.com/", filenameTemplate: "page {singlefile-version}.{filename-extension}" }, OPTIONS, CALLER)), "page 2.30.0.html");
check("the list of the options names the caller", (await evalInfobar("{options-text}", undefined, CALLER)).includes("applicationVersion: \"2.30.0\""), true);

if (failed) {
	Deno.exit(1);
}
