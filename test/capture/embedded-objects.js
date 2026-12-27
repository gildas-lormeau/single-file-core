import "./dom.js";

// With the scripts removed, an <object> or an <embed> is discarded as plugin content unless it is an
// SVG image, a PDF or an HTML document. It was recognised by `.svg` or `.pdf` in its URL, and an
// <object> by an SVG `type` as well. A saved page holds data: URIs, which carry no extension: saving
// it again removed every <embed> and every <object> without a type (seen on a probe page saved twice
// with the CLI, 2026-12-17). An <embed> with a type and a PDF <object> whose URL has no extension
// (`/doc?id=1`) were removed on the first save for the same reason. They are now also recognised by
// the `type` of both elements, PDF included, and by the media type of a data: URI.
//
// A page re-saved from an opened archive holds blob: URLs, which say nothing at all: the <object> and
// the <embed> without a type were still removed (CLI, Chromium and Firefox, 2026-12-17). The capture
// now writes the media type of the SVG or PDF file it fetched in the `type` of an element that has
// none, so that the element is recognised whatever its URL becomes.
import { capture, captureArchive, html } from "./common.js";
import * as helper from "../../core/helper.js";

const PAGE_URL = "https://example.com/page.html";
const SVG = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"4\" height=\"4\"></svg>";
const PDF = "%PDF-1.4";
const SVG_DATA_URI = "data:image/svg+xml;base64," + btoa(SVG);
const PDF_DATA_URI = "data:application/pdf;base64," + btoa(PDF);
const KEPT = [
	["an object with an SVG URL", "<object id=\"k1\" data=\"/img/a.svg\"></object>", SVG_DATA_URI, "image/svg+xml"],
	["an embed with an SVG URL", "<embed id=\"k2\" src=\"/img/a.svg\">", SVG_DATA_URI, "image/svg+xml"],
	["an object with a PDF URL", "<object id=\"k3\" data=\"/doc/a.pdf\"></object>", PDF_DATA_URI, "application/pdf"],
	["an embed with a PDF URL", "<embed id=\"k4\" src=\"/doc/a.pdf\">", PDF_DATA_URI, "application/pdf"],
	["an object with an SVG type", "<object id=\"k5\" type=\"image/svg+xml\" data=\"/chart?id=1\"></object>", SVG_DATA_URI, "image/svg+xml"],
	["an embed with an SVG type", "<embed id=\"k6\" type=\"image/svg+xml\" src=\"/chart?id=1\">", SVG_DATA_URI, "image/svg+xml"],
	["an object with a PDF type", "<object id=\"k7\" type=\"application/pdf\" data=\"/doc?id=1\"></object>", PDF_DATA_URI, "application/pdf"],
	["an embed with a PDF type", "<embed id=\"k8\" type=\"application/pdf\" src=\"/doc?id=1\">", PDF_DATA_URI, "application/pdf"],
	["an object with an SVG data: URI", "<object id=\"k9\" data=\"" + SVG_DATA_URI + "\"></object>", SVG_DATA_URI, null],
	["an embed with a PDF data: URI", "<embed id=\"k10\" src=\"" + PDF_DATA_URI + "\">", PDF_DATA_URI, null]
];
const DISCARDED = [
	["control: a plugin object", "<object id=\"d1\" type=\"application/x-shockwave-flash\" data=\"/movie.swf\"></object>"],
	["control: a plugin embed", "<embed id=\"d2\" src=\"/movie.swf\">"],
	["control: an object of an unknown kind", "<object id=\"d3\" data=\"/thing\"></object>"],
	["control: an embed with another data: URI", "<embed id=\"d4\" src=\"data:application/x-shockwave-flash;base64,AAAA\">"]
];
const PAGE = html(KEPT.concat(DISCARDED).map(([, element]) => element).join(""));
const RESOURCES = {
	[PAGE_URL]: { body: PAGE },
	"https://example.com/img/a.svg": { body: SVG, contentType: "image/svg+xml" },
	"https://example.com/chart?id=1": { body: SVG, contentType: "image/svg+xml" },
	"https://example.com/doc/a.pdf": { body: PDF, contentType: "application/pdf" },
	"https://example.com/doc?id=1": { body: PDF, contentType: "application/pdf" },
	"https://example.com/movie.swf": { body: "SWF", contentType: "application/x-shockwave-flash" },
	"https://example.com/thing": { body: "THING", contentType: "application/octet-stream" }
};

let failed = false;

