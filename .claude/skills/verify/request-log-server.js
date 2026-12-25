/* global Deno, URL, Response */
/* eslint no-console: "off" */

// Shows what a browser requests for a piece of HTML or CSS, when a change in core rests on a claim
// such as "browsers do not load this". Each case is a small page served in a frame of the index, in
// a directory of its own, and EVERY request is logged with its case, its path and its destination
// (the Sec-Fetch-Dest header). Logging only the paths one expects hides the request that matters:
// a first version of this server did, and could not say whether a URL made of a space was requested.
//
//   deno run --allow-net --allow-read .claude/skills/verify/request-log-server.js <cases.js> [port]
//
// The cases file is a module whose default export maps a name to the body of a page, or to
// { head, body, files }, where files maps a relative path to { body, contentType }:
//
//   export default {
//     "img-space": "<img src=\" \">",
//     "control": "<img src=\"control.png\">",
//     "css-empty-url": { head: "<link rel=stylesheet href=style.css>", body: "<p>text</p>",
//       files: { "style.css": { body: "p { background: url() }", contentType: "text/css" } } }
//   };
//
// Then open http://127.0.0.1:<port>/ in each browser, with a fresh profile so that nothing comes
// from a cache, and read the log. How to read it:
//
//   img-space      (page)       dest=iframe    the frame of the case, always there
//   img-space      (page)       dest=image     the browser fetched the PAGE again for the element
//   control        control.png  dest=image     an ordinary request (404 when not in files)
//   -              /favicon.ico dest=image     a request outside the cases
//
// Always put a control in the cases: an element that must produce a request. A log without the line
// of the control proves nothing about the lines that are missing.

const DEFAULT_PORT = 8917;
const CASE_PREFIX = "/case/";
const NO_STORE = "no-store";

const casesPath = Deno.args[0];
if (!casesPath) {
	console.error("usage: request-log-server.js <cases.js> [port]");
	Deno.exit(1);
}
const cases = (await import(new URL(casesPath, "file://" + Deno.cwd() + "/").href)).default;
const names = Object.keys(cases);
const width = Math.max(...names.map(name => name.length));
const index = "<!DOCTYPE html><html><head><link rel=icon href=data:,></head><body>" +
	names.map(name => "<iframe src=\"" + CASE_PREFIX + name + "/\"></iframe>").join("") + "</body></html>";

Deno.serve({ port: Number(Deno.args[1]) || DEFAULT_PORT, hostname: "127.0.0.1" }, request => {
	const url = new URL(request.url);
	const destination = request.headers.get("sec-fetch-dest");
	if (url.pathname == "/") {
		return respond(index, "text/html");
	}
	const [name, ...rest] = url.pathname.startsWith(CASE_PREFIX) ? url.pathname.slice(CASE_PREFIX.length).split("/") : [];
	const testCase = name !== undefined && Object.hasOwn(cases, name) ? cases[name] : undefined;
	if (!testCase) {
		log("-", url.pathname + url.search, destination, 404);
		return new Response("", { status: 404 });
	}
	const path = rest.join("/");
	if (!path) {
		log(name, "(page)" + url.search, destination, 200);
		const head = "<link rel=icon href=data:,>" + (testCase.head || "");
		const body = typeof testCase == "string" ? testCase : testCase.body || "";
		return respond("<!DOCTYPE html><html><head>" + head + "</head><body>" + body + "</body></html>", "text/html");
	}
	const file = testCase.files && Object.hasOwn(testCase.files, path) ? testCase.files[path] : undefined;
	log(name, path + url.search, destination, file ? 200 : 404);
	return file ? respond(file.body, file.contentType) : new Response("", { status: 404 });
});

function log(name, path, destination, status) {
	console.log(name.padEnd(width) + "  " + path + "  dest=" + destination + "  " + status);
}

function respond(body, contentType) {
	return new Response(body, { headers: { "content-type": contentType, "cache-control": NO_STORE } });
}
