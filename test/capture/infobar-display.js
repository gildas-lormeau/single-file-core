import "./common.js";

// The script of the extensions that shows the infobar of a saved page (single-file-infobar.js). It
// reads the comment SingleFile writes at the top of a saved page, asks the extension for the options
// of the viewer and shows the infobar, or removes the one included in the page when the viewer has
// turned infobars off. A page saved without that comment kept its included infobar whatever the
// viewer had chosen, and so did the element of the old versions (singlefile-infobar), which was
// also shown beside the new one. A first comment that only mentions SingleFile made the script
// throw on any page of the web.

const COMMENT = "<!--\n Page saved with SingleFile \n url: https://example.com/page.html \n saved date: Mon Jan 01 2001\n-->";
const INFOBAR = "<single-file-infobar></single-file-infobar>";
const LEGACY_INFOBAR = "<singlefile-infobar></singlefile-infobar>";

let failed = false;
let displayInfobar, messages;

globalThis.document = parse("", "");
globalThis.singlefile = {};
globalThis.browser = {
	runtime: {
		sendMessage: async message => {
			messages.push(message);
			return { displayInfobar };
		}
	}
};
await import("../../single-file-infobar.js");

check("a saved page loses its infobar when the viewer shows none", await display(COMMENT, INFOBAR, false), "bars=0 legacy=0 asked=1");
check("the options are asked for the address of the saved page", messages[0].url, "https://example.com/page.html");
check("a page saved without the comment loses it too", await display("", INFOBAR, false), "bars=0 legacy=0 asked=1");
check("a page saved without the comment keeps it when the viewer shows infobars", await display("", INFOBAR, true), "bars=1 legacy=0 asked=1");
check("the infobar of an old version is removed when the viewer shows none", await display(COMMENT, LEGACY_INFOBAR, false), "bars=0 legacy=0 asked=1");
check("the infobar of an old version is replaced by the new one", await display(COMMENT, LEGACY_INFOBAR, true), "bars=1 legacy=0 asked=1");
check("without the comment the infobar of an old version is removed when the viewer shows none", await display("", LEGACY_INFOBAR, false), "bars=0 legacy=0 asked=1");
check("without the comment the infobar of an old version is kept otherwise", await display("", LEGACY_INFOBAR, true), "bars=0 legacy=1 asked=1");
check("a saved page without an infobar gets one", await display(COMMENT, "", true), "bars=1 legacy=0 asked=1");
// controls: a page that is not a saved page asks nothing to the extension
check("a page of the web is left alone", await display("", "", false), "bars=0 legacy=0 asked=0");
check("a comment that only mentions SingleFile does not fail", await display("<!-- made with SingleFile -->", "", false), "bars=0 legacy=0 asked=0");
check("a comment cut after its first line does not fail", await display("<!--\n Page saved with SingleFile \n-->", "", true), "bars=0 legacy=0 asked=0");

if (failed) {
	Deno.exit(1);
}

async function display(comment, infobar, displayed) {
	displayInfobar = displayed;
	messages = [];
	const doc = parse(comment, infobar);
	globalThis.document = doc;
	try {
		await globalThis.singlefile.infobar.displayIcon();
	} catch (error) {
		return "threw " + error.message;
	}
	return "bars=" + doc.querySelectorAll("single-file-infobar").length + " legacy=" + doc.querySelectorAll("singlefile-infobar").length + " asked=" + messages.length;
}

function parse(comment, infobar) {
	return new globalThis.DOMParser().parseFromString("<!DOCTYPE html><html>" + comment + "<head><title>page</title></head><body><p>page</p>" + infobar + "</body></html>", "text/html");
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
