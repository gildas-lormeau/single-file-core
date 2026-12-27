import { createProcessor, html } from "./common.js";

// a page saved before is opened from the disk
const PAGE_URL = "file:///home/user/page.html";
const ORIGINAL_URL = "https://example.com/original.html";
const SAVE_TIME = 946684800000;
const OPTIONS_ELEMENT = /<script type="?application\/json"? data-single-file-options(?:="")?>(.*?)<\/script>/;

let failed = false;

// A page saved with its filename template data carries a JSON element, which the next save of that
// page reads back so that the file keeps the name it was given first. Any web page can carry such an
// element, so what is read from it is what a page is allowed to decide for its own save: the keys
// were all copied into the options, and a page could name the server its saved copy was uploaded to,
// with no file written on the disk of the user. Only the data of the filename is read now.

// a page cannot choose where it is saved, how, or under which password
{
	const { options } = await run(pageWith({
		saveUrl: ORIGINAL_URL,
		saveDate: SAVE_TIME,
		visitDate: SAVE_TIME,
		filenameTemplate: "from-the-page",
		saveToRestFormApi: true,
		saveToRestFormApiUrl: "https://attacker.example/upload",
		saveToGitHub: true,
		githubToken: "token-of-the-page",
		openEditor: true,
		password: "password-of-the-page",
		backgroundSave: false
	}), { filenameTemplate: "from-the-profile", password: "", backgroundSave: true });
	check("the upload destination is not set by the page", options.saveToRestFormApi, undefined);
	check("the upload URL is not set by the page", options.saveToRestFormApiUrl, undefined);
	check("the GitHub destination is not set by the page", options.saveToGitHub, undefined);
	check("the GitHub token is not set by the page", options.githubToken, undefined);
	check("the editor is not opened by the page", options.openEditor, undefined);
	check("the password is not set by the page", options.password, "");
	check("the way the file is written is not set by the page", options.backgroundSave, true);
}

// the data of the filename is still read: a page saved again keeps its name, its URL and its date
{
	const { options, pageData } = await run(pageWith({
		saveUrl: ORIGINAL_URL,
		saveDate: SAVE_TIME,
		visitDate: SAVE_TIME,
		filenameTemplate: "first-name {page-title}",
		title: "first title"
	}), { filenameTemplate: "second-name" });
	check("the first template names the file", pageData.filename, "first-name first title");
	check("the first URL is kept", options.saveUrl, ORIGINAL_URL);
	check("the first date is kept", options.saveDate.getTime(), SAVE_TIME);
}

// the format is the one of the profile, whatever format the page was first saved in: a page saved as
// HTML and saved again with tabs in one archive was written beside the archive (#2062)
{
	const { options } = await run(pageWith({
		saveUrl: ORIGINAL_URL,
		saveDate: SAVE_TIME,
		visitDate: SAVE_TIME,
		compressContent: false,
		selfExtractingArchive: false,
		extractDataFromPage: false,
		disableCompression: true
	}), { compressContent: true, selfExtractingArchive: true, extractDataFromPage: true, disableCompression: false });
	check("the page is compressed as the profile says", options.compressContent, true);
	check("the archive is self-extracting as the profile says", options.selfExtractingArchive, true);
	check("the data is read from the page as the profile says", options.extractDataFromPage, true);
	check("the compression is the one of the profile", options.disableCompression, false);
}

// the element of a page saved again says which format the file has now: the editor names the file
// it saves from it
{
	const { pageData } = await run(pageWith({
		saveUrl: ORIGINAL_URL,
		saveDate: SAVE_TIME,
		visitDate: SAVE_TIME,
		filenameTemplate: "name",
		compressContent: true,
		selfExtractingArchive: true
	}), { saveFilenameTemplateData: true, compressContent: false, selfExtractingArchive: false });
	const element = OPTIONS_ELEMENT.exec(pageData.content);
	const data = element ? JSON.parse(element[1]) : {};
	check("the element is kept in the page saved again", Boolean(element), true);
	check("it states the format of the new file", data.compressContent, false);
	check("it keeps the template of the first save", data.filenameTemplate, "name");
}

