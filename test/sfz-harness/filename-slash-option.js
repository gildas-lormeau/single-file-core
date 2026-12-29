// A "/" in a value of the template (title, date...) is not a folder separator: it is replaced with the
// replacement character ("_"). When "/" is added to the option "Replaced characters", each "/" of a value is
// replaced with the character set for it instead, one for one. This row also applies to the "/" of the template
// and of the paths, so that the name has no folders. Without "/" in the table, the folders are kept.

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

async function format(filenameTemplate, title, characters, backgroundSave = true) {
	return (await formatFilename("", null, {
		url: "https://example.com/docs/api/page.html",
		title,
		info: {},
		filenameTemplate,
		filenameReplacementCharacter: "_",
		...characters,
		backgroundSave,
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
check("default table: the folders of a path", await format("{url-host}/{url-pathname}", "", DEFAULT_TABLE), "example.com/docs/api/page");
check("\"/\" in the table: the slashes of the template", await format("a/b/" + TEMPLATE, "AC/DC", WITH_SLASH), "a／b／AC／DC");
check("\"/\" in the table: the slashes of a path", await format("{url-host}/{url-pathname}", "", WITH_SLASH_OTHER_CHARACTER), "example.com-docs-api-page");
check("\"/\" in the table: the slashes of a URL", await format("{url-href}", "", WITH_SLASH_OTHER_CHARACTER), "https：--example.com-docs-api-page");
check("\"/\" in the table: the slashes of a path given to a function", await format("%lowercase<{url-pathname}>", "", WITH_SLASH_OTHER_CHARACTER), "docs-api-page");
check("\"/\" in the table: the slashes of a path, not saved in background", await format("{url-host}/{url-pathname}", "", WITH_SLASH_OTHER_CHARACTER, false), "example.com-docs-api-page");
check("\"/\" in the table: the character chosen by the user", await format(TEMPLATE, "AC/DC", WITH_SLASH_OTHER_CHARACTER), "AC-DC");
check("\"/\" in the table without character: the replacement character", await format("folder/" + TEMPLATE, "AC/DC", WITH_SLASH_NO_CHARACTER), "folder_AC_DC");
check("\"/\" in the table: a slash in a function argument", await format("%replace<{page-title}|x|y>.{filename-extension}", "x/y", WITH_SLASH), "y／y");
check("\"/\" in the table: each slash of a title given to a function, as in the default template", await format("%if-empty<{page-title}|No title>.{filename-extension}", "a//b", WITH_SLASH), "a／／b");
check("default table: slashes of a title given to a function", await format("%if-empty<{page-title}|No title>.{filename-extension}", "a//b", DEFAULT_TABLE), "a_b");
check("\"/\" twice in the table: the first row is used", await format("folder/" + TEMPLATE, "AC/DC", {
	filenameReplacedCharacters: ["/", "/"],
	filenameReplacementCharacters: ["／", "-"]
}), "folder／AC／DC");

if (failed) {
	Deno.exit(1);
}
