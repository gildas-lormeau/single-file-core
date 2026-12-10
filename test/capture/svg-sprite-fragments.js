// A CSS url() can name a fragment of an SVG sprite: url(sprite.svg#bookmark) with a <view> whose
// viewBox crops the sprite to one icon, or a <symbol>, or a nested <svg>. The fragment was dropped
// before the fetch, so every icon of franceinfo.fr (2026-11-05, 235 views in one 220 KB sprite)
// masked with the whole sprite squeezed into 16px, and the 40 icon rules collapsed onto one
// --sf-img variable because the fetched bytes were the same.
//
// The fragment is kept through resolveStylesheetURLs and a <view> is applied when the file is
// saved, as a browser applies it (measured in Chrome 158 and Firefox 161 on 2026-12-10, with an
// <img>, a background and a mask):
// - a <view> whose viewBox is the place of a nested <svg> tile gives the root of the sprite with
//   its own size, the viewBox and preserveAspectRatio of the view, the <style> elements of the
//   file, the definitions the tile references and this tile alone. The tile was saved by itself:
//   24 px where the browser draws 48, black where a class of the file made it red, and without
//   its gradient;
//   The tiles kept are those the view shows: when the proportions of the sprite are not those of
//   the view, a browser also draws the tiles next to it (seen on a 480 by 288 sprite of 24 by 24
//   tiles, 2026-12-10: the tile alone left its neighbours out);
// - a sprite that also draws something else than tiles, or a view over no tile, keeps the whole
//   sprite under the view: nothing says where a loose shape is drawn;
// - any other fragment changes nothing in a browser, which draws the whole file: a <symbol> is
//   not drawn at all in an image. The symbol was cut out and saved as the picture, so an icon
//   appeared where the page showed none. The whole file is now saved without the fragment, and
//   the rules naming it share one variable;
// - unless the file has a :target rule, which does react to the fragment: the hash is then kept,
//   which browsers honour on a data: URL and on a file name alike.
// A sprite is decoded with the encoding its XML declaration names. Firefox does so; Chrome reads
// every SVG image as UTF-8 and shows such a file as a broken image.
// A hash on a non-SVG resource is dropped as before, and url(#id) inside the page is left alone.
/* global atob */
import { capture, captureArchive, html } from "./common.js";

const PAGE_URL = "https://example.com/icons.html";
const SPRITE_URL = "https://example.com/sprite.svg";
const PICTURE_URL = "https://example.com/picture.png";
const TARGET_SPRITE_URL = "https://example.com/stack.svg";
const LATIN_SPRITE_URL = "https://example.com/latin.svg";
const SVG_CONTENT_TYPE = "image/svg+xml";
const SPRITE = "<?xml version=\"1.0\" encoding=\"utf-8\"?>"
	+ "<svg width=\"48\" height=\"48\" viewBox=\"0 0 48 48\" xmlns=\"http://www.w3.org/2000/svg\">"
	+ "<style>.tint{fill:red}</style>"
	+ "<defs><linearGradient id=\"shade\" href=\"#base\"><stop offset=\"0\"/></linearGradient><linearGradient id=\"base\"/><linearGradient id=\"unused\"/></defs>"
	+ "<view id=\"bookmark\" viewBox=\"0 0 24 24\"/>"
	+ "<svg viewBox=\"0 0 24 24\" width=\"24\" height=\"24\" x=\"0\" y=\"0\" xmlns=\"http://www.w3.org/2000/svg\"><path id=\"bookmark-path\" class=\"tint\" stroke=\"url(#shade)\" d=\"M0 0h24v24H0z\"/></svg>"
	+ "<view id=\"share\" viewBox=\"24 0 24 24\"/>"
	+ "<svg viewBox=\"0 0 24 24\" width=\"24\" height=\"24\" x=\"24\" y=\"0\" xmlns=\"http://www.w3.org/2000/svg\"><path id=\"share-path\" d=\"M24 0h24v24H24z\"/></svg>"
	+ "<view id=\"orphan\" viewBox=\"0 24 24 24\" preserveAspectRatio=\"none\"/>"
	+ "<symbol id=\"star\" viewBox=\"0 0 10 10\" preserveAspectRatio=\"none\"><path id=\"star-path\" d=\"M5 0l5 10H0z\" fill=\"url(#shade)\"/></symbol>"
	+ "</svg>";
