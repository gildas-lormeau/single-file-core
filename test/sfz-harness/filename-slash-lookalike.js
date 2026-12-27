// A "/" in a value of the template (title, date...) is not a folder separator: it is replaced with the
// replacement character ("_"). When the forbidden characters are replaced with their lookalikes (default
// table of the option "Replaced characters", "\" replaced with "＼"), each "/" of a value becomes its
// lookalike "／" instead, one for one, so that the name keeps it. The "/" of the template itself still
// separate folders.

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

const LOOKALIKES = {
	filenameReplacedCharacters: ["~", "+", "?", "%", "*", ":", "|", "\"", "<", ">", "\\\\", "\x00-\x1f", "\x7F"],
	filenameReplacementCharacters: ["～", "＋", "？", "％", "＊", "：", "｜", "＂", "＜", "＞", "＼"]
};
const NO_LOOKALIKES = { filenameReplacedCharacters: [], filenameReplacementCharacters: [] };

async function format(filenameTemplate, title, characters) {
	return (await formatFilename("", null, {
		url: "https://example.com/page.html",
		title,
		info: {},
		filenameTemplate,
		filenameReplacementCharacter: "_",
		...characters,
		backgroundSave: true,
		filenameMaxLengthUnit: "chars",
		filenameMaxLength: 1024
	})).replace(/\.html$/, "");
}

const TEMPLATE = "{page-title}.{filename-extension}";
check("a slash of the title without lookalikes", await format(TEMPLATE, "AC/DC", NO_LOOKALIKES), "AC_DC");
check("slashes of the title without lookalikes", await format(TEMPLATE, "a//b", NO_LOOKALIKES), "a_b");
check("a slash of the title with lookalikes", await format(TEMPLATE, "AC/DC", LOOKALIKES), "AC／DC");
check("each slash of the title with lookalikes", await format(TEMPLATE, "a//b", LOOKALIKES), "a／／b");
check("the folders of the template are kept", await format("folder/" + TEMPLATE, "AC/DC", LOOKALIKES), "folder/AC／DC");
check("a slash in a function argument with lookalikes", await format("%replace<{page-title}|x|y>.{filename-extension}", "x/y", LOOKALIKES), "y／y");

if (failed) {
	Deno.exit(1);
}
