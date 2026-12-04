/* global URL */

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const peg = require("pegjs");

const ROOT_PATH = fileURLToPath(new URL("..", import.meta.url));
const GRAMMAR_PATH = fileURLToPath(new URL("../modules/template-grammar.txt", import.meta.url));
const PARSER_PATH = fileURLToPath(new URL("../modules/template-parser.js", import.meta.url));
const HEADER_PATH = fileURLToPath(new URL("header.txt", import.meta.url));
const FIRST_FUNCTION = "function peg$subclass";
const EXPORTS = "module.exports = {";
const UNUSED_FUNCTIONS = ["location", "expected", "error", "peg$otherExpectation", "peg$buildSimpleError"];
const REPLACEMENTS = [
	["function peg$parse(input, options) {", "async function peg$parse(input, options) {"],
	["peg$result = peg$startRuleFunction();", "peg$result = await peg$startRuleFunction();"],
	["any: function(expectation) {", "any: function() {"],
	["end: function(expectation) {", "end: function() {"],
	["/^[a-z0-9\\-]/", "/^[a-z0-9-]/"]
];

let source = peg.generate(readFileSync(GRAMMAR_PATH, "utf8"), { output: "source", format: "commonjs", cache: true });
source = source.substring(getIndex(source, FIRST_FUNCTION), getIndex(source, EXPORTS));

const asyncActions = new Set(Array.from(source.matchAll(/^\s*peg\$c(\d+) = function\(.*\{ return options\./gm), match => match[1]));
const ruleBodies = new Map(Array.from(source.matchAll(/^ {2}function (peg\$parse\w+)\(\) \{\n([\s\S]*?)\n {2}\}\n/gm), match => [match[1], match[2]]));
const asyncRules = new Set();
let ruleAdded;
do {
	ruleAdded = false;
	for (const [ruleName, ruleBody] of ruleBodies) {
		if (!asyncRules.has(ruleName)) {
			const callsAsyncAction = Array.from(ruleBody.matchAll(/= peg\$c(\d+)\(/g)).some(match => asyncActions.has(match[1]));
			const callsAsyncRule = Array.from(ruleBody.matchAll(/= (peg\$parse\w+)\(\)/g)).some(match => asyncRules.has(match[1]));
			if (callsAsyncAction || callsAsyncRule) {
				asyncRules.add(ruleName);
				ruleAdded = true;
			}
		}
	}
} while (ruleAdded);
if (!asyncActions.size || !asyncRules.size) {
	throw new Error("no rule calls options.callFunction or options.getVariableValue");
}
source = source.replace(/function (peg\$parse\w+)\(\) \{/g, (match, ruleName) => asyncRules.has(ruleName) ? "async " + match : match);
source = source.replace(/= (peg\$parse\w+)\(\)/g, (match, ruleName) => asyncRules.has(ruleName) ? "= await " + ruleName + "()" : match);
source = source.replace(/= peg\$c(\d+)\(/g, (match, actionId) => asyncActions.has(actionId) ? "= await peg$c" + actionId + "(" : match);
for (const [search, replacement] of REPLACEMENTS) {
	getIndex(source, search);
	source = source.replace(search, replacement);
}
for (const functionName of UNUSED_FUNCTIONS) {
	const start = getIndex(source, "  function " + functionName + "(");
	source = source.substring(0, start) + source.substring(getIndex(source, "\n  }\n", start) + 6);
}

writeFileSync(PARSER_PATH, readFileSync(HEADER_PATH, "utf8") + source);
execFileSync("npx", ["eslint", "--fix", PARSER_PATH], { cwd: ROOT_PATH, stdio: "inherit" });

function getIndex(text, search, fromIndex) {
	const index = text.indexOf(search, fromIndex);
	if (index == -1) {
		throw new Error("PEG.js output changed: " + JSON.stringify(search) + " not found");
	}
	return index;
}
