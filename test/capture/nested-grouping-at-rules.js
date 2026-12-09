import "./dom.js";

// A style rule inside `@supports`, `@container`, `@scope` or `@starting-style`, itself nested in a
// style rule: `.s { @supports (color: red) { em :not(#i3) { color: red } } }`. css-tree 4.1.5 parses
// the block of these four at-rules without nested rules when the at-rule is inside a style rule, so
// `em :not(#i3) { color: red }` was read as a declaration named `em` with a raw value, and written
// back as `em:not(#i3) { color: red }`: the space is the descendant combinator, and without it the
// rule applies to the `em` itself (measured in Chrome 158, where `#i3` was black on the page and
// the `em` red in the saved page). `@media` and `@layer` were already parsed as expected.
// Reported as https://github.com/eslint/csstree/issues/175; the vendored build carries the change
// of https://github.com/eslint/csstree/pull/188 until a release has it (css-tree-build/build.js).
import { capture, html } from "./common.js";
import * as cssTree from "../../vendor/css-tree.js";

const PAGE_URL = "https://example.com/page.html";
const NESTED_RULE = "em :not(#i3){color:red}";
const AT_RULES = ["@supports (color:red)", "@container (width>1px)", "@scope (.t)", "@starting-style"];

let failed = false;

for (const atRule of AT_RULES) {
	const css = ".s{" + atRule + "{" + NESTED_RULE + "}}";
	let errorCount = 0;
	const ast = cssTree.parse(css, { onParseError: () => errorCount++ });
	const types = [];
	cssTree.walk(ast, node => {
		if (node.type == "Rule" || node.type == "Raw" || node.type == "Declaration") {
			types.push(node.type);
		}
	});
	check(atRule + ": the nested rule is parsed as a rule", { types: types.slice(-2), errorCount }, { types: ["Rule", "Declaration"], errorCount: 0 });
	for (const removeUnusedStyles of [true, false]) {
		check(atRule + ": the nested rule is saved with its combinator" + (removeUnusedStyles ? "" : " (unused styles kept)"), await save(css, { removeUnusedStyles }), css);
	}
}
check("a nested rule matching nothing is removed, the declarations around it are kept", await save(".s{@supports (color:red){b{color:red}em{color:blue}margin:0}}", { removeUnusedStyles: true }), ".s{@supports (color:red){em{color:blue}margin:0}}");
check("control: declarations alone in the block", await save(".s{@supports (color:red){color:red;margin:0}}", { removeUnusedStyles: true }), ".s{@supports (color:red){color:red;margin:0}}");
check("control: the same rule under @media", await save(".s{@media screen{" + NESTED_RULE + "}}", { removeUnusedStyles: true }), ".s{@media screen{" + NESTED_RULE + "}}");
check("control: the same rule under a top-level @supports", await save("@supports (color:red){" + NESTED_RULE + "}", { removeUnusedStyles: true }), "@supports (color:red){" + NESTED_RULE + "}");

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

async function save(css, options) {
	const page = html("<div class=\"s\"><div class=\"t\"><em><span id=\"i3\">a</span><span>b</span></em></div></div>", "<style>" + css + "</style>");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, compressCSS: true, ...options });
	return (content.match(/<style>(.*?)<\/style>/s) || [])[1];
}

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
