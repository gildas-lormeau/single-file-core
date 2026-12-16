// core/opentimestamps.js builds a detached timestamp file (.ots) without the OpenTimestamps
// library. It came from single-file-cli, where it wrote the file of --add-proof, and moved here so
// that the extensions do not carry a second and a third copy: a copy that drifts makes proofs that
// fail to verify months later, when nothing can be done about it.
//
// What the module does, and why:
//  - a random nonce is hashed with the digest of the data and only the result is sent, as the
//    official clients do: the servers publish what they receive, and without the nonce the digest
//    of the saved page would be public and could be matched against a known page;
//  - one answer is enough to make a proof: a server that fails is reported in `failures` and the
//    proof is made with the others, and the call throws when none answers;
//  - the answers are written one after the other in the file, so an answer that is not a complete
//    timestamp (an error page served with a 200, a truncated body) would make the whole file
//    unreadable, the valid answers of the other servers included. Each one is walked to its end
//    before it is kept, within the limits of the reference implementation (python-opentimestamps).
//
// The file is read back here with a reader that shares no code with the module and executes the
// operations as a verifier does: the checks are on where the file leads from the data, not on its
// bytes. The servers are an injected fetch, so nothing leaves the machine; single-file-cli runs the
// same cases over HTTP against a local server. The format was also checked by hand against the
// official client, which reads, upgrades and verifies a file made this way.

/* global crypto, AbortSignal */

import { createProof, DEFAULT_CALENDAR_URLS, PROOF_FILENAME_SUFFIX } from "../../core/opentimestamps.js";

const DATA = new TextEncoder().encode("<html><body>saved page</body></html>");
const HEADER_MAGIC = Uint8Array.from([0x00, ...new TextEncoder().encode("OpenTimestamps"), 0x00, 0x00, ...new TextEncoder().encode("Proof"), 0x00, 0xbf, 0x89, 0xe2, 0xe8, 0x84, 0xe8, 0x92, 0x94]);
const PENDING_ATTESTATION_TAG = [0x83, 0xdf, 0xe3, 0x0d, 0x2e, 0xf9, 0x0c, 0x8e];
const DIGEST_LENGTH = 32;
const SUFFIX_LENGTH = 8;
// in the answer of the calendar of the tests: an append of 8 bytes and a SHA-256, then the attestation
const OPERATIONS_LENGTH = 11;
const CALENDAR_URLS = ["https://first.example", "https://second.example", "https://third.example"];

let failed = false;

