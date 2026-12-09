import "./dom.js";

// The removal of unused styles keeps, for each property of an element, the declaration that wins
// the cascade. Two kinds of declaration were ranked wrongly (measured in Chrome 158 with default
// options, 2026-12-09):
// - `color: red !ie`, an old hack: anything but `important` after the "!" makes the declaration
//   invalid in every current browser, but it was ranked as an important one and the valid
//   declaration before it was removed;
// - `color: bl\ue`: an escaped letter is the letter, so this is `blue`, but a backslash before a
//   letter other than a hexadecimal digit was read as an error, and the fallback before it won.
//   Without `CSS.supports`, as here, the value is now checked with its identifier decoded; a value
//   that decodes to a control character, `red\9`, is still invalid.
// Without `CSS.supports` an invalid declaration is removed and an escaped keyword keeps the
// declaration before it as a fallback; in a browser the first is kept as unknown and the second
// wins alone.
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";

let failed = false;

check("a declaration with another word than important after the ! does not win", await save("p{color:green}p{color:red !ie}"), "p{color:green}");
check("control: !important wins", await save("p{color:green !important}p{color:red}"), "p{color:green!important}");
check("control: an escape in important still counts", await save("p{color:green !imp\\ortant}p{color:red}"), "p{color:green!imp\\ortant}");
check("a keyword written with an escaped letter is kept", await save("p{color:red;color:bl\\ue}"), "p{color:red;color:bl\\ue}");
check("and wins over a rule before it", await save("p{color:red}p{color:bl\\ue}"), "p{color:red}p{color:bl\\ue}");
check("control: a value ending with the \\9 hack is invalid", await save("p{color:blue;color:red\\9}"), "p{color:blue}");
check("control: an unknown keyword does not win", await save("p{color:blue;color:notacolor}"), "p{color:blue}");

async function save(styles, body = "<p>text</p>", options = {}) {
	const page = html(body, "<style>" + styles + "</style>");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, removeUnusedStyles: true, compressCSS: true, ...options });
	return (content.match(/<style>(.*?)<\/style>/s) || [])[1];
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