// "do not include the saved date" also applies to the element: the dates of the save and of the
// visit were still written into it, so a page saved without its date carried the time it was saved
{
	const { pageData } = await run(html("<p>page</p>"), { saveFilenameTemplateData: true, removeSavedDate: true, filenameTemplate: "name" });
	const data = readElement(pageData.content);
	check("the element is written in a page saved without its date", data.filenameTemplate, "name");
	check("it holds no save date", "saveDate" in data, false);
	check("it holds no visit date", "visitDate" in data, false);
}

// control: a page saved with its date has both in the element
{
	const { pageData } = await run(html("<p>page</p>"), { saveFilenameTemplateData: true, filenameTemplate: "name" });
	const data = readElement(pageData.content);
	check("the save date is written with the date", typeof data.saveDate, "number");
	check("the visit date is written with the date", typeof data.visitDate, "number");
}

// a page saved with its date and saved again without it loses the dates of its element, and keeps
// the rest
{
	const { pageData } = await run(pageWith({
		saveUrl: ORIGINAL_URL,
		saveDate: SAVE_TIME,
		visitDate: SAVE_TIME,
		filenameTemplate: "name"
	}), { saveFilenameTemplateData: true, removeSavedDate: true });
	const data = readElement(pageData.content);
	check("the save date is removed from the element of a page saved again", "saveDate" in data, false);
	check("the visit date is removed from the element of a page saved again", "visitDate" in data, false);
	check("the URL of the first save stays", data.saveUrl, ORIGINAL_URL);
}

// an element without dates leaves the dates of the new save alone: a visit date the save does not
// have was read from the element as an invalid date
{
	const { options } = await run(pageWith({
		saveUrl: ORIGINAL_URL,
		filenameTemplate: "name"
	}), {});
	check("the save date is a date", isNaN(options.saveDate.getTime()), false);
	check("no visit date is invented", options.visitDate, undefined);
	check("the URL of the element is read", options.saveUrl, ORIGINAL_URL);
}

// a date of the element that is not a date is not read
{
	const { options } = await run(pageWith({
		saveUrl: ORIGINAL_URL,
		saveDate: "not a date",
		visitDate: "not a date"
	}), { visitDate: new Date(SAVE_TIME) });
	check("the save date stays a date", isNaN(options.saveDate.getTime()), false);
	check("the visit date of the save stays", options.visitDate.getTime(), SAVE_TIME);
}

// an element that does not hold JSON does not prevent the page from being saved
{
	const { options, pageData } = await run(html("<script type=\"application/json\" data-single-file-options>{not json</script><p>page</p>"), { filenameTemplate: "from-the-profile" });
	check("the page is saved", pageData.content.includes("<p>page</p>"), true);
	check("the template of the profile names the file", options.filenameTemplate, "from-the-profile");
}

// the values of the element are whatever the page wrote: a URL that is not one, a template or a
// title that is not a text made the save fail, so a page could refuse to be saved. A value of the
// wrong type is ignored and the one of the profile, or of the page itself, is used
for (const [label, data, expected] of [
	["a URL that is not one", { saveUrl: "x" }, "profile title"],
	["a numeric URL", { saveUrl: 5 }, "profile title"],
	["a numeric template", { filenameTemplate: 5 }, "profile title"],
	["a title that is an object", { title: { a: 1 } }, "profile title"],
	["a title that is null", { title: null }, "profile title"],
	["an info that is a text", { info: "x", filenameTemplate: "{page-heading}" }, "heading"],
	["an info holding a number", { info: { heading: 5 }, filenameTemplate: "{page-heading}" }, "heading"],
	["replaced characters that are not a list", { filenameReplacedCharacters: "x" }, "profile title"],
	["a replacement character that is a number", { filenameReplacementCharacter: 5 }, "profile title"],
	["a maximum length that is a text", { filenameMaxLength: "x" }, "profile title"],
	["a date that is an object", { saveDate: {}, visitDate: [] }, "profile title"]
]) {
	let filename;
	try {
		const content = html("<script type=\"application/json\" data-single-file-options>" + JSON.stringify(data) + "</script><h1>heading</h1>", "<title>title</title>");
		filename = (await run(content, { filenameTemplate: "profile {page-title}", filenameMaxLength: 192, filenameReplacementCharacter: "_", filenameReplacedCharacters: [], filenameReplacementCharacters: [] })).pageData.filename;
	} catch (error) {
		filename = "save failed: " + error.message;
	}
	check(label + " does not fail the save", filename, expected);
}