const WIDE_SPRITE_URL = "https://example.com/wide.svg";
const MIXED_SPRITE_URL = "https://example.com/mixed.svg";
const WIDE_SPRITE = "<svg width=\"96\" height=\"24\" xmlns=\"http://www.w3.org/2000/svg\"><view id=\"first\" viewBox=\"0 0 24 24\"/><view id=\"stretched\" viewBox=\"24 0 24 24\" preserveAspectRatio=\"none\"/>"
	+ [0, 1, 2, 3].map(index => "<svg id=\"tile-" + index + "\" x=\"" + (index * 24) + "\" width=\"24\" height=\"24\"><rect width=\"24\" height=\"24\"/></svg>").join("") + "</svg>";
const MIXED_SPRITE = "<svg width=\"48\" height=\"48\" xmlns=\"http://www.w3.org/2000/svg\"><view id=\"tile\" viewBox=\"0 0 24 24\"/>"
	+ "<svg width=\"24\" height=\"24\"><rect id=\"tile-shape\" width=\"24\" height=\"24\"/></svg><circle id=\"loose-shape\" r=\"30\"/></svg>";
const TARGET_SPRITE = "<svg width=\"40\" height=\"40\" xmlns=\"http://www.w3.org/2000/svg\"><style>g{display:none}g:target{display:inline}</style>"
	+ "<g id=\"first\"><rect id=\"first-shape\" width=\"40\" height=\"40\"/></g><g id=\"second\"><circle id=\"second-shape\" r=\"20\"/></g></svg>";
const LATIN_SPRITE = Uint8Array.from("<?xml version=\"1.0\" encoding=\"ISO-8859-1\"?><svg width=\"80\" height=\"20\" xmlns=\"http://www.w3.org/2000/svg\">"
	+ "<view id=\"word\" viewBox=\"0 0 40 10\"/><text y=\"9\">caf\u00e9</text></svg>", character => character.charCodeAt(0));
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x21, 0x21]);

let failed = false;

// The case this exists for: two icons out of one sprite, each a <view> over its own tile.
{
	const content = await captureInline(".a { mask-image: url(" + SPRITE_URL + "#bookmark) } .b { mask-image: url(" + SPRITE_URL + "#share) }");
	const [bookmark, share] = svgDataURIs(content);
	check("each rule carries its own data URI", svgDataURIs(content).length, 2);
	check("the bookmark rule holds the bookmark tile only", [bookmark.includes("bookmark-path"), bookmark.includes("share-path")], [true, false]);
	check("the share rule holds the share tile only", [share.includes("share-path"), share.includes("bookmark-path")], [true, false]);
	check("the root keeps its size and takes the viewBox of the view", share.startsWith("<svg width=\"48\" height=\"48\" viewBox=\"24 0 24 24\""), true);
	check("the tile keeps its place", share.includes("x=\"24\" y=\"0\""), true);
	check("and declares the SVG namespace", share.includes("xmlns=\"http://www.w3.org/2000/svg\""), true);
	check("the style of the file comes with each tile", [bookmark.includes(".tint{fill:red}"), share.includes(".tint{fill:red}")], [true, true]);
	check("and the definitions the tile references, through a chain too", [bookmark.includes("id=\"shade\""), bookmark.includes("id=\"base\"")], [true, true]);
	check("but no definition it does not reference", [bookmark.includes("id=\"unused\""), share.includes("id=\"shade\"")], [false, false]);
	check("nothing was turned into a shared variable", content.includes("--sf-img-"), false);
	check("the data URI carries no fragment", /svg\+xml[^)]*#/.test(content), false);
}

