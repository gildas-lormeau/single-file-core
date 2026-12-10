// The variables about the host name: {url-host}, {url-hostname} and those splitting it
// ({url-hostname-suffix}, {url-hostname-domain}, {url-hostname-root}, {url-hostname-subdomains}).
// On a host without a public suffix the root used to end with the text "undefined"
// ("localhost.undefined"), and an IP address used to be split as a name: "10" as the domain of
// 192.168.1.10 and "192.168.1" as its sub-domains. The wildcard rules ("*.ck") and the exceptions
// ("!www.ck") of the public suffix list never matched. An international host name was given in
// its Punycode form ("xn--mller-kva.de"), which also kept the suffixes the list writes in Unicode
// ("公司.cn") from matching.
// A host name written with the trailing dot of the DNS root ("www.example.com.", a valid address
// browsers open) used to give an empty suffix and domain, "example.com" as the sub-domains, and a
// name ending with two dots once the extension was added ("www.example.com..html").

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
// a suffix the list does not know is one label, the rule the list gives for them: the last label
// was read as the domain and the name of the site as a sub-domain
check("a host without a known suffix", await format("http://nas.home.arpa.invalid-suffix/"), "suffix=invalid-suffix domain=arpa root=arpa.invalid-suffix subdomains=nas.home");
check("a host of a private network", await format("https://wiki.corp.internal/"), "suffix=internal domain=corp root=corp.internal subdomains=wiki");
check("two labels without a known suffix", await format("http://nas.lan/"), "suffix=lan domain=nas root=nas.lan subdomains=");
check("an IPv4 address", await format("http://192.168.1.10/admin/"), "suffix= domain=192.168.1.10 root=192.168.1.10 subdomains=");
check("an IPv6 address", await format("http://[::1]:8080/"), "suffix= domain=[::1] root=[::1] subdomains=");
check("a page without a host", await format("file:///tmp/page.html"), "suffix= domain= root= subdomains=");

check("a wildcard rule", await format("https://www.shop.co.ck/"), "suffix=co.ck domain=shop root=shop.co.ck subdomains=");
check("an exception to a wildcard rule", await format("https://www.ck/"), "suffix=ck domain=www root=www.ck subdomains=");
check("an exception to a wildcard rule, with sub-domains", await format("https://a.b.city.kawasaki.jp/"), "suffix=kawasaki.jp domain=city root=city.kawasaki.jp subdomains=a.b");
// a rule of the ICANN section: the rules of the private section come and go (blogspot.co.uk was removed)
check("the longest rule wins", await format("https://foo.pvt.k12.ma.us/"), "suffix=pvt.k12.ma.us domain=foo root=foo.pvt.k12.ma.us subdomains=");
check("an international host name", await format("https://www.xn--bcher-kva.xn--mller-kva.de/"), "suffix=de domain=müller root=müller.de subdomains=bücher");
check("an international suffix", await format("https://xn--e1afmkfd.xn--p1ai/"), "suffix=рф domain=пример root=пример.рф subdomains=");
check("a suffix written in Unicode in the list", await format("https://shop.xn--55qx5d.cn/"), "suffix=公司.cn domain=shop root=shop.公司.cn subdomains=");
// the trailing dot names the DNS root, not an empty label: the host is split as without it
check("a host with a trailing dot", await format("https://www.news.bbc.co.uk./"), "suffix=co.uk domain=bbc root=bbc.co.uk subdomains=news");
check("a host without a dot, with a trailing dot", await format("http://localhost.:3000/"), "suffix= domain=localhost root=localhost subdomains=");

const HOST_TEMPLATE = "{url-hostname} {url-host}";
check("the host name and the host", await evalTemplate(HOST_TEMPLATE, { url: "https://xn--mller-kva.de:8443/", title: "Title", info: {}, filenameReplacementCharacter: "_" }), "müller.de müller.de:8443");
check("the host without a port", await evalTemplate(HOST_TEMPLATE, { url: "https://example.com/", title: "Title", info: {}, filenameReplacementCharacter: "_" }), "example.com example.com");
check("the host as the last segment", await evalTemplate("{url-last-segment}", { url: "https://xn--mller-kva.de/", title: "Title", info: {}, filenameReplacementCharacter: "_" }), "müller.de");
check("the host and the last segment without the trailing dot", await evalTemplate("{url-hostname} {url-host} {url-last-segment}", { url: "https://example.com.:8443/", title: "Title", info: {}, filenameReplacementCharacter: "_" }), "example.com example.com:8443 example.com");
// every decoded name must be the one the browser encodes back to the same host
for (const hostname of ["xn--mller-kva.de", "xn--r8jz45g.jp", "xn--ncd-with-ascii-dkb7gufqe.com", "xn--wgv71a119e.xn--zckzah.jp", "xn--e28h.ws", "xn--3e0b707e.kr", "xn--mgbcmm.com"]) {
	const decodedHostname = await evalTemplate("{url-hostname}", { url: "https://" + hostname + "/", title: "Title", info: {}, filenameReplacementCharacter: "_" });
	check("round trip of " + decodedHostname, decodedHostname != hostname && new URL("https://" + decodedHostname).hostname, hostname);
}

if (failed) {
	Deno.exit(1);
}
