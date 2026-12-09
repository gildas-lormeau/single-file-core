import "./dom.js";

import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";

// An `@scope` written inside a style rule, as in `.p { @scope (.s) { span { color: red } } }`.
// Measured on 2026-12-09 in Chrome 158 and Firefox 161, which agree on every case below:
// - the <scope-start> is nested under the outer rule, so only a `.s` inside `.p` is a scoping root,
//   and `(> .s)` or `(& > .s)` mean a child of `.p`;
// - the block is scoped and not nested: `span` is a span under the root, `&` is the root itself and
//   `.p span` matches nothing, since `.p` is outside the root.
// The pass removing unused styles got both wrong. It kept the outer rule as the nesting parent of
// the block, so `span` was searched as a span under a `.p` under the root and `&` as `.p`, and it
// queried the <scope-start> on the document as written, where `> .s` is not a valid query. In both
// cases nothing matched and the rule, which the browser applies, was removed.
const cases = [
	{
		label: "a rule of a scope nested in a rule is matched under the scoping root",
		css: ".p { @scope (.s) { span { color: red } } }",
		body: "<div class=\"p\"><div class=\"s\"><span>t</span></div></div>",
		kept: [".p{@scope (.s){span{color:red}}}"],
		removed: []
	},
	{
		label: "& in the block is the scoping root",
		css: ".p { @scope (.s) { & { color: red } } }",
		body: "<div class=\"p\"><div class=\"s\">t</div></div>",
		kept: ["&{color:red}"],
		removed: []
	},
	{
		label: "& followed by a descendant in the block",
		css: ".p { @scope (.s) { & span { color: red } } }",
		body: "<div class=\"p\"><div class=\"s\"><span>t</span></div></div>",
		kept: ["& span{color:red}"],
		removed: []
	},
	{
		label: "a relative selector in the block",
		css: ".p { @scope (.s) { > span { color: red } } }",
		body: "<div class=\"p\"><div class=\"s\"><span>t</span></div></div>",
		kept: [">span{color:red}"],
		removed: []
	},
	{
		label: "a scope start beginning with a combinator is relative to the outer rule",
		css: ".p { @scope (> .s) { span { color: red } } }",
		body: "<div class=\"p\"><div class=\"s\"><span>t</span></div></div>",
		kept: ["span{color:red}"],
		removed: []
	},
	{
		label: "a scope start using & is relative to the outer rule",
		css: ".p { @scope (& > .s) { span { color: red } } }",
		body: "<div class=\"p\"><div class=\"s\"><span>t</span></div></div>",
		kept: ["span{color:red}"],
		removed: []
	},
	{
		label: "a scope with a limit",
		css: ".p { @scope (.s) to (.lim) { span { color: red } } }",
		body: "<div class=\"p\"><div class=\"s\"><span>t</span><div class=\"lim\"></div></div></div>",
		kept: ["span{color:red}"],
		removed: []
	},
	{
		label: "a scope nested two rules deep",
		css: ".a { .b { @scope (.s) { span { color: red } } } }",
		body: "<div class=\"a\"><div class=\"b\"><div class=\"s\"><span>t</span></div></div></div>",
		kept: ["span{color:red}"],
		removed: []
	},
	{
		label: "a rule nested in a rule of the block",
		css: ".p { @scope (.s) { div { span { color: red } } } }",
		body: "<div class=\"p\"><div class=\"s\"><div><span>t</span></div></div></div>",
		kept: ["span{color:red}"],
		removed: []
	},
	{
		label: "a layer in the block keeps its rules",
		css: "@layer one, two; .p { @scope (.s) { @layer two { span { color: red } } @layer one { span { color: blue } } } }",
		body: "<div class=\"p\"><div class=\"s\"><span>t</span></div></div>",
		kept: ["@layer two{span{color:red}}"],
		removed: []
	},
	{
		label: "the nearest scoping root wins, whatever the order",
		css: ".p { @scope (.in) { span { color: red } } @scope (.out) { span { color: blue } } }",
		body: "<div class=\"p\"><div class=\"out\"><div class=\"in\"><span>t</span></div></div></div>",
		kept: ["@scope (.in){span{color:red}}"],
		removed: ["color:blue"]
	},
	// the controls: what the browsers leave unstyled is still removed
	{
		label: "control: a scope start outside the outer rule gives no root",
		css: "span { color: blue } .p { @scope (.s) { span { color: red } } }",
		body: "<div class=\"p\"></div><div class=\"s\"><span>t</span></div>",
		kept: ["span{color:blue}"],
		removed: ["color:red"]
	},
	{
		label: "control: a relative scope start does not reach a grandchild",
		css: "span { color: blue } .p { @scope (> .s) { span { color: red } } }",
		body: "<div class=\"p\"><div><div class=\"s\"><span>t</span></div></div></div>",
		kept: ["span{color:blue}"],
		removed: ["color:red"]
	},
	{
		label: "control: the outer rule is outside the root and matches nothing in the block",
		css: "span { color: blue } .p { @scope (.s) { .p span { color: red } } }",
		body: "<div class=\"p\"><div class=\"s\"><span>t</span></div></div>",
		kept: ["span{color:blue}"],
		removed: ["color:red"]
	},
	{
		label: "control: & in the block is not the outer rule",
		css: ".p { @scope (.s) { & > i { color: red } } }",
		body: "<div class=\"p\"><i>t</i><div class=\"s\"></div></div>",
		kept: [],
		removed: ["color:red"]
	},
	{
		label: "control: a scope at the top level still matches",
		css: "@scope (.s) { & { color: red } > span { color: red } }",
		body: "<div class=\"s\"><span>t</span></div>",
		kept: ["&{color:red}", ">span{color:red}"],
		removed: []
	}
];

let failed = false;

for (const testCase of cases) {
	const page = html(testCase.body, "<style>" + testCase.css + "</style>");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, removeUnusedStyles: true });
	const styleText = content.substring(content.indexOf("<style>"), content.indexOf("</style>"));
	testCase.kept.forEach(fragment => check(testCase.label + ", kept " + fragment, styleText.includes(fragment), true));
	testCase.removed.forEach(fragment => check(testCase.label + ", removed " + fragment, styleText.includes(fragment), false));
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