const saved = await capture(RESOURCES, { url: PAGE_URL, content: PAGE });
checkPage(saved, "");
// The second save starts from the saved file alone: nothing can be fetched again.
checkPage(await capture({ [PAGE_URL]: { body: saved } }, { url: PAGE_URL, content: saved }), " (page saved twice)");

{
	// In an archive the files are stored beside the page, and opening it replaces their names with
	// blob: URLs: the type is what is left to recognise them.
	const { content } = await captureArchive(RESOURCES, { url: PAGE_URL, content: PAGE });
	const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
	check("an archive writes the type of an object", doc.getElementById("k1").getAttribute("type"), "image/svg+xml");
	check("an archive writes the type of an embed", doc.getElementById("k4").getAttribute("type"), "application/pdf");
	check("an archive keeps a type of the page", doc.getElementById("k7").getAttribute("type"), "application/pdf");
}

{
	// An image was removed as plugin content too, although browsers show it (seen on a probe page,
	// Chromium and Firefox, 2026-12-27). It is recognised by its type, by the extension of its URL when
	// it has none, never by the query string: Flash players were given the address of a picture there.
	const PNG = "\u0089PNG\r\n\u001a\n";
	const PNG_BYTES = Uint8Array.from(PNG, character => character.charCodeAt(0));
	const PNG_DATA_URI = "data:image/png;base64," + btoa(PNG);
	const page = html(
		"<object id=\"r1\" data=\"/img/a.png\"></object><embed id=\"r2\" src=\"/img/a.PNG?v=1\"><object id=\"r3\" type=\"image/jpg\" data=\"/picture?id=1\"></object>" +
		"<object id=\"r4\" data=\"" + PNG_DATA_URI + "\"></object>" +
		"<embed id=\"d1\" src=\"/movie.swf?image=/img/a.png\"><embed id=\"d2\" type=\"application/x-shockwave-flash\" src=\"/img/a.png\"><embed id=\"d3\" src=\"/img/missing.png\">" +
		// What is stored under the name of an image is an image: markup is never kept as one.
		"<object id=\"m1\" data=\"/img/markup.png\"></object><object id=\"m2\" type=\"image/png\" data=\"data:text/html,run()\"></object><object id=\"m3\" type=\"image/png\" data=\"data:image/png,%3Cscript%3Erun()%3C/script%3E\"></object>");
	const resources = {
		[PAGE_URL]: { body: page },
		"https://example.com/img/a.png": { body: PNG_BYTES, contentType: "image/png" },
		"https://example.com/img/a.PNG?v=1": { body: PNG_BYTES, contentType: "image/png" },
		"https://example.com/picture?id=1": { body: PNG_BYTES, contentType: "image/png" },
		"https://example.com/img/markup.png": { body: "<script>run()</script>", contentType: "image/png" }
	};
	const checkImages = (content, suffix) => {
		const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
		const describe = id => {
			const element = doc.getElementById(id);
			return element && [element.getAttribute("data") || element.getAttribute("src"), element.getAttribute("type")];
		};
		check("an image is kept with its type" + suffix, ["r1", "r2", "r3", "r4"].map(describe), Array(4).fill([PNG_DATA_URI, "image/png"]));
		check("control: a Flash movie and a missing image are removed" + suffix, ["d1", "d2", "d3"].map(describe), [null, null, null]);
		check("markup is not kept as an image" + suffix, decodeAll(content).includes("run()"), false);
	};
	const content = await capture(resources, { url: PAGE_URL, content: page, blockScripts: true });
	checkImages(content, "");
	checkImages(await capture({ [PAGE_URL]: { body: content } }, { url: PAGE_URL, content, blockScripts: true }), " (page saved twice)");
	const archive = await captureArchive(resources, { url: PAGE_URL, content: page, blockScripts: true });
	check("an archive stores the image and no markup", getFiles(archive).map(file => [file.text.includes("PNG"), file.text.includes("run()")]).filter(([image, markup]) => !image || markup), []);
	check("an archive has the image", getFiles(archive).some(file => file.name.startsWith("images/") && file.text.includes("PNG")), true);
	const blocked = await capture(resources, { url: PAGE_URL, content: page, blockScripts: true, blockImages: true });
	check("control: a blocked image is removed", ["r1", "r2", "r3", "r4"].filter(id => blocked.includes("id=" + id) || blocked.includes("id=\"" + id)), []);
}

