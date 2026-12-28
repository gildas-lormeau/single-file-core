// A "/" in a value of the template (title, date...) is not a folder separator: it is replaced with the
// replacement character ("_"). When "/" is added to the option "Replaced characters", each "/" of a value is
// replaced with the character set for it instead, one for one. The "/" of the template itself still separate
// folders, and without "/" in the table nothing changes.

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

const DEFAULT_TABLE = {
	filenameReplacedCharacters: ["~", "+", "?", "%", "*", ":", "|", "\"", "<", ">", "\\\\", "\x00-\x1f", "\x7F"],
	filenameReplacementCharacters: ["～", "＋", "？", "％", "＊", "：", "｜", "＂", "＜", "＞", "＼"]
};
const WITH_SLASH = {
	filenameReplacedCharacters: ["/", ...DEFAULT_TABLE.filenameReplacedCharacters],
	filenameReplacementCharacters: ["／", ...DEFAULT_TABLE.filenameReplacementCharacters]
};
const WITH_SLASH_OTHER_CHARACTER = {
	filenameReplacedCharacters: ["/", ...DEFAULT_TABLE.filenameReplacedCharacters],
	filenameReplacementCharacters: ["-", ...DEFAULT_TABLE.filenameReplacementCharacters]
};
const WITH_SLASH_NO_CHARACTER = {
	filenameReplacedCharacters: [...DEFAULT_TABLE.filenameReplacedCharacters, "/"],
	filenameReplacementCharacters: DEFAULT_TABLE.filenameReplacementCharacters
};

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
check("default table: a slash of the title", await format(TEMPLATE, "AC/DC", DEFAULT_TABLE), "AC_DC");
check("default table: slashes of the title", await format(TEMPLATE, "a//b", DEFAULT_TABLE), "a_b");
check("default table: the folders of the template", await format("folder/" + TEMPLATE, "AC/DC", DEFAULT_TABLE), "folder/AC_DC");
check("\"/\" in the table: a slash of the title", await format(TEMPLATE, "AC/DC", WITH_SLASH), "AC／DC");
check("\"/\" in the table: each slash of the title", await format(TEMPLATE, "a//b", WITH_SLASH), "a／／b");
check("\"/\" in the table: the folders of the template are kept", await format("a/b/" + TEMPLATE, "AC/DC", WITH_SLASH), "a/b/AC／DC");
check("\"/\" in the table: the character chosen by the user", await format(TEMPLATE, "AC/DC", WITH_SLASH_OTHER_CHARACTER), "AC-DC");
check("\"/\" in the table without character: the replacement character", await format("folder/" + TEMPLATE, "AC/DC", WITH_SLASH_NO_CHARACTER), "folder/AC_DC");
check("\"/\" in the table: a slash in a function argument", await format("%replace<{page-title}|x|y>.{filename-extension}", "x/y", WITH_SLASH), "y／y");
check("\"/\" in the table: each slash of a title given to a function, as in the default template", await format("%if-empty<{page-title}|No title>.{filename-extension}", "a//b", WITH_SLASH), "a／／b");
check("default table: slashes of a title given to a function", await format("%if-empty<{page-title}|No title>.{filename-extension}", "a//b", DEFAULT_TABLE), "a_b");
check("\"/\" twice in the table: the folders of the template are kept", await format("folder/" + TEMPLATE, "AC/DC", {
	filenameReplacedCharacters: ["/", "/"],
	filenameReplacementCharacters: ["／", "-"]
}), "folder/AC／DC");

if (failed) {
	Deno.exit(1);
}