// The same fragment used twice stays two copies of a small SVG rather than one variable holding
// the whole sprite.
{
	const content = await captureInline(".a { mask-image: url(" + SPRITE_URL + "#bookmark) } .b { background: url(" + SPRITE_URL + "#bookmark) }");
	const dataURIs = svgDataURIs(content);
	check("a fragment used twice is inlined twice", dataURIs.length, 2);
	check("with the same content", dataURIs[0] == dataURIs[1], true);
	check("and no variable", content.includes("--sf-img-"), false);
}

// A <view> with no tile under it keeps the whole sprite, cropped by the view's viewBox.
{
	const content = await captureInline(".a { mask-image: url(" + SPRITE_URL + "#orphan) }");
	const [orphan] = svgDataURIs(content);
	check("a view over no tile keeps the whole sprite", [orphan.includes("share-path"), orphan.includes("bookmark-path")], [true, true]);
	check("under the view's viewBox", orphan.includes("viewBox=\"0 24 24 24\""), true);
	check("with the sprite's viewBox gone", orphan.includes("viewBox=\"0 0 48 48\""), false);
	check("and the preserveAspectRatio of the view on the root", orphan.startsWith("<svg width=\"48\" height=\"48\" viewBox=\"0 24 24 24\" xmlns=\"http://www.w3.org/2000/svg\" preserveAspectRatio=\"none\""), true);
}

// A sprite wider than its views: the view of the first tile also shows the two next ones, half of
// the third included, and not the fourth. With preserveAspectRatio="none" the view is stretched to
// the sprite and shows its tile alone.
{
	const content = await captureInline(".a { mask-image: url(" + WIDE_SPRITE_URL + "#first) } .b { mask-image: url(" + WIDE_SPRITE_URL + "#stretched) }");
	const [first, stretched] = svgDataURIs(content);
	check("a view narrower than the sprite keeps the tiles it shows", [0, 1, 2, 3].map(index => first.includes("id=\"tile-" + index + "\"")), [true, true, true, false]);
	check("under its own viewBox, on the root of the sprite", [first.startsWith("<svg width=\"96\" height=\"24\""), /^<svg[^>]* viewBox="0 0 24 24"/.test(first)], [true, true]);
	check("a stretched view keeps its tile alone", [0, 1, 2, 3].map(index => stretched.includes("id=\"tile-" + index + "\"")), [false, true, false, false]);
}

// A sprite that draws a loose shape next to its tiles is kept whole.
{
	const content = await captureInline(".a { mask-image: url(" + MIXED_SPRITE_URL + "#tile) }");
	const [mixed] = svgDataURIs(content);
	check("a sprite with a loose shape is kept whole under the view", [mixed.includes("id=\"tile-shape\""), mixed.includes("id=\"loose-shape\""), mixed.includes("viewBox=\"0 0 24 24\"")], [true, true, true]);
}

