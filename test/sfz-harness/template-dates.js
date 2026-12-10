// The date functions of the templates (%date-locale, %time-locale, %datetime-locale,
// %datetime-custom) and the slashes of dates and titles.
// The functions format the save date, as the date variables do. They used to format the moment the
// template was evaluated: a few seconds later in a normal save, and today for a page saved again
// from the annotation editor, which restores the original save date.
// In a file name the slashes of a formatted date are replaced, as those of {date-locale} are:
// "%date-locale<en-US>" used to give three nested folders. In an infobar no value has its slashes
// replaced any more: {page-title} and {date-locale} used to be shown as "My_Title" and "3_1_2020".
// The variables named "-flat" stay flat everywhere.
// %datetime-custom uses the 24-hour clock unless hour12 says otherwise or a day period is asked
// for. It used to force the 24-hour clock in every case, which disabled day-period; then it left
// the choice to the locale, and the en-US file names went from "15:30:05" to "03:30:05 PM" and no
// longer sorted with the older ones.
// A slash in the value of a date function is replaced when the value reaches the file name, not
// before: a function around it still sees the slash, so "%replace<%date-locale<en-US>|/|->" gives
// dashes as it did before the slashes of these values were replaced.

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

const SAVE_DATE = new Date("2020-02-29T15:30:05.123Z");
const INFOBAR = { dontReplaceSlash: true };

async function format(template, context) {
	const value = await evalTemplate(template, {
		url: "https://example.com/docs/page.html",
		title: "My/Title",
		info: {},
		saveDate: SAVE_DATE,
		filenameReplacementCharacter: "_"
	}, null, null, context);
	// some versions of the locale data put a narrow no-break space before AM and PM
	return value.replace(/\u202f/g, " ");
}

// the expected values are computed from the save date, in the time zone the suite runs in
const localeDate = SAVE_DATE.toLocaleDateString("en-US");
check("the test date has slashes", localeDate.includes("/"), true);
check("the date in an infobar", await format("%date-locale<en-US>", INFOBAR), localeDate);
check("the date in a file name", await format("%date-locale<en-US>"), localeDate.replace(/\//g, "_"));
check("the time", await format("%time-locale<fr-FR>", INFOBAR), SAVE_DATE.toLocaleTimeString("fr-FR"));
check("the date and time in an infobar", await format("%datetime-locale<ja-JP>", INFOBAR), SAVE_DATE.toLocaleString("ja-JP"));
check("the date and time in a file name", await format("%datetime-locale<ja-JP>"), SAVE_DATE.toLocaleString("ja-JP").replace(/\//g, "_"));
check("a custom date in an infobar", await format("%datetime-custom<en-US|numeric|2-digit|2-digit| | | | | |UTC>", INFOBAR), "02/29/2020");
check("a custom date in a file name", await format("%datetime-custom<en-US|numeric|2-digit|2-digit| | | | | |UTC>"), "02_29_2020");
check("a custom date without slashes", await format("%datetime-custom<en-US|numeric|long|numeric|long| | | | |UTC>"), "Saturday, February 29, 2020");

check("the 24-hour clock by default in a 12-hour locale", await format("%datetime-custom<en-US| | | | |numeric|2-digit| | |UTC>"), "15:30");
check("with seconds, as in the file names saved before", await format("%datetime-custom<en-US| | | | |2-digit|2-digit|2-digit| |UTC>"), "15:30:05");
check("the clock of a 24-hour locale", await format("%datetime-custom<fr-FR| | | | |numeric|2-digit| | |UTC>"), "15:30");
check("the 24-hour clock asked for", await format("%datetime-custom<en-US| | | | |numeric|2-digit| |false|UTC>"), "15:30");
check("the 12-hour clock asked for", await format("%datetime-custom<fr-FR| | | | |numeric|2-digit| |true|UTC>"), "3:30 PM");
check("the day period", await format("%datetime-custom<en-US| | | | |numeric| | | |UTC| | |long>"), "3 in the afternoon");

check("a function around a date sees its slashes", await format("%replace<%datetime-custom<en-US|numeric|2-digit|2-digit| | | | | |UTC>|/|->"), "02-29-2020");
check("the slashes it leaves are replaced in a file name", await format("%uppercase<%datetime-custom<en-US|numeric|2-digit|2-digit| | | | | |UTC>>"), "02_29_2020");
check("and kept in an infobar", await format("%uppercase<%datetime-custom<en-US|numeric|2-digit|2-digit| | | | | |UTC>>", INFOBAR), "02/29/2020");
check("a value cut to a length counts a slash once", await format("%datetime-custom<en-US|numeric|2-digit|2-digit| | | | | |UTC>[4ch]"), "02_2");

check("a title in an infobar", await format("{page-title}", INFOBAR), "My/Title");
check("a title in a file name", await format("{page-title}"), "My_Title");
// {date-locale} names no locale: it follows the one the suite runs in, which is not en-US everywhere
const defaultLocaleDate = SAVE_DATE.toLocaleDateString();
check("the date variable in an infobar", await format("{date-locale}", INFOBAR), defaultLocaleDate);
check("the date variable in a file name", await format("{date-locale}"), defaultLocaleDate.replace(/\//g, "_"));
check("a flat variable in an infobar", await format("{url-pathname-flat}", INFOBAR), "_docs_page.html");
check("a path variable in an infobar", await format("{url-pathname}", INFOBAR), "docs/page.html");
check("a path variable in a file name", await format("{url-pathname}"), "docs/page.html");

// without a save date the functions still give a date: the current one
const currentYear = await evalTemplate("%datetime-custom<en-US|numeric>", { url: "https://example.com/", title: "Title", info: {}, filenameReplacementCharacter: "_" });
check("the current date without a save date", /^\d{4}$/.test(currentYear), true);

if (failed) {
	Deno.exit(1);
}