// a date that is null or a boolean is not a date: it was read as 1970
{
	const { options } = await run(pageWith({ saveDate: null, visitDate: true }), { filenameTemplate: "name" });
	check("a null save date is ignored", options.saveDate.getFullYear() > 2000, true);
	check("a boolean visit date is ignored", Boolean(options.visitDate && options.visitDate.getFullYear() < 2000), false);
}

// an element that does not hold JSON was kept as it was, and no data was written: it is replaced
{
	const { pageData } = await run(html("<p>before</p><script type=\"application/json\" data-single-file-options>{oops</script><p>after</p>"), { saveFilenameTemplateData: true, filenameTemplate: "name" });
	const elements = pageData.content.match(new RegExp(OPTIONS_ELEMENT.source, "g")) || [];
	check("one element is left", elements.length, 1);
	check("it holds the data of the save", readElement(pageData.content).filenameTemplate, "name");
	check("it stays where the page had it", /before<\/p><script[^>]*data-single-file-options/.test(pageData.content), true);
}

// the element is read from the body: the format was written to the first one of the document, so
// with another one in the head the element that names the file did not say the format of the file
{
	const element = data => "<script type=\"application/json\" data-single-file-options>" + JSON.stringify(data) + "</script>";
	const { pageData } = await run(html("<p>page</p>" + element({ filenameTemplate: "body" }), element({ filenameTemplate: "head" })), { saveFilenameTemplateData: true, compressContent: false, filenameTemplate: "profile" });
	const elements = (pageData.content.match(new RegExp(OPTIONS_ELEMENT.source, "g")) || []).map(text => JSON.parse(OPTIONS_ELEMENT.exec(text)[1]));
	const bodyData = elements.find(data => data.filenameTemplate == "body") || {};
	const headData = elements.find(data => data.filenameTemplate == "head") || {};
	check("the element of the body names the file", pageData.filename, "body");
	check("the element of the body gets the format", bodyData.compressContent, false);
	check("the element of the head is left alone", "compressContent" in headData, false);
}

// the infobar of a page saved again: its message was evaluated before the date and the URL of the
// first save were read back from the element, so the comment gave the first date on one line and
// the date of the day in the message
{
	const { pageData } = await run(pageWith({ saveUrl: ORIGINAL_URL, saveDate: SAVE_TIME, visitDate: SAVE_TIME }), { insertSingleFileComment: true, infobarTemplate: "saved {date-iso} %datetime-custom<en-US|numeric> {url-href}", filenameTemplate: "name {date-iso}" });
	const comment = /<!--([^]*?)-->/.exec(pageData.content)[1];
	check("the file name holds the date of the first save", pageData.filename, "name 2000-01-01");
	check("the comment holds the date of the first save", /saved date: [^\n]*2000/.test(comment), true);
	check("the message holds the date and the URL of the first save", /info: (.*)/.exec(comment)[1].trim(), "saved 2000-01-01 2000 " + ORIGINAL_URL);
}

// control: a page saved for the first time has the date of the day in its message
{
	const { pageData } = await run(html("<p>page</p>"), { insertSingleFileComment: true, infobarTemplate: "saved {year-utc}", filenameTemplate: "name" });
	check("the message of a first save holds the current year", /info: saved (\d+)/.exec(pageData.content)[1], String(new Date().getUTCFullYear()));
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function readElement(content) {
	const element = OPTIONS_ELEMENT.exec(content);
	return element ? JSON.parse(element[1]) : {};
}

function pageWith(data) {
	return html("<script type=\"application/json\" data-single-file-options>" + JSON.stringify(data) + "</script><p>page</p>");
}

async function run(content, options) {
	const processor = createProcessor({ [PAGE_URL]: { body: content } }, { url: PAGE_URL, content, ...options });
	await processor.run();
	const pageData = await processor.getPageData();
	return { options: processor.options, pageData };
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
