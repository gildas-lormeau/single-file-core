/* global Deno, URL, TextDecoder */
/* eslint no-console: "off" */

// Runs the same captures on two versions of core, the working tree and a commit, and says what
// differs: the saved page, the files of the archive, and the number of times each URL was fetched.
// A unit suite says whether the cases its author thought of pass. This says what a change did to
// everything else, which is how a fix that also rewrites an unrelated element is caught.
//
//   deno run --allow-read --allow-write --allow-run --allow-env .claude/skills/verify/compare-captures.js <cases.js>
//   ... <cases.js> --ref=<commit>    the version to compare with (default HEAD)
//   ... <cases.js> --out=<directory> also writes <case>.before.html and <case>.after.html there
//
// The cases file is a module, kept outside test/ (the runner takes every file of test/capture for a
// suite). Its default export is an array of:
//
//   {
//     name: "an image with a space",
//     url: "https://example.com/pages/page.html",
//     page: "<!DOCTYPE html><html><head></head><body><img src=\" \"></body></html>",
//     resources: { "https://example.com/pages/small.png": { body: bytes, contentType: "image/png" } },
//     options: { blockScripts: true },     optional, options of the capture
//     archive: true                        optional, captures with compressContent (the other helper)
//   }
//
// The page is added to the resources, so a capture that fetches it again is served and counted. A
// URL that is fetched and not declared gets a 404 and is counted as well. Stylesheets, frames and
// every other resource go through the same counter.
//
// The commit is extracted into a temporary directory with `git archive`, with a link to the
// node_modules of the repository. Nothing is checked out and the working tree is not touched.

const RUN_OPTIONS = ["run", "--allow-read", "--allow-env"];
const RESULT_MARKER = "@@compare-captures-result@@";
const CONTEXT_LENGTH = 120;

const options = parseArguments(Deno.args);
const casesPath = options.positional[0];
if (!casesPath) {
	console.error("usage: compare-captures.js <cases.js> [--ref=<commit>] [--out=<directory>]");
	Deno.exit(1);
}
if (options.tree) {
	await runCases(options.tree, casesPath);
} else {
	await compare(casesPath, options.ref || "HEAD", options.out);
}

async function compare(casesPath, ref, outputDirectory) {
	const repository = new URL("../../../", import.meta.url).pathname;
	const temporaryDirectory = await Deno.makeTempDir({ prefix: "sf-core-compare-" });
	const archivePath = temporaryDirectory + "/tree.tar";
	const treePath = temporaryDirectory + "/tree";
	let before, after;
	try {
		await Deno.mkdir(treePath);
		await run("git", ["-C", repository, "archive", "--format=tar", "-o", archivePath, ref]);
		await run("tar", ["-xf", archivePath, "-C", treePath]);
		await Deno.symlink(repository + "node_modules", treePath + "/node_modules");
		before = await runTree(treePath, casesPath);
		after = await runTree(repository, casesPath);
	} finally {
		// the link first, so that removing the directory can never reach the real node_modules
		await Deno.remove(treePath + "/node_modules").catch(() => { });
		await Deno.remove(temporaryDirectory, { recursive: true });
	}
	if (outputDirectory) {
		await Deno.mkdir(outputDirectory, { recursive: true });
	}
	let different = 0;
	for (const [index, afterCase] of after.entries()) {
		const beforeCase = before[index];
		const lines = [];
		if (beforeCase.error || afterCase.error) {
			if (beforeCase.error != afterCase.error) {
				lines.push("  error before: " + (beforeCase.error || "none"), "  error after:  " + (afterCase.error || "none"));
			} else {
				lines.push("  same error on both: " + afterCase.error);
			}
		}
		if (beforeCase.content != afterCase.content) {
			lines.push(...describeDifference(beforeCase.content || "", afterCase.content || ""));
		}
		if (beforeCase.files.join("\n") != afterCase.files.join("\n")) {
			lines.push("  archive files before: " + (beforeCase.files.join(", ") || "none"), "  archive files after:  " + (afterCase.files.join(", ") || "none"));
		}
		const urls = Array.from(new Set([...Object.keys(beforeCase.fetches), ...Object.keys(afterCase.fetches)])).sort();
		const fetchLines = urls.map(url => {
			const countBefore = beforeCase.fetches[url] || 0;
			const countAfter = afterCase.fetches[url] || 0;
			return "  fetches " + url + ": " + (countBefore == countAfter ? countAfter : countBefore + " -> " + countAfter + "  CHANGED");
		});
		const changed = lines.length > 0 || fetchLines.some(line => line.endsWith("CHANGED"));
		if (changed) {
			different++;
		}
		console.log((changed ? "DIFFERENT " : "same      ") + afterCase.name);
		console.log([...lines, ...fetchLines].join("\n") || "  no fetch");
		if (outputDirectory) {
			const fileName = afterCase.name.replace(/[^a-z0-9]+/gi, "-");
			await Deno.writeTextFile(outputDirectory + "/" + fileName + ".before.html", beforeCase.content || "");
			await Deno.writeTextFile(outputDirectory + "/" + fileName + ".after.html", afterCase.content || "");
		}
	}
	console.log("\n" + after.length + " cases, " + different + " different between " + ref + " and the working tree");
}

