// The option replacing emojis with their name in file names (replaceEmojisInFilename).
//
// The emojis were tried one after the other, in the order of the table, so a sequence was never
// read whole when one of its parts came earlier in the table: "man factory worker" (man, zero
// width joiner, factory) gave "_man_ <ZWJ> _factory_", with the invisible joiner left in the name.
// A skin tone stayed behind as an emoji, a variation selector (U+FE0F) as an invisible character,
// and the flags of England, Scotland and Wales gave "_black-flag_" followed by their tag
// characters. The emojis are now matched in one pass, the longest sequence first, and the skin
// tones and the variation selectors inside a sequence are part of the match.
//
// The table itself (modules/emoji-names.js) is built from the emoji list of Unicode by
// emoji-names-build. The copy made by hand in 2023 had 19 names starting with the marker of the
// Unicode chart ("⊛-shaking-face"), and names with commas, parentheses and exclamation marks.
//
// The code points are written with escapes: several of these sequences cannot be told apart, or
// even seen, in an editor.

globalThis.window = globalThis;
globalThis.document = {};
globalThis.Document = class Document { };
globalThis.MutationObserver = class MutationObserver { observe() { } };
const { formatFilename } = await import("../../modules/template-formatter.js");
const { EMOJI_NAMES } = await import("../../modules/emoji-names.js");

const ZWJ = "‍";
const VARIATION_SELECTOR = "️";
const MEDIUM_SKIN_TONE = "\u{1f3fd}";
const LIGHT_SKIN_TONE = "\u{1f3fb}";
const MAN = "\u{1f468}";
const WOMAN = "\u{1f469}";
const GIRL = "\u{1f467}";
const FACTORY = "\u{1f3ed}";
const THUMBS_UP = "\u{1f44d}";
const RED_HEART = "❤";
const FIRE = "\u{1f525}";
const BIRD = "\u{1f426}";
const BLACK_FLAG = "\u{1f3f4}";
const SKULL_AND_CROSSBONES = "☠";
const FLAG_WALES = BLACK_FLAG + "\u{e0067}\u{e0062}\u{e0077}\u{e006c}\u{e0073}\u{e007f}";
const FLAG_FRANCE = "\u{1f1eb}\u{1f1f7}";
const RIGHTWARDS_HAND = "\u{1faf1}";
const LEFTWARDS_HAND = "\u{1faf2}";
const HANDSHAKE = "\u{1f91d}";
const PERSON_BEARD = "\u{1f9d4}";
const MALE_SIGN = "♂";
const SHAKING_FACE = "\u{1fae8}";
const KEYCAP = "⃣";

