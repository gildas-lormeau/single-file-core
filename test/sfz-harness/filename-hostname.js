// The variables splitting the host name ({url-hostname-suffix}, {url-hostname-domain},
// {url-hostname-root}, {url-hostname-subdomains}) on hosts without a public suffix. The root used to
// end with the text "undefined" ("localhost.undefined"), and an IP address used to be split as a
// name: "10" as the domain of 192.168.1.10 and "192.168.1" as its sub-domains.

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

const TEMPLATE = "suffix={url-hostname-suffix} domain={url-hostname-domain} root={url-hostname-root} subdomains={url-hostname-subdomains}";

function format(url) {
	return evalTemplate(TEMPLATE, { url, title: "Title", info: {}, filenameReplacementCharacter: "_" });
}

check("a host with a suffix", await format("https://www.news.bbc.co.uk/"), "suffix=co.uk domain=bbc root=bbc.co.uk subdomains=news");
check("a host without a dot", await format("http://localhost:3000/"), "suffix= domain=localhost root=localhost subdomains=");
check("a host without a known suffix", await format("http://nas.home.arpa.invalid-suffix/"), "suffix= domain=invalid-suffix root=nas.home.arpa.invalid-suffix subdomains=nas.home.arpa");
check("an IPv4 address", await format("http://192.168.1.10/admin/"), "suffix= domain=192.168.1.10 root=192.168.1.10 subdomains=");
check("an IPv6 address", await format("http://[::1]:8080/"), "suffix= domain=[::1] root=[::1] subdomains=");
check("a page without a host", await format("file:///tmp/page.html"), "suffix= domain= root= subdomains=");

if (failed) {
	Deno.exit(1);
}
