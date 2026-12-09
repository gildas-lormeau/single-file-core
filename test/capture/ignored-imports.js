import "./dom.js";

// A browser ignores an @import that is not at the start of its stylesheet: inside a block
// (`@media`, `@layer`, a style rule), after a style rule or another at-rule, or after a `@layer`
// statement that itself follows an @import (css-cascade-5, "@import rules must precede all other
// valid at-rules and style rules [...] ignoring @charset and @layer statement rules"). Every
// @import was inlined, so a stylesheet the page never applied was applied in the saved page
// (measured in Chrome 158 with default options, 2026-12-09). An ignored @import is now removed
// before anything is fetched. A rule the browser drops (an unknown at-rule, a style rule whose
// selector it rejects) ends nothing, so an @import after it is still inlined.
import { capture, captureArchive, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const BASE_URL = "https://example.com/";
const NAMES = ["first", "in-media", "in-layer", "in-rule", "after-rule", "after-layer", "after-statement", "after-media", "after-unknown", "nested", "nested-late", "wrapped", "wrapped-inner"];
const STYLES = {
	valid: "@charset \"utf-8\"; @layer base; @import url(first.css); @import url(nested.css) screen;",
	inMedia: "@media screen { @import url(in-media.css); .x { margin: 0; } }",
	inLayer: "@layer block { @import url(in-layer.css); }",
	inRule: "p { @import url(in-rule.css); margin: 0; }",
	afterRule: "p { margin: 0; } @import url(after-rule.css);",
	afterLayer: "@layer block { p { margin: 0; } } @import url(after-layer.css);",
	afterStatement: "@import url(first.css); @layer late; @import url(after-statement.css);",
	afterMedia: "@media print { p { margin: 0; } } @import url(after-media.css);",
	afterUnknown: "@unknown-rule x; @import url(after-unknown.css);",
	wrapped: "@import url(wrapped.css) layer(theme) screen;"
};
const RESOURCES = { [PAGE_URL]: { body: "" } };
NAMES.forEach(name => RESOURCES[BASE_URL + name + ".css"] = { body: "." + name + " { color: red; }", contentType: "text/css" });
RESOURCES[BASE_URL + "nested.css"].body = "@import url(first.css); .nested { color: red; } @import url(nested-late.css);";
RESOURCES[BASE_URL + "wrapped.css"].body = "@import url(wrapped-inner.css); .wrapped { color: red; } @import url(nested-late.css);";

let failed = false;

for (const [label, save] of [["", saveInline], [" (archive)", saveArchive]]) {
	check("an @import at the start of the sheet is inlined" + label, await save(STYLES.valid), ["first", "nested"]);
	check("inside @media it is ignored" + label, await save(STYLES.inMedia), []);
	check("inside a @layer block" + label, await save(STYLES.inLayer), []);
	check("inside a style rule" + label, await save(STYLES.inRule), []);
	check("after a style rule" + label, await save(STYLES.afterRule), []);
	check("after a @layer block" + label, await save(STYLES.afterLayer), []);
	check("after a @layer statement that follows an @import" + label, await save(STYLES.afterStatement), ["first"]);
	check("after another at-rule" + label, await save(STYLES.afterMedia), []);
	check("an unknown at-rule ends nothing" + label, await save(STYLES.afterUnknown), ["after-unknown"]);
	check("the imports of an imported sheet follow the same rule, under its layer and media" + label, await save(STYLES.wrapped), ["wrapped", "wrapped-inner"]);
}
{
	const content = await capture(RESOURCES, { url: PAGE_URL, content: html("<style>" + STYLES.inMedia + STYLES.afterRule + "</style>"), removeUnusedStyles: false, compressCSS: true });
	check("no ignored @import is left in the saved sheet", content.includes("@import"), false);
	check("control: the rules around it are kept", content.includes("@media screen{.x{margin:0}}") && content.includes("p{margin:0}"), true);
}

async function saveInline(styles) {
	const page = html("<style>" + styles + "</style>");
	return getNames(await capture(RESOURCES, { url: PAGE_URL, content: page, removeUnusedStyles: false }));
}

async function saveArchive(styles) {
	const page = html("<style>" + styles + "</style>");
	const { content, resources } = await captureArchive(RESOURCES, { url: PAGE_URL, content: page, removeUnusedStyles: false });
	return getNames(content + Array.from(resources.stylesheets.values()).map(resource => resource.content).join("\n"));
}

function getNames(content) {
	return NAMES.filter(name => content.includes("." + name + "{") || content.includes("." + name + " {"));
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
