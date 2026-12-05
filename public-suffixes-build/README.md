# Updating `modules/public-suffixes.js`

[`../modules/public-suffixes.js`](../modules/public-suffixes.js) holds a copy of
the [public suffix list](https://publicsuffix.org/), which the templates of file
names and infobars use to split a host name (`{url-hostname-suffix}`,
`{url-hostname-domain}`, `{url-hostname-root}`, `{url-hostname-subdomains}`).
The list must not be edited by hand.

```sh
cd public-suffixes-build
npm run build
```

`build.js` downloads the list from
`https://publicsuffix.org/list/public_suffix_list.dat` and replaces the text of
the list in the module, comments included: they carry the licence of the list
and its version. It needs Node.js 18 or later and no dependency.

The build fails, and leaves the module as it is, when the download does not look
like the list: a section marker or a well-known rule is missing, the list holds
fewer than 9000 rules, or it holds a character that a template literal would
change (a backtick, a backslash, `${`).

After an update, run `npm test` in the root folder. A check of
`test/sfz-harness/filename-hostname.js` can fail because the rule it relies on
was removed from the list: the example of the check is then replaced.