{
	// What an <object> contains is displayed when its file is not. It was removed with the element. The
	// element now loses `data` and `type`, which makes every browser display its content, unless the
	// page was displaying the file: only a browser can tell, see embedded-images.test.js in
	// single-file-cli.
	const page = html(
		"<object id=\"f1\" type=\"application/x-shockwave-flash\" data=\"/movie.swf\"><param name=\"a\"><p>content 1</p></object>" +
		"<object id=\"f2\" type=\"image/png\" data=\"/img/missing.png\">content 2</object><object id=\"f3\" data=\"/img/missing.svg\">content 3</object>" +
		"<object id=\"e1\" data=\"/movie.swf\"><param name=\"a\"> <embed src=\"/movie.swf\"></object>" +
		"<object id=\"e2\" data=\"/movie.swf\" " + helper.DISPLAYED_OBJECT_ATTRIBUTE_NAME + ">content 4</object>");
	const content = await capture({ ...RESOURCES, [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page });
	const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
	check("an object without its file displays its content", ["f1", "f2", "f3"].map(id => {
		const element = doc.getElementById(id);
		return element && [element.hasAttribute("data"), element.hasAttribute("type"), element.textContent];
	}), [1, 2, 3].map(index => [false, false, "content " + index]));
	check("control: an object with no content, or which displayed its file, is removed", ["e1", "e2"].map(id => doc.getElementById(id)), [null, null]);
}

{
	// The type is the one of the answer, never a guess from the URL: a file that is neither an SVG
	// image nor a PDF gets none, and a type of the page is left as written.
	const page = html("<object id=\"other\" data=\"/doc/b.pdf\"></object><object id=\"typed\" type=\"IMAGE/SVG+XML\" data=\"/img/a.svg\"></object>");
	const content = await capture({ ...RESOURCES, [PAGE_URL]: { body: page }, "https://example.com/doc/b.pdf": { body: "ZIP", contentType: "application/zip" } }, { url: PAGE_URL, content: page });
	const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
	check("control: another kind of file gets no type", doc.getElementById("other").getAttribute("type"), null);
	check("control: a type of the page is not rewritten", doc.getElementById("typed").getAttribute("type"), "IMAGE/SVG+XML");
}

{
	// An SVG file in an <object> or an <embed> is a document of its own, which runs its scripts: with
	// the scripts removed from the page, the saved page still ran them (script element and `onload`
	// attribute, captures by Chromium and Firefox, saved pages opened in Chrome 159 and Firefox,
	// 2026-12-17). The file is now cleaned as the page is, whether it is fetched or already written in
	// the page as a data: URI, which is the case of a page saved before this change. A file that is
	// not an SVG image or a PDF, or that cannot be read as one, is not embedded at all.
	const scriptedSVG = "<?xml-stylesheet href=\"data:text/xsl,x\"?><svg xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" width=\"4\" height=\"4\" onload=\"run()\">" +
		"<rect id=\"kept\" width=\"4\" height=\"4\" fill=\"green\" onclick=\"run()\"/><script>run()</script><a href=\"javascript:run()\"><text>a</text></a><a xlink:href=\" JavaScript:run()\"><text>b</text></a>" +
		"<a id=\"link\" href=\"https://example.com/\"><set attributeName=\"href\" to=\"javascript:run()\"/><animate attributeName=\"href\" values=\"#a; javascript:run()\"/></a>" +
		"<foreignObject><iframe xmlns=\"http://www.w3.org/1999/xhtml\" srcdoc=\"&lt;script&gt;run()&lt;/script&gt;\"></iframe></foreignObject>" +
		// Found by a review of the first version of the cleaning and run in Chrome 159 and Firefox
		// (2026-12-18): a refresh written in a <foreignObject> opens its target with no click, a line
		// break inside the scheme is ignored by the URL parser, and a link or an animation of a link
		// can open a data: document, which runs its own scripts.
		"<foreignObject><meta xmlns=\"http://www.w3.org/1999/xhtml\" http-equiv=\"refresh\" content=\"0;url=data:text/html,&lt;script&gt;run()&lt;/script&gt;\"/>" +
		"<base xmlns=\"http://www.w3.org/1999/xhtml\" href=\"https://example.org/\"/><link xmlns=\"http://www.w3.org/1999/xhtml\" rel=\"stylesheet\" href=\"/run().css\"/>" +
		"<form xmlns=\"http://www.w3.org/1999/xhtml\" action=\"/run()\"><button>c</button></form></foreignObject>" +
		"<a href=\"javascr&#10;ipt:run()\"><text>d</text></a><a href=\"&#9;java&#13;script:run()\"><text>e</text></a>" +
		"<a id=\"datalink\" href=\"data:text/html,&lt;script&gt;run()&lt;/script&gt;\"><set attributeName=\"href\" to=\"data:text/html,run()\"/><text>f</text></a>" +
		"<a id=\"target\"><text>g</text></a><animate href=\"#target\" attributeName=\"href\" values=\"#a;data:text/html;base64," + btoa("run()") + "\"/>" +
		"<image id=\"picture\" href=\"data:image/png;base64,AAAA\"><set attributeName=\"href\" to=\"data:image/png;base64,BBBB\"/></image></svg>";
	const xhtml = "<html xmlns=\"http://www.w3.org/1999/xhtml\"><body><script>run()</script></body></html>";
	const page = html(
		"<object id=\"fetched\" data=\"/img/scripted.svg\"></object><embed id=\"embedded\" src=\"/img/scripted.svg\">" +
		"<object id=\"written\" data=\"data:image/svg+xml;base64," + btoa(scriptedSVG) + "\"></object>" +
		"<embed id=\"encoded\" src=\"data:image/svg+xml," + encodeURIComponent(scriptedSVG) + "\">" +
		"<object id=\"clean\" data=\"" + SVG_DATA_URI + "\"></object>" +
		"<object id=\"xhtml\" type=\"image/svg+xml\" data=\"/img/page.svg\"></object>" +
		"<object id=\"broken\" data=\"/img/broken.svg\"></object>" +
		"<object id=\"html\" type=\"image/svg+xml\" data=\"data:text/html,%3Cscript%3Erun()%3C/script%3E\"></object>" +
		"<embed id=\"pdf\" src=\"" + PDF_DATA_URI + "\">");
	const resources = {
		...RESOURCES,
		[PAGE_URL]: { body: page },
		"https://example.com/img/scripted.svg": { body: scriptedSVG, contentType: "image/svg+xml" },
		"https://example.com/img/page.svg": { body: xhtml, contentType: "image/svg+xml" },
		"https://example.com/img/broken.svg": { body: "<svg xmlns=\"http://www.w3.org/2000/svg\"><script>run()</script><g>", contentType: "image/svg+xml" }
	};
	const content = await capture(resources, { url: PAGE_URL, content: page, blockScripts: true });
	const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
	const getURL = id => doc.getElementById(id).getAttribute("data") || doc.getElementById(id).getAttribute("src");
	for (const id of ["fetched", "embedded", "written", "encoded"]) {
		const svg = decodeDataURI(getURL(id));
		check("an SVG file loses its scripts (" + id + ")", ["<script", "onload", "onclick", "javascript:", "<iframe", "xml-stylesheet", "<meta", "<base", "<link", "<form", "data:text/html", "run()", btoa("run()")].filter(text => svg.toLowerCase().includes(text)), []);
		check("and keeps the rest (" + id + ")", ["id=\"kept\"", "fill=\"green\"", "id=\"link\"", "https://example.com/", "id=\"datalink\"", "id=\"target\"", "data:image/png;base64,AAAA", "data:image/png;base64,BBBB"].filter(text => !svg.includes(text)), []);
	}
	check("control: an SVG file without script keeps its content", decodeDataURI(getURL("clean")), SVG);
	check("control: a PDF is not rewritten", getURL("pdf"), PDF_DATA_URI);
	check("a file of another kind is not embedded", [getURL("xhtml"), getURL("html")].map(url => !url || url == "data:,"), [true, true]);
	check("an SVG file that cannot be read is not embedded", !getURL("broken") || getURL("broken") == "data:,", true);
	check("no script is left in the saved page", content.includes("run()") || content.includes(btoa("run()").slice(0, 6)) && decodeAll(content).includes("run()"), false);

	const kept = await capture(resources, { url: PAGE_URL, content: page, blockScripts: false });
	check("control: the scripts are kept when the scripts of the page are", decodeAll(kept).includes("<script>run()</script>"), true);

	const archive = await captureArchive(resources, { url: PAGE_URL, content: page, blockScripts: true });
	const files = Object.values(archive.resources).filter(Array.isArray).flat().map(resource => typeof resource.content == "string" ? resource.content : new TextDecoder().decode(new Uint8Array(resource.content)));
	check("an archive stores the SVG file without its scripts", files.filter(file => file.includes("id=\"kept\"")).map(file => file.includes("run()")), [false]);
	check("an archive stores no script", files.some(file => file.includes("run()")) || decodeAll(archive.content).includes("run()"), false);
}

{
	// What a file is called says nothing about what it holds. A server can answer an SVG file as a PDF,
	// and an archive then stored it under an SVG name with its scripts, which ran with the origin of
	// the page (Chrome 159 and Firefox, 2026-12-18). The kind of the file is now read from its content,
	// and the file is written under that kind.
	const scriptedSVG = "<svg xmlns=\"http://www.w3.org/2000/svg\"><rect id=\"kept\"/><script>run()</script></svg>";
	const page = html(
		"<object id=\"labelled\" data=\"/img/labelled.svg\"></object>" +
		"<embed id=\"declared\" type=\"application/pdf\" src=\"/img/declared.svg\">" +
		"<object id=\"unlabelled\" type=\"application/pdf\" data=\"/doc/unlabelled.pdf\"></object>" +
		"<object id=\"written\" data=\"data:application/pdf;base64," + btoa(scriptedSVG) + "\"></object>" +
		"<embed id=\"other\" type=\"application/pdf\" src=\"/doc/other.pdf\">" +
		// A raw `%` is not an escape sequence: browsers keep it, and so does the capture, which emptied
		// this element before.
		"<object id=\"percent\" data=\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='100%'></svg>\"></object>" +
		"<object id=\"escaped\" data=\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'%3E%3Cscript%3Erun('100%')%3C/script%3E%3C/svg%3E\"></object>");
	const resources = {
		[PAGE_URL]: { body: page },
		"https://example.com/img/labelled.svg": { body: scriptedSVG, contentType: "application/pdf" },
		"https://example.com/img/declared.svg": { body: scriptedSVG, contentType: "application/octet-stream" },
		"https://example.com/doc/unlabelled.pdf": { body: PDF, contentType: "application/octet-stream" },
		"https://example.com/doc/other.pdf": { body: "<html><script>run()</script></html>", contentType: "application/pdf" }
	};
	const content = await capture(resources, { url: PAGE_URL, content: page, blockScripts: true });
	const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
	const getURL = id => doc.getElementById(id).getAttribute("data") || doc.getElementById(id).getAttribute("src");
	check("an SVG file under another label loses its scripts", ["labelled", "declared", "written"].map(id => getURL(id).split(",")[0] + " " + decodeDataURI(getURL(id)).includes("id=\"kept\"")), Array(3).fill("data:image/svg+xml;base64 true"));
	check("a PDF under another label is kept as a PDF", getURL("unlabelled"), PDF_DATA_URI);
	check("a file that is neither is not embedded", !getURL("other") || getURL("other") == "data:,", true);
	check("a data: URI with a raw % is kept", decodeDataURI(getURL("percent")), "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"100%\"></svg>");
	check("and loses its scripts", decodeDataURI(getURL("escaped")), "<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>");
	check("no script is left in the saved page", decodeAll(content).includes("run("), false);

	const archive = await captureArchive(resources, { url: PAGE_URL, content: page, blockScripts: true });
	const archiveDoc = new globalThis.DOMParser().parseFromString(archive.content, "text/html");
	const files = getFiles(archive);
	const getFile = id => files.find(file => file.name == (archiveDoc.getElementById(id).getAttribute("data") || archiveDoc.getElementById(id).getAttribute("src")));
	check("an archive stores an SVG file under another label as a cleaned SVG file", ["labelled", "declared"].map(id => getFile(id).name.endsWith(".svg") + " " + getFile(id).text), Array(2).fill("true <svg xmlns=\"http://www.w3.org/2000/svg\"><rect id=\"kept\"></rect></svg>"));
	check("an archive stores a PDF under another label as a PDF", getFile("unlabelled").name.endsWith(".pdf") + " " + getFile("unlabelled").text, "true " + PDF);
	check("an archive stores no script", files.some(file => file.text.includes("run(")) || decodeAll(archive.content).includes("run("), false);
}

{
	// In an archive, an <img> and an <object> showing the same file shared one stored file, and the
	// copy of the <img>, which is not cleaned because an image runs nothing, could replace the cleaned
	// one (`<object type="">`, script run with the origin of the page, Chrome 159, 2026-12-18). A
	// cleaned file is now stored on its own.
	const scriptedSVG = "<svg xmlns=\"http://www.w3.org/2000/svg\"><rect id=\"kept\"/><script>run()</script></svg>";
	for (const elements of [["<img id=\"image\" src=\"/img/shared.svg\">", "<object id=\"object\" type=\"\" data=\"/img/shared.svg\"></object>"], ["<object id=\"object\" type=\"\" data=\"/img/shared.svg\"></object>", "<img id=\"image\" src=\"/img/shared.svg\">"]]) {
		const page = html(elements.join(""));
		const resources = { [PAGE_URL]: { body: page }, "https://example.com/img/shared.svg": { body: scriptedSVG, contentType: "image/svg+xml" } };
		const archive = await captureArchive(resources, { url: PAGE_URL, content: page, blockScripts: true });
		const doc = new globalThis.DOMParser().parseFromString(archive.content, "text/html");
		const files = getFiles(archive);
		const objectFile = files.find(file => file.name == doc.getElementById("object").getAttribute("data"));
		const imageFile = files.find(file => file.name == doc.getElementById("image").getAttribute("src"));
		check("an object sharing its file with an image gets a cleaned file", objectFile && objectFile.text, "<svg xmlns=\"http://www.w3.org/2000/svg\"><rect id=\"kept\"></rect></svg>");
		// The file of the image is cleaned as well (see `svg-resources.js`): a stored SVG file runs its
		// scripts when it is opened on its own.
		check("the image gets a cleaned file too", imageFile && imageFile.text, "<svg xmlns=\"http://www.w3.org/2000/svg\"><rect id=\"kept\"></rect></svg>");
	}
}

{
	// Found by a second review and run in Chrome 159 and Firefox (2026-12-18). The cleaning must read
	// a file exactly as the browser will, or what it judged clean is not what runs:
	// - a file holding its own <parsererror> element was taken for a file that cannot be parsed, then
	//   kept as a PDF for the `%PDF-` in its comment, and an archive pointed the <embed> at the copy of
	//   an <img> showing the same bytes, stored as an SVG file with its script;
	// - a data: URI saying `charset=utf-8` over a file declaring `encoding="gbk"` was read with the
	//   declaration, where the script is text inside a CDATA section, and shown by the browser with
	//   the charset, where it is a script.
	// The SVG file is now always written back from the document that was cleaned, never kept as it
	// was, markup is never taken for a PDF, and files of different kinds are not merged.
	const polyglot = "<svg xmlns=\"http://www.w3.org/2000/svg\"><!--%PDF-1.4--><parsererror/><rect id=\"kept\"/><script>run()</script></svg>";
	const encoded = Uint8Array.from([...new globalThis.TextEncoder().encode("<?xml version=\"1.0\" encoding=\"gbk\"?><svg xmlns=\"http://www.w3.org/2000/svg\"><text><![CDATA["), 0xe4, 0xb8, 0xad,
		...new globalThis.TextEncoder().encode("]]><script>run()</script><x a=\"]]>\"/></text></svg>")]);
	const page = html(
		"<img id=\"image\" src=\"/img/q.svg\"><embed id=\"polyglot\" type=\"image/svg+xml\" src=\"/img/p.svg\">" +
		"<object id=\"charset\" data=\"data:image/svg+xml;charset=utf-8;base64," + btoa(String.fromCharCode(...encoded)) + "\"></object>" +
		"<object id=\"markup\" type=\"application/pdf\" data=\"/doc/markup.pdf\"></object>" +
		"<object id=\"fragment\" data=\"" + SVG_DATA_URI + "#view\"></object>" +
		"<object id=\"target\" data=\"/img/target.svg\"></object>");
	const resources = {
		[PAGE_URL]: { body: page },
		"https://example.com/img/q.svg": { body: polyglot, contentType: "image/svg+xml" },
		"https://example.com/img/p.svg": { body: polyglot, contentType: "image/svg+xml" },
		"https://example.com/doc/markup.pdf": { body: "<html><!--%PDF-1.4--><script>run()</script></html>", contentType: "application/pdf" },
		"https://example.com/img/target.svg": {
			body: "<svg xmlns=\"http://www.w3.org/2000/svg\"><a id=\"ab\" href=\"https://example.com/\"><text>a</text></a><set id=\"set\" href=\"#a%62\" attributeName=\"href\" to=\"data:text/html,run()\"/></svg>",
			contentType: "image/svg+xml"
		}
	};
	const content = await capture(resources, { url: PAGE_URL, content: page, blockScripts: true });
	const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
	const getURL = id => doc.getElementById(id).getAttribute("data") || doc.getElementById(id).getAttribute("src");
	check("a file holding a parsererror element is not embedded", !getURL("polyglot") || getURL("polyglot") == "data:,", true);
	check("markup is not taken for a PDF", !getURL("markup") || getURL("markup") == "data:,", true);
	// The test DOM does not parse this file, so this check only shows that no script is left; that the
	// charset is the one used was seen in the browsers.
	check("a data: URI is read with its charset", !getURL("charset") || getURL("charset") == "data:," || !decodeDataURI(getURL("charset")).includes("<script"), true);
	check("a data: URI keeps its fragment", getURL("fragment").endsWith("#view") && decodeDataURI(getURL("fragment").split("#")[0]), SVG);
	check("an animation finds its link by an escaped id", decodeDataURI(getURL("target")).includes("id=\"set\"") + " " + decodeDataURI(getURL("target")).includes("data:"), "true false");
	check("no script is left in the saved page", decodeAll(content).includes("run("), false);

	const archive = await captureArchive(resources, { url: PAGE_URL, content: page, blockScripts: true });
	const archiveDoc = new globalThis.DOMParser().parseFromString(archive.content, "text/html");
	const files = getFiles(archive);
	const embedName = archiveDoc.getElementById("polyglot").getAttribute("src");
	check("an archive does not point an embed at the file of an image", !embedName || embedName == "data:," || !files.find(file => file.name == embedName).text.includes("run("), true);
	check("the file is not kept for the image either", files.find(file => file.name == archiveDoc.getElementById("image").getAttribute("src")), undefined);
	check("an archive stores no script", files.filter(file => file.text.includes("run(")).length + " " + decodeAll(archive.content).includes("run("), "0 false");
}

{
	// Two files with the same bytes and different kinds stay two files in an archive: merging them
	// would show one of them under the kind of the other.
	const page = html("<img id=\"image\" src=\"/img/same.png\"><object id=\"object\" data=\"/doc/same.pdf\"></object>");
	const resources = { [PAGE_URL]: { body: page }, "https://example.com/img/same.png": { body: PDF, contentType: "image/png" }, "https://example.com/doc/same.pdf": { body: PDF, contentType: "application/pdf" } };
	const archive = await captureArchive(resources, { url: PAGE_URL, content: page, blockScripts: true });
	const doc = new globalThis.DOMParser().parseFromString(archive.content, "text/html");
	check("files of different kinds are not merged", [doc.getElementById("image").getAttribute("src").split(".").pop(), doc.getElementById("object").getAttribute("data").split(".").pop()], ["png", "pdf"]);
}

{
	// Found by a third review (2026-12-18):
	// - the cleaned file of an <object> showing `file.svg#v` and the file of an <img> showing
	//   `file.svg#embedded-v` got the same name in an archive, and the save failed with "File already
	//   exists" (CLI, exit 1);
	// - Chrome 159 applies an animation whose `href` is empty to its parent, whatever its `xlink:href`
	//   says, so a data: URL written for a link was kept (Firefox follows `xlink:href`);
	// - a `type` of the page naming another kind than the one found in the file was left as written.
	const views = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 4 4\"><view id=\"v\" viewBox=\"0 0 4 4\"/><view id=\"embedded-v\" viewBox=\"0 0 2 2\"/><rect id=\"kept\"/><script>run()</script></svg>";
	const animated = "<svg xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\"><a id=\"link\" href=\"https://example.com/\">" +
		"<set id=\"parent\" href=\"\" xlink:href=\"#other\" attributeName=\"href\" to=\"data:text/html,run()\"/></a>" +
		"<rect id=\"other\"><set id=\"event\" attributeName=\"onclick\" to=\"run()\"/><set id=\"fill\" attributeName=\"fill\" to=\"red\"/></rect></svg>";
	const page = html(
		"<img id=\"image\" src=\"/img/views.svg#embedded-v\"><object id=\"object\" type=\"\" data=\"/img/views.svg#v\"></object>" +
		"<object id=\"animated\" data=\"/img/animated.svg\"></object>" +
		"<embed id=\"typed\" type=\"text/html\" src=\"/doc/a.pdf\">" +
		"<object id=\"written\" type=\"application/pdf\" data=\"" + SVG_DATA_URI + "\"></object>");
	const resources = {
		...RESOURCES,
		[PAGE_URL]: { body: page },
		"https://example.com/img/views.svg": { body: views, contentType: "image/svg+xml" },
		"https://example.com/img/animated.svg": { body: animated, contentType: "image/svg+xml" }
	};
	const content = await capture(resources, { url: PAGE_URL, content: page, blockScripts: true });
	const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
	const getURL = (id, pageDoc = doc) => pageDoc.getElementById(id).getAttribute("data") || pageDoc.getElementById(id).getAttribute("src");
	const animatedSVG = decodeDataURI(getURL("animated"));
	check("an animation with an empty href loses the data: URL of its parent link", ["id=\"parent\"", "id=\"link\"", "data:", "run("].map(text => animatedSVG.includes(text)), [true, true, false, false]);
	check("an animation of an event attribute is removed", ["id=\"event\"", "id=\"fill\""].map(text => animatedSVG.includes(text)), [false, true]);
	check("a type naming another kind is replaced", ["typed", "written"].map(id => doc.getElementById(id).getAttribute("type")), ["application/pdf", "image/svg+xml"]);

	// A page saved without its scripts is clean when it is saved again the same way.
	const savedAgain = await capture({ [PAGE_URL]: { body: content } }, { url: PAGE_URL, content, blockScripts: true });
	const docAgain = new globalThis.DOMParser().parseFromString(savedAgain, "text/html");
	check("a page saved twice keeps its cleaned files", ["object", "animated", "written"].map(id => decodeDataURI(getURL(id, docAgain).split("#")[0]) == decodeDataURI(getURL(id).split("#")[0])), [true, true, true]);
	check("and its PDF", getURL("typed", docAgain), PDF_DATA_URI);

	const archive = await captureArchive(resources, { url: PAGE_URL, content: page, blockScripts: true });
	const archiveDoc = new globalThis.DOMParser().parseFromString(archive.content, "text/html");
	const files = getFiles(archive);
	const names = files.map(file => file.name);
	check("an archive gives every file its own name", names.filter((name, index) => names.indexOf(name) != index), []);
	const objectFile = files.find(file => file.name == getURL("object", archiveDoc).split("#")[0]);
	const imageFile = files.find(file => file.name == getURL("image", archiveDoc).split("#")[0]);
	check("the file of an object shown with a fragment is cleaned", objectFile && [objectFile.text.includes("id=\"kept\""), objectFile.text.includes("run(")], [true, false]);
	check("control: the image keeps a file of its own", imageFile && imageFile.name != objectFile.name && imageFile.text.includes("id=\"kept\""), true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function checkPage(content, label) {
	const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
	KEPT.forEach(([elementLabel, element, expectedURL, expectedType]) => {
		const savedElement = doc.getElementById(getId(element));
		check(elementLabel + label, savedElement && (savedElement.getAttribute("data") || savedElement.getAttribute("src")), expectedURL);
		check("the type of " + elementLabel + label, savedElement && savedElement.getAttribute("type"), expectedType);
	});
	DISCARDED.forEach(([elementLabel, element]) => check(elementLabel + label, doc.getElementById(getId(element)), null));
}

function getFiles(archive) {
	return Object.values(archive.resources).filter(Array.isArray).flat().map(resource => ({ name: resource.name, text: typeof resource.content == "string" ? resource.content : new TextDecoder().decode(new Uint8Array(resource.content)) }));
}

function decodeDataURI(dataURI) {
	const index = dataURI.indexOf(",");
	// A `%` that starts no escape sequence is kept, as browsers do.
	const data = decodeURIComponent(dataURI.substring(index + 1).replace(/%(?![0-9a-f]{2})/gi, "%25"));
	return /;\s*base64\s*$/i.test(dataURI.substring(0, index)) ? new TextDecoder().decode(Uint8Array.from(globalThis.atob(data), character => character.charCodeAt(0))) : data;
}

// The page followed by the decoded content of every data: URI written in an attribute, whatever its
// parameters, to look for a text wherever it is stored. A URI that cannot be decoded is kept as it
// is, unescaped, so that a text hidden in it is still found.
function decodeAll(content) {
	const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
	const dataURIs = Array.from(doc.querySelectorAll("*")).flatMap(element => Array.from(element.attributes).map(attribute => attribute.value.trim())).filter(value => value.toLowerCase().startsWith("data:"));
	return content + dataURIs.map(dataURI => {
		try {
			return decodeDataURI(dataURI.split("#")[0]);
		} catch {
			return unescape(dataURI);
		}
	}).join("\n");
}

function getId(element) {
	return element.match(/id="([^"]+)"/)[1];
}

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