// A fragment that is not a view changes nothing in a browser: the whole file is saved without it,
// and since the bytes are the same the rules share one variable.
{
	const content = await captureInline(".a { mask-image: url(" + SPRITE_URL + "#star) } .b { mask-image: url(" + SPRITE_URL + "#bookmark-path) } .c { mask-image: url(" + SPRITE_URL + "#missing) }", { groupDuplicateImages: true });
	const dataURIs = svgDataURIs(content);
	check("a symbol, a shape and an unknown id are saved as one whole sprite", dataURIs.length, 1);
	check("which is the sprite", [dataURIs[0].includes("bookmark-path"), dataURIs[0].includes("<symbol"), dataURIs[0].includes("share-path")], [true, true, true]);
	check("shared through a variable", countMatches(content, /mask-image:var\(--sf-img-/g), 3);
	check("without any fragment", /svg\+xml[^)]*#/.test(content), false);
}

// A file with a :target rule draws what the fragment names: the hash stays on the whole file.
{
	const content = await captureInline(".a { background: url(" + TARGET_SPRITE_URL + "#first) } .b { background: url(" + TARGET_SPRITE_URL + "#second) }");
	check("the first rule keeps its hash", /url\("?data:image\/svg\+xml;base64,[^"#)]+#first"?\)/.test(content), true);
	check("and so does the second", /url\("?data:image\/svg\+xml;base64,[^"#)]+#second"?\)/.test(content), true);
	check("on the whole file", svgDataURIs(content)[0].includes("second-shape"), true);
	check("with no shared variable", content.includes("--sf-img-"), false);
}

// A sprite written in another encoding is read with it, and the extracted file is UTF-8.
{
	const content = await captureInline(".a { background: url(" + LATIN_SPRITE_URL + "#word) }");
	check("the text of a sprite in ISO-8859-1 is read", svgDataURIs(content)[0].includes("<text y=\"9\">caf\u00e9</text>"), true);
}

// The controls: a hash on a PNG is dropped as before, and a same-document url(#id) is untouched.
{
	const content = await captureInline(".a { background: url(" + PICTURE_URL + "#nothing) } .b { filter: url(#blur) }");
	check("a hash on a PNG is dropped", /url\("?data:image\/png;base64,[^"#)]+"?\)/.test(content), true);
	check("with no hash left on it", content.includes("#nothing"), false);
	check("a same-document url(#id) is left alone", content.includes("url(#blur)"), true);
}

// saveOriginalURLs keeps the original URL with its fragment ahead of the extracted icon.
{
	const content = await captureInline(".a { mask-image: url(" + SPRITE_URL + "#bookmark) }", { saveOriginalURLs: true });
	check("the original URL keeps its fragment", content.includes("/* original URL: " + SPRITE_URL + "#bookmark */url("), true);
	check("ahead of the extracted tile", svgDataURIs(content)[0].includes("bookmark-path"), true);
}

// The archive side: each view is its own file named after the id, another fragment names the
// sprite file, and two rules on one view share one file.
{
	const { resources, content } = await captureArchiveStyles(".a { mask-image: url(" + SPRITE_URL + "#bookmark) } .b { mask-image: url(" + SPRITE_URL + "#share) } .c { mask-image: url(" + SPRITE_URL + "#missing) } .d { background: url(" + SPRITE_URL + "#bookmark) }");
	const names = resources.images.map(resource => resource.name).sort();
	check("the archive holds one file per fragment and the sprite", names, ["images/0-bookmark.svg", "images/0-share.svg", "images/0.svg"]);
	check("the bookmark file holds the bookmark tile only", [text(resources, "images/0-bookmark.svg").includes("bookmark-path"), text(resources, "images/0-bookmark.svg").includes("share-path")], [true, false]);
	check("the sprite file is whole", text(resources, "images/0.svg").includes("share-path"), true);
	check("the url() of an unknown id names the sprite file without the hash", content.includes("url(images/0.svg)"), true);
	check("both bookmark rules name the bookmark file", countMatches(content, /url\(images\/0-bookmark\.svg\)/g), 2);
	check("the share rule names the share file", content.includes("url(images/0-share.svg)"), true);
}

// The archive with saveOriginalURLs: the comment carries the fragment, the name does not.
{
	const { content } = await captureArchiveStyles(".a { mask-image: url(" + SPRITE_URL + "#bookmark) } .b { mask-image: url(" + SPRITE_URL + "#missing) }", { saveOriginalURLs: true });
	check("the archive keeps the original URL with its fragment", content.includes("/* original URL: " + SPRITE_URL + "#bookmark */url(images/0-bookmark.svg)"), true);
	check("and the sprite file follows the comment of another fragment", content.includes("/* original URL: " + SPRITE_URL + "#missing */url(images/0.svg)"), true);
}

// The attribute side: <img src="sprite.svg#id">, the candidates of a srcset and the other
// attributes processPageResources fills go through the same code, in both modes. The candidate of
// a srcset lost its fragment, so the whole sprite was shown where the page showed one tile.
{
	const body = "<img id=\"img-bookmark\" src=\"" + SPRITE_URL + "#bookmark\"><img id=\"img-missing\" src=\"" + SPRITE_URL + "#missing\">" +
		"<img id=\"img-target\" src=\"" + TARGET_SPRITE_URL + "#second\"><img id=\"img-srcset\" srcset=\"" + SPRITE_URL + "#share 1x\">";
	const head = "<link rel=\"icon\" href=\"" + SPRITE_URL + "#star\"><style>#img-target { background: url(" + TARGET_SPRITE_URL + "#first) }</style>";
	const page = html(body, head);
	const content = await capture(pageResources(page), { url: PAGE_URL, content: page, saveFavicon: true, removeAlternativeImages: false });
	const bookmarkSrc = attribute(content, "img-bookmark", "src");
	check("an img naming a view gets the tile", [decode(bookmarkSrc).includes("bookmark-path"), decode(bookmarkSrc).includes("share-path")], [true, false]);
	check("an img naming an unknown id gets the sprite without the hash", /^data:image\/svg\+xml;base64,[^#]+$/.test(attribute(content, "img-missing", "src")), true);
	check("an img naming a :target fragment keeps its hash", /^data:image\/svg\+xml;base64,[^#]+#second$/.test(attribute(content, "img-target", "src")), true);
	check("a link icon naming a symbol gets the whole sprite", decode(content.match(/<link rel="?icon"? href="?([^" >]+)/)[1]).includes("bookmark-path"), true);
	const srcset = attribute(content, "img-srcset", "srcset");
	check("a srcset candidate naming a view gets the tile", [decode(srcset).includes("share-path"), decode(srcset).includes("bookmark-path")], [true, false]);
	const pageData = await captureArchive(pageResources(page), { url: PAGE_URL, content: page, saveFavicon: true, removeAlternativeImages: false });
	check("the archive img names the tile file", /^images\/\d+-bookmark\.svg$/.test(attribute(pageData.content, "img-bookmark", "src")), true);
	check("and the unknown id names the sprite file", /^images\/\d+\.svg$/.test(attribute(pageData.content, "img-missing", "src")), true);
	const targetSrc = attribute(pageData.content, "img-target", "src") || "";
	check("the :target fragment stays on its file", /^images\/\d+\.svg#second$/.test(targetSrc), true);
	// The same file is also named by a rule: the two copies are grouped, and the name of the one
	// that is removed was looked up with its hash, so the img kept the name of a file that was gone.
	check("which is in the archive after the duplicates are grouped", pageData.resources.images.some(resource => resource.name == targetSrc.split("#")[0]), true);
	check("the srcset candidate names its tile file", /^images\/\d+-share\.svg/.test(attribute(pageData.content, "img-srcset", "srcset")), true);
	check("the archive holds the tiles and the two sprites", pageData.resources.images.map(resource => resource.name.replace(/\d+/, "N")).sort(), ["images/N-bookmark.svg", "images/N-share.svg", "images/N.svg", "images/N.svg"]);
}

// The sprite is parsed once for a capture, whatever the number of references: each reference
// parsed the whole file again, 235 times for the icons of the page this was written for.
{
	const parseFromString = globalThis.DOMParser.prototype.parseFromString;
	let parsedSprites = 0;
	globalThis.DOMParser.prototype.parseFromString = function (content, contentType) {
		if (contentType == SVG_CONTENT_TYPE) {
			parsedSprites++;
		}
		return parseFromString.call(this, content, contentType);
	};
	try {
		const css = ".a { mask-image: url(" + SPRITE_URL + "#bookmark) } .b { mask-image: url(" + SPRITE_URL + "#share) } .c { mask-image: url(" + SPRITE_URL + "#orphan) }";
		const content = await captureInline(css + " .a::before { background: url(" + SPRITE_URL + "#star) }");
		check("four references to one sprite parse it once", [parsedSprites, svgDataURIs(content).length], [1, 4]);
		parsedSprites = 0;
		await captureArchiveStyles(css);
		check("in an archive too", parsedSprites, 1);
	} finally {
		globalThis.DOMParser.prototype.parseFromString = parseFromString;
	}
}

if (failed) {
	Deno.exit(1);
}

function attribute(content, id, name) {
	const match = content.match(new RegExp("<[a-z]+ id=\"?" + id + "\"? " + name + "=\"?([^\" >]+)"));
	return match && match[1];
}

function decode(dataURI) {
	return svgDataURIs(dataURI)[0] || "";
}

async function captureInline(css, options = {}) {
	const page = html("<p class=\"a\">a</p><p class=\"b\">b</p><p class=\"c\">c</p>", "<style>" + css + "</style>");
	return capture(pageResources(page), { url: PAGE_URL, content: page, ...options });
}

async function captureArchiveStyles(css, options = {}) {
	const page = html("<p class=\"a\">a</p><p class=\"b\">b</p><p class=\"c\">c</p><p class=\"d\">d</p>", "<style>" + css + "</style>");
	const pageData = await captureArchive(pageResources(page), { url: PAGE_URL, content: page, ...options });
	const stylesheet = pageData.resources.stylesheets.map(resource => resource.content).join("\n");
	return { resources: pageData.resources, content: pageData.content + stylesheet };
}

// The entries of an archive are written in the order of the resource keys, and the tile of a sprite
// has a key that is not a number (`1#bookmark`): with one in the page nothing was sorted, and the
// entries came out in the order the fetches ended, which changes from one save to the next (seen
// in Chromium: 2, 3, 1, 4...).
{
	const firstURL = "https://example.com/first.png";
	const lastURL = "https://example.com/last.png";
	const body = "<img src=\"" + firstURL + "\"><img src=\"" + SPRITE_URL + "#bookmark\"><img src=\"" + SPRITE_URL + "#share\"><img src=\"" + lastURL + "\">";
	const page = html(body, "");
	const resources = Object.assign(pageResources(page), {
		[firstURL]: { body: new Uint8Array([...PNG_BYTES, 1]), contentType: "image/png", delay: 30 },
		[lastURL]: { body: new Uint8Array([...PNG_BYTES, 2]), contentType: "image/png" }
	});
	const pageData = await captureArchive(resources, { url: PAGE_URL, content: page, removeAlternativeImages: false });
	const names = pageData.resources.images.map(resource => resource.name);
	const indexes = names.map(name => parseInt(name.split("/")[1], 10));
	check("the archive holds the four images", names.length, 4);
	check("and lists them in the order of the page, tiles included", indexes, [...indexes].sort((index, otherIndex) => index - otherIndex));
	check("the tiles of one sprite are in the order of their names", names.filter(name => name.includes("-")).map(name => name.replace(/\d+/, "N")), ["images/N-bookmark.svg", "images/N-share.svg"]);
}

function pageResources(page) {
	return {
		[PAGE_URL]: { body: page },
		[SPRITE_URL]: { body: SPRITE, contentType: SVG_CONTENT_TYPE },
		[TARGET_SPRITE_URL]: { body: TARGET_SPRITE, contentType: SVG_CONTENT_TYPE },
		[WIDE_SPRITE_URL]: { body: WIDE_SPRITE, contentType: SVG_CONTENT_TYPE },
		[MIXED_SPRITE_URL]: { body: MIXED_SPRITE, contentType: SVG_CONTENT_TYPE },
		[LATIN_SPRITE_URL]: { body: LATIN_SPRITE, contentType: SVG_CONTENT_TYPE },
		[PICTURE_URL]: { body: PNG_BYTES, contentType: "image/png" }
	};
}

function svgDataURIs(content) {
	return Array.from(content.matchAll(/data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)/g)).map(match => new TextDecoder().decode(Uint8Array.from(atob(match[1]), character => character.charCodeAt(0))));
}

function text(resources, name) {
	const resource = resources.images.find(resource => resource.name == name);
	return resource ? new TextDecoder().decode(resource.content) : "";
}

function countMatches(content, pattern) {
	return (content.match(pattern) || []).length;
}

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
