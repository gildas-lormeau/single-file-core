import { capture } from "./common.js";

const PAGE_URL = "https://example.com/page.html";

let failed = false;

// With "keep the zoom level" or "keep the emulated screen size", the page is read while its root
// element still carries the zoom-out styles of the deferred content pass, and the values the page
// had before are kept next to them to be put back in the saved copy. They used to be kept in
// "-sf-transform", "-sf-transform-origin" and "-sf-min-height", which are not CSS properties:
// Chrome and Firefox drop them, so the reset found nothing and removed the page's own inline
// "transform" and "min-height" (measured in both: `transform:rotate(2deg);min-height:5px;color:red`
// saved as `color:red`). The backups are now custom properties, with a marker saying they exist.
const ZOOMED = "transform: translate(0px, 0px) scale3d(0.3, 0.3, 1) !important; transform-origin: 50% 0 0 !important; min-height: 333vh !important";

{
	const content = await save("color: red; " + ZOOMED + "; --sf-transform: rotate(2deg); --sf-min-height: 5px; --sf-zoom: 1", { loadDeferredContentKeepZoomLevel: true });
	const style = rootStyle(content);
	check("the page's own transform is put back", /transform:\s*rotate\(2deg\)/.test(style), true);
	check("the page's own min-height is put back", /min-height:\s*5px/.test(style), true);
	check("the zoom-out transform is gone", style.includes("scale3d"), false);
	check("the transform origin of the zoom-out is gone", style.includes("transform-origin"), false);
	check("the backups and the marker are removed", style.includes("--sf-"), false);
	check("the other declarations stay", /color:\s*red/.test(style), true);
}

// The priority of a backup comes back with it.
{
	const content = await save(ZOOMED + "; --sf-min-height: 5px !important; --sf-zoom: 1", { loadDeferredContentKeepEmulatedScreenSize: true });
	const style = rootStyle(content);
	check("an important min-height comes back important", /min-height:\s*5px\s*!important/.test(style), true);
	check("a property without a backup is removed", style.includes("transform"), false);
}

// Without the marker the pass did not zoom the page out (a short page, or a zoom factor of 1): the
// inline styles are the page's own and the reset used to remove them on the option alone.
for (const option of ["loadDeferredContentKeepZoomLevel", "loadDeferredContentKeepEmulatedScreenSize"]) {
	const content = await save("transform: rotate(2deg); min-height: 5px; color: red", { [option]: true });
	const style = rootStyle(content);
	check("without a marker the transform is left alone with " + option, /transform:\s*rotate\(2deg\)/.test(style), true);
	check("without a marker the min-height is left alone with " + option, /min-height:\s*5px/.test(style), true);
}

// Both options together run the reset twice: the second run finds no marker and changes nothing.
{
	const content = await save(ZOOMED + "; --sf-transform: rotate(2deg); --sf-zoom: 1", { loadDeferredContentKeepZoomLevel: true, loadDeferredContentKeepEmulatedScreenSize: true });
	const style = rootStyle(content);
	check("with both options the transform is put back once and kept", /transform:\s*rotate\(2deg\)/.test(style), true);
	check("with both options the zoom-out min-height is gone", style.includes("min-height"), false);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function save(style, options) {
	const page = "<!DOCTYPE html><html style=\"" + style + "\"><head><title>t</title></head><body><p>text</p></body></html>";
	return capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, ...options });
}

function rootStyle(content) {
	const match = content.match(/<html[^>]*?style="?([^">]*)/);
	return match ? match[1] : "";
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