function describeDifference(before, after) {
	let start = 0;
	while (start < before.length && start < after.length && before[start] == after[start]) {
		start++;
	}
	const from = Math.max(0, start - CONTEXT_LENGTH / 2);
	return [
		"  saved page: " + before.length + " -> " + after.length + " characters, first difference at " + start,
		"  before: " + JSON.stringify(before.slice(from, from + CONTEXT_LENGTH)),
		"  after:  " + JSON.stringify(after.slice(from, from + CONTEXT_LENGTH))
	];
}

async function runTree(treePath, casesPath) {
	const command = new Deno.Command(Deno.execPath(), {
		args: [...RUN_OPTIONS, new URL(import.meta.url).pathname, casesPath, "--tree=" + treePath],
		stdout: "piped",
		stderr: "piped"
	});
	const { code, stdout, stderr } = await command.output();
	const decoder = new TextDecoder();
	const output = decoder.decode(stdout);
	const markerIndex = output.lastIndexOf(RESULT_MARKER);
	if (code !== 0 || markerIndex == -1) {
		throw new Error("the captures did not run in " + treePath + " (exit " + code + ")\n" + output + decoder.decode(stderr));
	}
	return JSON.parse(output.slice(markerIndex + RESULT_MARKER.length));
}

// The child process: one tree, every case, the result as JSON after a marker (a capture may log).
async function runCases(treePath, casesPath) {
	const { capture, captureArchive } = await import(toFileURL(treePath + "/test/capture/common.js"));
	const cases = (await import(toFileURL(casesPath))).default;
	const results = [];
	for (const testCase of cases) {
		const fetches = {};
		const resources = new Map(Object.entries(testCase.resources || {}));
		if (!resources.has(testCase.url)) {
			resources.set(testCase.url, { body: testCase.page, contentType: "text/html" });
		}
		// The harness reads every URL it is asked for from this Map, and uses a Map as it is. A plain
		// object would be copied into a Map of its own, and a counter set on it would see nothing.
		const get = resources.get.bind(resources);
		resources.get = url => {
			fetches[url] = (fetches[url] || 0) + 1;
			return get(url);
		};
		const result = { name: testCase.name, fetches, files: [] };
		const captureOptions = { url: testCase.url, content: testCase.page, ...testCase.options };
		try {
			if (testCase.archive) {
				const pageData = await captureArchive(resources, captureOptions);
				result.content = pageData.content;
				result.files = listFiles(pageData.resources);
			} else {
				result.content = await capture(resources, captureOptions);
			}
		} catch (error) {
			result.error = String(error && error.stack || error).split("\n").slice(0, 3).join(" | ");
		}
		results.push(result);
	}
	console.log(RESULT_MARKER + JSON.stringify(results));
}

function listFiles(resources) {
	const files = [];
	for (const [kind, entries] of Object.entries(resources || {})) {
		for (const entry of Array.from(entries.values ? entries.values() : entries)) {
			const size = entry && entry.content != null ? (entry.content.length ?? entry.content.byteLength ?? entry.content.size) : undefined;
			files.push(kind + "/" + (entry && entry.name || "?") + (size === undefined ? "" : " (" + size + ")"));
		}
	}
	return files.sort();
}

async function run(program, args) {
	const { code, stderr } = await new Deno.Command(program, { args, stdout: "piped", stderr: "piped" }).output();
	if (code !== 0) {
		throw new Error(program + " " + args.join(" ") + " failed: " + new TextDecoder().decode(stderr));
	}
}

function toFileURL(path) {
	return new URL(path, "file://" + Deno.cwd() + "/").href;
}

function parseArguments(args) {
	const parsed = { positional: [] };
	for (const arg of args) {
		const match = arg.match(/^--([^=]+)=(.*)$/s);
		if (match) {
			parsed[match[1]] = match[2];
		} else {
			parsed.positional.push(arg);
		}
	}
	return parsed;
}
