# Rebuilding `modules/emoji-names.js`

[`../modules/emoji-names.js`](../modules/emoji-names.js) gives a name to each
emoji. The option replacing emojis with text in file names uses it: `🔥` becomes
`_fire_`. The table must not be edited by hand.

```sh
cd emoji-names-build
npm run build
```

`build.js` downloads the emoji list of Unicode from
`https://unicode.org/Public/emoji/latest/emoji-test.txt` and rewrites the table.
It needs Node.js 18 or later and no dependency.

## How the table is made

- **Names.** The name of the list is put in lower case, and every run of
  characters that are neither letters nor digits becomes a hyphen:
  `flag: Côte d’Ivoire` gives `flag-côte-d-ivoire`. The keycaps of `#` and `*`
  are named `keycap-number-sign` and `keycap-asterisk`, since their names in the
  list (`keycap: #`) would both give `keycap`.
- **Variation selectors.** The list gives most emojis with and without the
  variation selector U+FE0F. The table keeps one key, without it, and the
  formatter accepts the selector after any character of a sequence.
- **Skin tones.** The sequences with a skin tone are left out: the formatter
  accepts a skin tone after any character of a sequence, and gives the name of
  the sequence without it (`thumbs-up`). A sequence that only exists with skin
  tones (a handshake between two hands of different tones) is added without
  them, under its name without the tones. The five skin tones are entries of
  their own, for a tone written alone.

The build fails, and leaves the module as it is, when the download does not look
like the list: a well-known emoji has not the expected name, or the list gives
fewer than 1800 entries.

After an update, run `npm test` in the root folder:
`test/sfz-harness/filename-emojis.js` checks the table and the replacement.