function check(label, actual, expected) {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${JSON.stringify(actual)}${ok ? "" : " (expected " + JSON.stringify(expected) + ")"}`);
	failed ||= !ok;
}

function hex(bytes) {
	return Array.from(bytes).map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function concat(...parts) {
	return Uint8Array.from(parts.flatMap(part => Array.from(part)));
}

async function sha256(bytes) {
	return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

// The calendars: each answers like a public one (an append of random bytes, a SHA-256 and a pending
// attestation naming the server) and keeps what it committed to. `responses` replaces the answer of
// a server for the cases where it misbehaves.
function startCalendars(responses = {}) {
	const requests = [];
	return { requests, fetch };

	async function fetch(resource, options) {
		const url = new URL(resource);
		const commitment = new Uint8Array(options.body);
		const suffix = crypto.getRandomValues(new Uint8Array(SUFFIX_LENGTH));
		const origin = new TextEncoder().encode(url.origin);
		const payload = concat([origin.length], origin);
		const timestamp = concat([0xf0, SUFFIX_LENGTH], suffix, [0x08], [0x00], PENDING_ATTESTATION_TAG, [payload.length], payload);
		// recorded before the hash is awaited: the servers are asked at the same time, and the
		// hashes do not always end in the order of the requests (seen on a CI runner)
		const request = {
			origin: url.origin, path: url.pathname, method: options.method, headers: options.headers, signal: options.signal,
			credentials: options.credentials, commitment: hex(commitment)
		};
		requests.push(request);
		request.message = hex(await sha256(concat(commitment, suffix)));
		const getResponse = responses[url.origin];
		if (getResponse == "unreachable") {
			throw new TypeError("fetch failed");
		}
		const { status = 200, body = timestamp } = getResponse ? getResponse(timestamp) : {};
		return { ok: status >= 200 && status < 300, status, arrayBuffer: async () => body.slice().buffer };
	}
}

// executes the file from the digest it declares and returns the message each attestation commits to
async function readProof(proof) {
	let offset = HEADER_MAGIC.length;
	if (hex(proof.subarray(0, offset)) != hex(HEADER_MAGIC)) {
		throw new Error("not a detached timestamp file");
	}
	const readByte = () => {
		if (offset >= proof.length) {
			throw new Error("truncated file");
		}
		return proof[offset++];
	};
	const readBytes = length => {
		if (offset + length > proof.length) {
			throw new Error("truncated file");
		}
		offset += length;
		return proof.subarray(offset - length, offset);
	};
	const readVarBytes = () => {
		let length = 0, shift = 0, byte;
		do {
			byte = readByte();
			length |= (byte & 0x7f) << shift;
			shift += 7;
		} while (byte & 0x80);
		return readBytes(length);
	};
	const attestations = [];
	const readBranch = async (tag, message) => {
		if (tag == 0x00) {
			const attestationTag = readBytes(8);
			const payload = readVarBytes();
			if (hex(attestationTag) != hex(PENDING_ATTESTATION_TAG)) {
				throw new Error("unexpected attestation " + hex(attestationTag));
			}
			attestations.push({ message: hex(message), url: new TextDecoder().decode(payload.subarray(1, 1 + payload[0])) });
		} else if (tag == 0xf0) {
			await readTimestamp(concat(message, readVarBytes()));
		} else if (tag == 0xf1) {
			await readTimestamp(concat(readVarBytes(), message));
		} else if (tag == 0x08) {
			await readTimestamp(await sha256(message));
		} else {
			throw new Error("unexpected tag " + tag);
		}
	};
	const readTimestamp = async message => {
		let tag = readByte();
		while (tag == 0xff) {
			await readBranch(readByte(), message);
			tag = readByte();
		}
		await readBranch(tag, message);
	};
	const version = readByte();
	const hashTag = readByte();
	const digest = readBytes(DIGEST_LENGTH);
	await readTimestamp(digest);
	if (offset != proof.length) {
		throw new Error("bytes after the timestamp");
	}
	return { version, hashTag, digest: hex(digest), attestations };
}

// the proof leads from the digest of the data to what each server committed to
{
	const calendars = startCalendars();
	const calendarUrls = CALENDAR_URLS.slice(0, 2);
	const { proof, calendarUrls: usedUrls, failures } = await createProof(DATA, { calendarUrls, fetch: calendars.fetch });
	const { version, hashTag, digest, attestations } = await readProof(proof);
	check("the file is in version 1 of the format", version, 1);
	check("the file declares a SHA-256 digest", hashTag, 0x08);
	check("the digest of the file is the digest of the data", digest, hex(await sha256(DATA)));
	check("no server is reported as failed", failures, []);
	check("the servers used are returned", usedUrls, calendarUrls);
	check("the file holds one attestation per server, in order", attestations.map(attestation => attestation.url), calendarUrls);
	check("the file leads to the commitment of each server", attestations.map(attestation => attestation.message), calendars.requests.map(request => request.message));
	check("each server gets one POST on its digest endpoint", calendars.requests.map(({ origin, method, path }) => [origin, method, path]), calendarUrls.map(url => [url, "POST", "/digest"]));
	check("the answer is asked in the OpenTimestamps format", calendars.requests[0].headers.accept, "application/vnd.opentimestamps.v1");
	check("no user agent is set when none is given", "user-agent" in calendars.requests[0].headers, false);
	check("each request can time out", calendars.requests.every(request => request.signal instanceof AbortSignal), true);
}

// the digest of the data is not what the servers receive
{
	const calendars = startCalendars();
	const calendarUrls = CALENDAR_URLS.slice(0, 2);
	await createProof(DATA, { calendarUrls, fetch: calendars.fetch });
	await createProof(DATA, { calendarUrls, fetch: calendars.fetch });
	const [first, second, third] = calendars.requests.map(request => request.commitment);
	check("the value sent is a SHA-256 digest", first.length, 64);
	check("the digest of the data is not sent as is", first == hex(await sha256(DATA)), false);
	check("the servers of one proof get the same value", first == second, true);
	check("two proofs of the same data send different values", first == third, false);
}

// the options of the caller reach the requests
{
	const calendars = startCalendars();
	await createProof(DATA, { calendarUrls: [CALENDAR_URLS[0] + "/", CALENDAR_URLS[0] + "/"], fetch: calendars.fetch, userAgent: "single-file-test/1.0", fetchOptions: { credentials: "omit" } });
	check("a server listed twice is asked once, and a trailing slash is accepted", calendars.requests.map(request => request.path), ["/digest"]);
	check("the user agent of the caller is sent", calendars.requests[0].headers["user-agent"], "single-file-test/1.0");
	check("the fetch options of the caller are passed", calendars.requests[0].credentials, "omit");
}

// a proof is made with the servers that answer and the others are reported
{
	const calendars = startCalendars({ [CALENDAR_URLS[0]]: () => ({ status: 503 }), [CALENDAR_URLS[1]]: "unreachable" });
	const { proof, failures } = await createProof(DATA, { calendarUrls: CALENDAR_URLS, fetch: calendars.fetch });
	const { attestations } = await readProof(proof);
	check("the proof holds the answer of the server that works", attestations.map(attestation => attestation.url), [CALENDAR_URLS[2]]);
	check("the failed servers are reported", failures.map(failure => failure.url), CALENDAR_URLS.slice(0, 2));
	check("the HTTP status of a failed server is reported", /503/.test(failures[0].message), true);
}

// an answer that is not a complete timestamp is not written in the proof
const INVALID_ANSWERS = {
	"an error page served with a 200": () => ({ body: new TextEncoder().encode("<html><body>Service unavailable</body></html>") }),
	"an empty body": () => ({ body: new Uint8Array(0) }),
	"a truncated timestamp": timestamp => ({ body: timestamp.subarray(0, timestamp.length - 5) }),
	"bytes after the timestamp": timestamp => ({ body: concat(timestamp, [0x08]) }),
	"operations with no attestation": () => ({ body: Uint8Array.of(0x08, 0x08) }),
	// a well-formed timestamp, made of the attestation of the server repeated in 400 branches
	"a timestamp over the size limit": timestamp => {
		const attestation = timestamp.subarray(OPERATIONS_LENGTH);
		const branch = concat([0xff], attestation);
		return { body: concat(...new Array(400).fill(branch), attestation) };
	}
};
for (const [description, getResponse] of Object.entries(INVALID_ANSWERS)) {
	const calendars = startCalendars({ [CALENDAR_URLS[0]]: getResponse });
	const { proof, failures } = await createProof(DATA, { calendarUrls: CALENDAR_URLS.slice(0, 2), fetch: calendars.fetch });
	const { attestations } = await readProof(proof);
	check(description + " is left out of the proof", attestations.map(attestation => attestation.url), [CALENDAR_URLS[1]]);
	check(description + " is reported", failures.map(failure => failure.url), [CALENDAR_URLS[0]]);
}

// no proof is made when no server gives a timestamp
{
	const calendars = startCalendars({ [CALENDAR_URLS[0]]: () => ({ status: 500 }), [CALENDAR_URLS[1]]: "unreachable" });
	let message;
	try {
		await createProof(DATA, { calendarUrls: CALENDAR_URLS.slice(0, 2), fetch: calendars.fetch });
	} catch (error) {
		message = error.message;
	}
	check("the call fails and names the servers", /no OpenTimestamps server gave a timestamp.*first\.example.*second\.example/.test(message || ""), true);
}

// a caller that already hashed the file, where the bytes are not at hand, gives the digest instead:
// the extensions hash the page where it is built and ask the servers from the background
{
	const calendars = startCalendars();
	const calendarUrls = CALENDAR_URLS.slice(0, 1);
	const dataDigest = await sha256(DATA);
	const { proof } = await createProof(undefined, { digest: dataDigest, calendarUrls, fetch: calendars.fetch });
	const { digest, attestations } = await readProof(proof);
	check("a proof made from a digest holds that digest", digest, hex(dataDigest));
	check("a proof made from a digest leads to the commitment of the server", attestations.map(attestation => attestation.message), calendars.requests.map(request => request.message));
	const otherProof = (await createProof(new TextEncoder().encode("other data"), { digest: dataDigest, calendarUrls, fetch: calendars.fetch })).proof;
	check("the digest given is used, not the data", (await readProof(otherProof)).digest, hex(dataDigest));
	for (const [description, invalidDigest] of [["a digest of another length", dataDigest.subarray(1)], ["a digest given as text", hex(dataDigest)]]) {
		const requestCount = calendars.requests.length;
		let message;
		try {
			await createProof(DATA, { digest: invalidDigest, calendarUrls, fetch: calendars.fetch });
		} catch (error) {
			message = error.message;
		}
		check(description + " is refused", message, "the digest is not a SHA-256 digest");
		check(description + " is not sent to any server", calendars.requests.length, requestCount);
	}
}

check("the default servers are the aggregators of the official clients", DEFAULT_CALENDAR_URLS, ["https://a.pool.opentimestamps.org", "https://b.pool.opentimestamps.org", "https://a.pool.eternitywall.com", "https://ots.btc.catallaxy.com"]);
check("the proof file is named after the page with the .ots suffix", PROOF_FILENAME_SUFFIX, ".ots");

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");
