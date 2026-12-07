// The dates of the file name variables ({date-iso}, {visit-year-locale}…) when a date is not one.
//
// A page saved with "do not include the saved date" no longer carries the dates of its save in the
// element holding its filename data. The annotation editor of the extensions reads that element,
// builds its dates with new Date(value) and names the file it saves: without a value, it hands an
// invalid date over, and the default template gave "(Invalid Date Invalid Date)" while {date-iso}
// threw. An invalid save date is now read as the current date, and an invalid visit date as the
// save date.

globalThis.window = globalThis;
globalThis.document = {};
globalThis.Document = class Document { };
globalThis.MutationObserver = class MutationObserver { observe() { } };
const { formatFilename } = await import("../../modules/template-formatter.js");

const SAVE_DATE = new Date(Date.UTC(2021, 2, 4, 5, 6, 7));
const VISIT_DATE = new Date(Date.UTC(2019, 0, 2, 3, 4, 5));
const TEMPLATE = "{year-utc} {visit-year-utc} {date-iso}";

let failed = false;

// control: valid dates are used as they are
check("valid dates", await format(TEMPLATE, SAVE_DATE, VISIT_DATE), "2021 2019 2021-03-04");

// both dates invalid, as the editor hands them over for a page saved without its date
{
	const year = String(new Date().getUTCFullYear());
	const filename = await format("{year-utc} {visit-year-utc} {date-iso}", new Date(undefined), new Date(undefined));
	check("invalid dates give the current year", filename.startsWith(year + " " + year + " " + year + "-"), true);
	check("no invalid date in the name", /Invalid|NaN/.test(await format("{date-locale} {time-locale} {visit-date-locale} {time-ms}", new Date(undefined), new Date(undefined))), false);
}

// an invalid visit date is the save date
check("invalid visit date", await format("{year-utc} {visit-year-utc}", SAVE_DATE, new Date("x")), "2021 2021");

// an invalid save date does not change a valid visit date
check("valid visit date kept", (await format("{visit-year-utc} {visit-date-iso}", new Date("x"), VISIT_DATE)), "2019 2019-01-02");

// A date that is not a Date object. The auto-save of the Chromium extension sends its options from
// one page of the extension to another, and a date arrives there as the text JSON gives it. Such a
// value used to be kept as it was, and it made the naming fail only when a variable used it: it is
// now read as the date it stands for.
check("a date as text does not prevent the naming", await format("{year-utc}", SAVE_DATE, VISIT_DATE.toJSON()), "2021");
check("a visit date as text is read", await format("{visit-year-utc} {visit-date-iso}", SAVE_DATE, VISIT_DATE.toJSON()), "2019 2019-01-02");
check("a save date as text is read", await format("{year-utc} {date-iso}", SAVE_DATE.toJSON(), VISIT_DATE), "2021 2021-03-04");
check("a date as a number is read", await format("{year-utc} {visit-year-utc}", SAVE_DATE.getTime(), VISIT_DATE.getTime()), "2021 2019");
check("a visit date that is no date is the save date", await format("{year-utc} {visit-year-utc}", SAVE_DATE, {}), "2021 2021");

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

async function format(filenameTemplate, saveDate, visitDate) {
	try {
		return await formatFilename("", { title: "page" }, {
			saveUrl: "https://example.com/",
			filenameTemplate,
			filenameReplacedCharacters: [],
			filenameReplacementCharacter: "_",
			filenameMaxLength: 192,
			filenameMaxLengthUnit: "bytes",
			saveDate,
			visitDate
		});
	} catch (error) {
		return "threw " + error.message;
	}
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
