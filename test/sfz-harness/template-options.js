// The variables and the function giving the options a page is saved with: {options-json},
// {options-text} and %option-value. They are meant to record how a page was saved, typically in
// the infobar, and they used to give every option, the credentials included: the password of the
// archive, the one of the WebDAV server, the GitHub token, the S3 keys... An infobar template using
// {options-json} wrote them into the saved page. An option whose name ends with "password",
// "token", "secret" or "key" is left out, and so are the HTTP headers and the cookies the command
// line tool is given.
// {tab-id} and {tab-index} are empty when the caller passes none: they gave the text "undefined".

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

// the names are those of the options of the extensions and of the command line tool
const CREDENTIALS = {
	password: "secret-archive",
	webDAVPassword: "secret-webdav",
	mcpAuthToken: "secret-mcp",
	githubToken: "secret-github",
	woleetKey: "secret-woleet",
	saveToRestFormApiToken: "secret-rest",
	S3AccessKey: "secret-s3-access",
	S3SecretKey: "secret-s3",
	httpProxyPassword: "secret-proxy",
	httpHeaders: { authorization: "secret-header" },
	browserCookies: [{ name: "session", value: "secret-cookie" }]
};
const OPTIONS = {
	url: "https://example.com/page",
	title: "Title",
	info: {},
	filenameReplacementCharacter: "_",
	removeHiddenElements: true,
	blockScripts: false,
	webDAVUser: "john",
	githubRepository: "archive",
	...CREDENTIALS
};
const INFOBAR = { dontReplaceSlash: true };

function format(template, options = OPTIONS) {
	return evalTemplate(template, { ...options }, null, null, INFOBAR);
}

const optionsJSON = await format("{options-json}");
const optionsText = await format("{options-text}");
check("no credential in the JSON of the options", optionsJSON.includes("secret-"), false);
check("no credential in the text of the options", optionsText.includes("secret-"), false);
for (const name of Object.keys(CREDENTIALS)) {
	check("no option " + name + " in the JSON of the options", name in JSON.parse(optionsJSON), false);
	check("no value for the option " + name, await format("[%option-value<" + name + ">]"), "[]");
}
check("the other options are in the JSON", JSON.parse(optionsJSON).removeHiddenElements === true && JSON.parse(optionsJSON).githubRepository == "archive", true);
check("the other options are in the text", optionsText.includes("removeHiddenElements: true") && optionsText.includes("webDAVUser: \"john\""), true);
check("the value of an option", await format("%option-value<removeHiddenElements>"), "true");
check("the value of a false option", await format("%option-value<blockScripts>"), "false");
check("the value of an unknown option", await format("[%option-value<unknown>]"), "[]");

check("the tab of a save", await format("{tab-id} {tab-index}", { ...OPTIONS, tabId: 12, tabIndex: 0 }), "12 0");
check("no tab", await format("[{tab-id}][{tab-index}]"), "[][]");

if (failed) {
	Deno.exit(1);
}
