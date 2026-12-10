# SFZ format harness

Tests for the SingleFile archive writer in `processors/compression/`, which drive
`process()` directly with synthetic page data, so they need no browser and no network.
The format itself is specified in [`doc/singlefile-archive.md`](../../doc/singlefile-archive.md).

The directory has since taken in suites for code the archive writer does not own — the
CSS processors, the download filename helpers — because they need the same Deno-with-a-
DOM-stub setup and there was nowhere else to put them. The table says which is which.

Run them with Deno, from the repository root:

```
npm test
```

which is [`test/run.js`](../run.js), the runner for every suite under `test/`. It takes
name filters, so this directory alone is:

```
deno run --allow-read --allow-run test/run.js sfz-harness
```

or one at a time, which needs no runner:

```
deno run --allow-read test/sfz-harness/format-rules.js
```

## The suites

CI runs these. Each prints one `PASS`/`FAIL` line per check and exits non-zero if
any check failed.

| Script | What it covers |
|---|---|
| `format-rules.js` | The rules of the format: the charset declaration and the doctype cap that keeps it inside the scan window, the wrapper-tag ladder and its selection tests, the identifier, appended-data placement and declaration, password scope, the PDF and PNG faces. |
| `stored-trigger.js` | That a stored (uncompressed) entry whose bytes contain a rung's pattern moves the writer to the right rung. |
| `check-determinism.js` | That the same inputs produce the same bytes, and that the levers which should change the output do. |
| `option-wiring.js` | That every option `compression.js` reads is either declared as a caller option or classified as internal, and that `single-file.js` still builds its argument from that declaration. Guards the layer the other suites sit below. |
| `css-property-filter.js` | That the declaration filter keeps a property css-tree's dictionary does not know (`stop-color`, `flood-opacity`, anything newer than the pinned build) and still drops a genuinely invalid value. |
| `css-shadow-root-rules.js` | That `removeUnusedStyles` prunes the stylesheets of shadow roots, which it used to leave whole: a rule goes when none of its selectors matches in any root of the same component sharing the sheet, each component keeps its own copy, and the copy of the document is not involved. Checks what must survive a tree that still holds the nested roots as `template` children: `:host`, `::slotted()` and `::part()` rules, and selectors depending on siblings (`:first-child`, `:empty`, `+`, `~`), tested without that part or kept when it is nested (SingleFile #1514). |
| `adopted-stylesheets-hook.js` | That the page-world hook answers the adopted-stylesheets request for a CLOSED shadow root, which its host does not expose. |
| `inlined-functions.js` | That a function serialized into a self-extracting archive names nothing outside itself. An import survives bundling and still reads correctly, and the archive then throws a bare `ReferenceError` and renders nothing. |
| `pages-archive.js` | That `createPagesArchive` packs several pages into one archive correctly: the first page at the root and the others in folders, the manifest, the symlink a deduplicated entry leaves behind, and the escaping of crawled titles in both tables of contents. Also that the options reaching the archive writer are derived from `PROCESS_OPTION_NAMES` rather than hand-listed — a hand copy dropped `maxAppendedDataLength` for months — and that `password` stays out of that derivation, since forwarding it would make the writer withhold the prologue's title as if the archive were encrypted while the table of contents and every entry comment still rode in that same cleartext prologue. |
| `pages-router.js` | That the router opens a multi-page archive on the page a reader expects: the table of contents when the archive stores one, the first page when it does not, and the page a route in the hash names whatever else is stored. The router is inlined into the archive as source text and only ever ran inside a saved page, so nothing drove it before; the table of contents shipped stored, routable and unreachable. |
| `content-type-sniffing.js` | That a magic-byte match beats the `Content-Type` header, and that the header survives when nothing matches. science.org serves its woff2 files as `text/plain`, which used to be trusted, so the fonts were embedded as `data:text/plain` and the SFZ writer deflated a file that is already Brotli-compressed. Two cases guard the rules themselves rather than the outcome: a video whose first byte is `G` must not be relabelled `video/mp2t`, and the generic `mif1` HEIF brand must identify nothing, because an AVIF can carry it and calling it HEIC would name a format no browser decodes. |
| `jxl-resource.js` | That a JPEG XL image is named `.jxl` in the archive even when its URL carries no extension, and that the extractor hands a `.jxl` entry back as `image/jxl`. The sniffer knew the format, the two tables around it did not, so a JXL from an image CDN went in with no extension and came back as `application/octet-stream`. |
| `directory-entries.js` | That the extractor skips the directory entries of an archive. SingleFile writes none, but a page archive packed again with a standard ZIP tool, or a MAFF file, holds them: seen from a frame, the entry of its own folder had an empty relative name, and replacing the empty string inserted a URL between every character of the frame, twice over (268 characters became 511,099). The frame must come back with its text and its image, and the page must be the same with and without these entries. |
| `entry-compression.js` | That an entry is deflated or stored on the content type the server sent, not on the extension alone — a module served as `text/javascript` from a `.ts` URL used to go in uncompressed — and that an unrecognized `application/octet-stream` still stays stored. |
| `filename-max-length.js` | That `formatFilename` counts the ellipsis as well as the extension in the budget it truncates to, so a filename at `filenameMaxLength` stays at it, and that a limit shorter than the extension does not reach `Blob.slice` with a negative start. Also that `[Nch]` in a template keeps N characters, counted by code point, while `[N]` keeps N bytes (#2037: the unit was named `ch` by the grammar and tested as `char`, so both counted bytes). |
| `filename-entities.js` | That the page-text template variables (`page-title`, `page-heading`, `page-description`, `page-author`, `page-creator`, `page-publisher`) decode HTML character references a second time, so a site that escapes its title twice does not leave `&amp;` or `&#8217;` in the filename (#2036), while the URL variables keep their ampersands.. Also that every value is decoded where a `DOMParser` exists, as in a browser: one value out of two could be left as it was, because the test of the values kept its position from one to the next. A numeric reference to no character (above U+10FFFF, a surrogate, zero) gives U+FFFD instead of a RangeError. |
| `filename-characters.js` | That `getValidFilename` maps a full-width lookalike one character at a time — `C++` used to be saved as `C＋` — while a run of characters with no lookalike still collapses to a single replacement. |
| `filename-whitespace.js` | That the spaces written in a filename template survive (#2042: 3ea174d collapsed every whitespace run), that a substitution rule which removes a character and the "replace emojis with text" option leave one space where they create a gap, and the path rules of `getValidFilename`: a folder ending with a dot keeps its separator (`docs./file` used to become `docs._file`), a `..` segment is removed as a segment rather than wherever `../` appears (`Loading.../page` used to become `Loading.page`), and the trailing dots and spaces of every segment are dropped. A rule that removes the spaces themselves leaves none. |
| `filename-switch.js` | The `%switch` template function (#2052): a value compared with case/result pairs returns the result of the first equal case, the trailing odd argument when nothing matches, or an empty value without one; the comparison is on the whole value, and a result may be a nested function. |
| `filename-last-segment.js` | That `{url-last-segment}` is the last segment of the pathname that is not empty, without its extension, whatever follows it (a trailing slash, two slashes, which used to throw a `TypeError`, a query or a fragment, which used to be returned instead), and the host name as it is when the pathname has none (`www.example` and `localhost:3000` before). A pathname ending with a slash names a folder, which keeps what follows its last dot (`zip` for `/zip.js/` before). Also that `%url-segment` gives the segments of the pathname only, decoded, without repeating the last one. An encoded dot (`%2E`) is a dot for the last segment as for `%url-segment`. |
| `template-url-decoding.js` | That `{url-search}`, `{url-hash}`, `{url-username}` and `{url-password}` are percent-decoded as `{url-href}` is (a space used to be written `%20`), the search string keeping the encoding of its reserved characters, that a malformed sequence leaves the value as it is, and that `{url-referrer}` is empty, not the text `undefined`, when the caller passes no referrer. One escape that cannot be decoded no longer leaves the whole value encoded. |
| `filename-emojis.js` | The option replacing emojis with their name in file names. A sequence is read whole (`man-factory-worker`, where the parts were named one by one and the zero width joiner was left in the name), a skin tone or a variation selector does not change the name and leaves nothing behind, and the flags made of tag characters are named. Also the table built by `emoji-names-build`: names made of letters, digits and hyphens only, no key with a variation selector, and every entry gives its own name. Two emoji names side by side have one space between them. |
| `filename-dates.js` | The date variables of the file name when a date is not one. A page saved without its date has no date in its filename data, and the annotation editor of the extensions then hands invalid dates over: the default template gave "(Invalid Date Invalid Date)" and `{date-iso}` threw. An invalid save date is read as the current date and an invalid visit date as the save date, with valid dates as the control. A date that is not a Date object, such as the text a date becomes when the Chromium extension sends its options from one of its pages to another for an auto-save, is read as the date it stands for: checking it as a Date made every auto-save fail there. |
| `filename-hostname.js` | The variables about the host name. On hosts without a public suffix, `{url-hostname-root}` is the host name (it used to end with `.undefined`), and an IP address is not split into a domain and sub-domains. The wildcard rules and the exceptions of the public suffix list are applied (`co.ck`, `www.ck`, `city.kawasaki.jp`). An international host name is given in Unicode and not in Punycode (`müller.de` for `xn--mller-kva.de`), which lets the suffixes the list writes in Unicode match; each decoded name is checked against the host the URL parser encodes it back to. A trailing dot (`www.example.com.`) is dropped, so the host is split as without it (an empty suffix and domain before, and `www.example.com..html` as a file name). A suffix the list does not know is one label (`wiki.corp.internal` has the domain `corp`). |
| `template-functions.js` | The text and condition functions of the templates on the cases that used to go wrong: a result of 0 was lost (`%index-of` and `%last-index-of` on a match at the start, `%length` of an empty value), `%replace` could not remove a text, and an empty expected value never matched in `%if-equals`, `%if-not-equals` and `%switch`. Also that the functions reading the page or the query of its address (`%page-element-text`, `%page-element-attribute`, `%url-search-*`) have their slashes replaced in a file name, where they made folders the page chose, and keep them in an infobar. The replacement happens when the value reaches the file name, so a function around the value still finds its slashes (`%if-contains`, `%replace`), and a slash written around a variable stays a folder separator. Then that `%substring`, `%length`, `%index-of`, `%last-index-of`, `%pad-left`, `%pad-right` and `%capitalize` work on characters and not on UTF-16 units (`%substring` could return half an emoji), that a value contains an empty text for `%if-contains`, and that `$` has no special meaning in the replacement of `%replace`. `%last-index-of` with a start position that is not a number searches the whole value, and an empty text is found at the start where the text "undefined" was searched for. The slashes written by `%encode-base64`, `%decode-base64` and `%decode-uri-component` are replaced in a file name, where they made folders out of page text, and an empty argument gives the default of the functions that have one (`%url-search-value<>`, `%date-locale<>`). |
| `template-dates.js` | That the date functions (`%date-locale`, `%time-locale`, `%datetime-locale`, `%datetime-custom`) format the save date, not the moment the template is evaluated, which is today for a page saved again from the annotation editor. That the slashes of a formatted date are replaced in a file name (`%date-locale<en-US>` used to give three nested folders) and that no value has its slashes replaced in an infobar (`{page-title}` and `{date-locale}` used to be shown as `My_Title` and `3_1_2020`), the `-flat` variables excepted. That `%datetime-custom` uses the 24-hour clock unless `hour12` says otherwise or a day period is asked for (it forced the 24-hour clock in every case, which disabled `day-period`, then left it to the locale, which changed the en-US file names). That a function around a date still sees its slashes, which are replaced when the value reaches the file name (`%replace<%date-locale<en-US>|/|->` gives dashes). |
| `template-syntax.js` | The syntax of the templates. A `\|` or a `>` outside a function call and a `%` or a `{` that does not start a call or a variable are plain text, and so is a call or a variable that is not well formed: each used to reject the whole template, which made the save fail. The backslash escapes the help lists all work (`\<` and `\}` kept their backslash), `\[` keeps a text in brackets from being read as a length limit, and a doubled backslash in an argument is kept. The length limits in bytes and in characters. Unclosed nested calls are parsed in linear time. Calls nested past 100 levels are written as they are: the parser overflowed the stack near 1,500 levels, which made the save fail. `{constructor}` and `%constructor<>` are an unknown variable and an unknown function. |
| `template-options.js` | That `{options-json}`, `{options-text}` and `%option-value` leave out the credentials: every option whose name ends with `password`, `token`, `secret` or `key` (the archive password, the WebDAV password, the GitHub token, the S3 keys...), and the HTTP headers and cookies given to the command line tool. They used to give them all, so an infobar recording the options of a save wrote them into the page. Also that `{tab-id}` and `{tab-index}` are empty, not the text `undefined`, without a tab. |
| `template-singlefile-variables.js` | The template variables about SingleFile itself (SingleFile#1504). `{singlefile-url}` gives the address of the project whatever the saved page is, whole in an infobar, and written in a filename as `{url-href}` writes the address of a page. `{singlefile-name}` and `{singlefile-version}` give back the `applicationName` and `applicationVersion` options, through which the extension or the command line tool says who saves the page, and are empty when the caller says nothing. |
| `zip64.js` | That the `page.pdf` record injection accounts for the zip64 end of central directory record (§5.7): all four EOCD fields left at their sentinels, the entry counts and directory size carried in the zip64 record, the directory offset pointing at the injected record, and the archive still readable. The branch runs only past 4 GiB or 65535 entries, so nothing reached it before; the suite forces zip64 through `zipWriter.options` from inside the `writeEntries` callback, with no production lever. |
| `byte-map.js` | That the byte offsets §8.2 of the specification prints still describe what the writer emits: the prologue order, the doctype and root tag with nothing between them, the identifier's length ahead of the region, absolute EOCD offsets, and the entry order. The specimen §8.2 documents is saved from a live URL and has never been in this repository, so none of its numbers could be checked; three of them were wrong. This builds an equivalent with no network. |
| `relocation-cost.js` | That the figures §5.2 prints for relocating the extra-data element reconstruct. Two of the three came from live captures and did not: the paragraph subtracted the terminator and the end tags from the reservation without subtracting the element, which the appended placement carries too, so it over-counted by the whole element. This pins the corrected arithmetic — the cost is the reservation margin alone, it is positive on every rung whenever an element exists, and the only way relocation saves bytes is to have no element to relocate. |
| `charset-round-trip.js` | That the encoding tables §8.4 prints still describe the WHATWG index: which 20 of the 38 encodings carry all 256 byte values through a decode injectively, the sizes of the reverse tables they need, and the five windows-1252 positions a platform codec of the same name leaves undefined. It also re-derives the reverse table the extractor ships as a literal, which no build step checks and which corrupts one byte per occurrence when wrong. |
| `css-fonts-minifier.js` | That `removeUnusedFonts` reads the font families it prunes on correctly: a `var()` family resolved from the values the document declares and not only from the ones the body inherits, every font kept when the value is genuinely undetermined, and a multi-word family name that does not also claim a font named after its own tail. |
| `font-face-composite.js` | That several `@font-face` rules declaring the same family with the same style descriptors are one composite face and not a stack where the last rule wins, which is what CSS Fonts 4 §5.2 and §4.5.1 say: both members are kept with their own sources, faces split by `unicode-range` are all kept, an outright duplicate rule is emitted once, and a source repeated inside one rule is listed once, at the position of its later declaration. |

## The tools

Not tests — they print, they do not assert, and CI does not run them. The runner skips
them by name, in the `NOT_SUITES` list of [`test/run.js`](../run.js). Everything else in
this directory IS run, so a new file is either a suite or a line in that list.

| Script | Use |
|---|---|
| `smoke.js` | Build one archive and print its size, chosen rung and first 200 bytes. |
| `search-triggers.js` | Search seeds for page data that triggers a given condition. Its results are `trigger-seeds.json`. |
| `gen-e2e-page.js` | Write a page fixture to disk for end-to-end use. |
| `undated-archive.js` | That with `removeSavedDate` a ZIP file, a self-extracting file and an archive of several pages carry no date: every entry is dated 1 January 1980, no extended timestamp is written, the manifest has no `archiveTime`, and two saves of the same page at different dates give the same bytes (SingleFile#1918). The page data of a dated save, saved again without its date, loses its `archiveTime`. |

`common.js` builds the synthetic page data and options; `dom-stub.js` supplies the
minimum DOM the compression code touches, because Deno has no `DOMParser`. Import it
first — `compression.js` reads `globalThis.DOMParser` when it loads.

## Adding a test

Add checks to the suite that already covers the area, rather than creating a file per
rule. A check is one line:

```js
check("the label that appears in the output", actual, expected);
```

Two things are worth doing every time. Write the comment that says *why* the rule
exists, not what the code does — several rules here look arbitrary until you know which
tokenizer state or which reader made them necessary. And confirm the test can fail:
break the rule in `compression.js`, watch the check go red, then put it back. A check
that passes against a deliberately broken writer is protecting nothing, which is how
the case-insensitivity of the rung patterns went untested for as long as it did.