let failed = false;

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${JSON.stringify(actual)}${ok ? "" : " (expected " + JSON.stringify(expected) + ")"}`);
	failed ||= !ok;
}

async function format(title, options = {}) {
	return formatFilename("", null, Object.assign({
		url: "https://example.com/page",
		title,
		info: {},
		filenameTemplate: "{page-title}",
		filenameReplacementCharacter: "_",
		filenameReplacedCharacters: [],
		filenameReplacementCharacters: [],
		replaceEmojisInFilename: true,
		backgroundSave: true,
		filenameMaxLengthUnit: "chars",
		filenameMaxLength: 1024
	}, options));
}

check("a single emoji", await format("a " + FIRE + " b"), "a _fire_ b");
check("the option is off: the emoji is kept", await format("a " + FIRE + " b", { replaceEmojisInFilename: false }), "a " + FIRE + " b");
check("a flag, two regional indicators", await format("a " + FLAG_FRANCE + " b"), "a _flag-france_ b");

// sequences joined by a zero width joiner: the whole sequence has a name of its own
check("a joined sequence", await format("a " + MAN + ZWJ + FACTORY + " b"), "a _man-factory-worker_ b");
check("a family", await format("a " + MAN + ZWJ + WOMAN + ZWJ + GIRL + " b"), "a _family-man-woman-girl_ b");
check("a sequence whose parts have other names", await format("a " + BIRD + ZWJ + FIRE + " b"), "a _phoenix_ b");
check("a sequence ending with a variation selector", await format("a " + BLACK_FLAG + ZWJ + SKULL_AND_CROSSBONES + VARIATION_SELECTOR + " b"), "a _pirate-flag_ b");
check("a flag made of tag characters", await format("a " + FLAG_WALES + " b"), "a _flag-wales_ b");
// the parts are still named when they are not joined
check("the parts of a sequence, not joined", await format(MAN + " " + FACTORY), "_man_ _factory_");

// a skin tone or a variation selector does not change the name, and leaves nothing behind
check("a skin tone", await format("a " + THUMBS_UP + MEDIUM_SKIN_TONE + " b"), "a _thumbs-up_ b");
check("a variation selector", await format("a " + RED_HEART + VARIATION_SELECTOR + " b"), "a _red-heart_ b");
check("no variation selector", await format("a " + RED_HEART + " b"), "a _red-heart_ b");
check("a skin tone inside a joined sequence", await format("a " + PERSON_BEARD + MEDIUM_SKIN_TONE + ZWJ + MALE_SIGN + VARIATION_SELECTOR + " b"), "a _man-beard_ b");
// this sequence only exists with skin tones: the list of Unicode has no entry without them
check("a sequence that only exists with skin tones", await format("a " + RIGHTWARDS_HAND + LIGHT_SKIN_TONE + ZWJ + LEFTWARDS_HAND + MEDIUM_SKIN_TONE + " b"), "a _handshake_ b");
check("the handshake emoji itself", await format("a " + HANDSHAKE + " b"), "a _handshake_ b");
check("a skin tone alone is an emoji", await format("x " + MEDIUM_SKIN_TONE + " y"), "x _medium-skin-tone_ y");

// keycaps: a digit, "#" or "*" is only replaced when the keycap character follows
check("a keycap", await format("a 1" + VARIATION_SELECTOR + KEYCAP + " b"), "a _keycap-1_ b");
check("the number sign keycap", await format("a #" + VARIATION_SELECTOR + KEYCAP + " b"), "a _keycap-number-sign_ b");
check("digits and signs alone are kept", await format("room 101 #1"), "room 101 #1");

// spacing (see filename-whitespace.js for the rest): two names side by side had two spaces between them
check("two emojis side by side", await format(FIRE + FIRE), "_fire_ _fire_");
check("two emojis side by side inside a word", await format("a" + FIRE + FIRE + "b"), "a _fire_ _fire_ b");
check("three emojis side by side", await format(FIRE + FIRE + FIRE), "_fire_ _fire_ _fire_");
check("two emojis with a space between them", await format(FIRE + " " + FIRE), "_fire_ _fire_");
check("two emojis with a word between them", await format(FIRE + "a" + FIRE), "_fire_ a _fire_");
check("an emoji inside a word", await format("a" + FIRE + "b"), "a _fire_ b");

// the table
const names = Object.values(EMOJI_NAMES);
const keys = Object.keys(EMOJI_NAMES);
check("the name that had the marker of the Unicode chart", EMOJI_NAMES[SHAKING_FACE], "shaking-face");
check("every name is made of letters, digits and hyphens", names.filter(name => !/^[\p{L}\p{N}]+(-[\p{L}\p{N}]+)*$/u.test(name)).join(" "), "");
check("no key holds a variation selector", keys.filter(key => key.includes(VARIATION_SELECTOR)).length, 0);
check("only the five skin tones are keys with a skin tone", keys.filter(key => /[\u{1f3fb}-\u{1f3ff}]/u.test(key)).length, 5);
let unnamed = 0;
for (const [emoji, name] of Object.entries(EMOJI_NAMES)) {
	if (await format("a " + emoji + " b") != "a _" + name + "_ b") {
		unnamed++;
	}
}
check("every entry of the table gives its own name", unnamed, 0);

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
} else {
	console.log("PASSED");
}
