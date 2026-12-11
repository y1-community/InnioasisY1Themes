# Backlog

Ordered for the next localisation passes. Nothing here is a behaviour change
to theme validation, upload, submission, auto-merge, or the gallery runtime.

## Done in this pass

- Coverage checker `scripts/i18n/check_catalogs.py` and the read-only workflow
  `.github/workflows/check-i18n-catalogs.yml`.
- 416 placeholder, URL, and code-sample mismatches repaired. `<package>` and
  `rom_<model>.zip` are English again. Donation strings that had lost
  `{supporter}`, `{amount}`, `{time}`, and the rest have those tokens back.
- Theme Studio shell (`i18n/worklists/studio-shell.json`, 116 strings) filled
  for `bn`, `ms`, and `fil` (106 missing each). `pt-BR` received the 94 strings
  it lacked, taken from the `pt` catalog except where that wording was the
  wrong sense (authorship "Yes, I made it", discard-the-file, "a short line",
  "Ready", "open from this device").
- German **Paste** in the Studio shell is **Einfügen**. It was the English word.

## P1 — thin launch catalogs beyond the Studio shell

`bn`, `ms`, and `fil` are still the thin launch catalogs (about 21%, 20%, and
18% of `i18n/strings/en.json`, against about 25–28% for German, French,
Japanese, and the others). The Studio shell was the coherent missing set.
They are still about 1,400 source keys behind German. The next batch should
read the current gallery chrome and upload/install sentences, not the long
tail of theme titles.

16 of the 116 Studio strings are not in `en.json` at all (the extract is
behind the worklist). They are in the catalogs now, because the runtime looks
up the exact text node. Re-extract before treating `en.json` as complete.

## P1 — the long tail

11 of 275 catalogs cover under 1% of the 18,524 source strings. Another 12
are between 1% and 5%. 141 catalogs are at 7% or more: that band is the
shared shell, not a finished translation of the gallery.
`scripts/i18n/translate.py` is already the incremental job for it
(`.github/workflows/update-translations.yml`). Hand-translating that list is
not a reviewable batch.

## P2 — static locale HTML

730 committed root `*.html` files cover 36 English stems.

- 16 stems have 41 locale suffixes.
- `privacy` has 38. It is missing `bn`, `ms`, and `es-419`.
- 19 stems have no locale copy: `backfill`, `better-y-themes`, `donate`,
  `fabform-email-templates`, `how-to-install-y1-y2-themes`, `index (4)`,
  `install-themes`, `koensayr-themes`, `leaving`, `other-players`,
  `rockbox-themes`, `screenshot`, `solar-themes`, `submission`,
  `support_toolbar`, `themes`, `themes-directory`, `y1-skins`,
  `y1-y2-theme-compatibility`.
- Locale copies that do exist often keep the English `<title>` (see
  `index_de.html`). `lang` and `dir` are already set, including `dir="rtl"`
  on Arabic, Hebrew, and Persian. The runtime still translates the live page.

Suffix aliases are duplicated and easy to edit out of sync: `ja`/`jp`,
`ko`/`kr`, `zh-CN`/`zh-cn`, `zh-TW`/`zh-tw`, `pt-BR`/`pt-br`, `pt-PT`/`pt-pt`
(17 files each on the stems that have them). Decide which suffix is canonical
before regenerating pages.

`studio-test/` has 31 HTML files and no `bn`, `ms`, or `fil` copy. The
catalogs for those three languages now contain the Studio shell, so
`?lang=` can translate the English page. A static copy is separate work.

Regenerating pages is out of scope for a catalog pass. `support_toolbar.html`
is an injected fragment and has no `<html>` element, so it has no `lang`.
Do not wrap it in a document just to add the attribute.

## P2 — theme folders

878 theme directories have `index.html`. About 837 of them also have
`index_de.html`, `index_es.html`, `index_fr.html`, `index_it.html`,
`index_ja.html`, `index_jp.html`, `index_pt-BR.html`, `index_ru.html`, and
`index_zh-CN.html`. Those pages are the creator's listing. Do not
machine-rewrite them. They are not a coverage gap for this checker.

## P2 — reviewed bundle versus catalogs

`i18n/reviewed/core-ui.json` matches the launch catalogs (566 agreements,
9 values that are the same word as English, such as Italian and Dutch
"Privacy" and German "Software"). `toolbar-donations-goals.json` matches
except French "contributions" and Dutch "week", which are the same word.
`humanized-copy.json` disagrees with the catalogs in 12 places (for example
zh-CN "Running Costs" is 运营成本 in the catalog and 运营开支 in the bundle).
`scripts/i18n/seed_catalogs.py` overwrites a catalog value whenever the
bundle differs. Do not run it as a cleanup. Reconcile one language at a time.

## P2 — English variants and cognates

`en` and `en-*` catalogs may match the source. The checker does not call
that a gap. Single tokens with no spaces (`Font`, `Gallery`, `Description`,
`Download` in Danish) are counted as intentional when the value equals the
key. A spelling pass is separate work.

`same_gap` still includes theme titles and creator names that are not in
`protectedTerms` ("Steven Universe", "Sailor Moon"). Do not translate those.
`Theme Studio`, kept on purpose in `fil`, is two words, so the checker counts
the identical value as `same_gap`. That is the metric, not a missing translation.

## P3 — catalog shape

- App message ids from updater-ce-neo (`action_unpacking_fmt`,
  `action_da_stall`, …) sit in the same `strings` object as site sentences.
  The checker skips them because the English template is not the key.
  Splitting them out would stop the next audit from mixing the two.
- A repaired string that had lost a `{placeholder}` or a repeated URL got the
  missing token appended when the original slot could not be found. The
  token is present and the checker accepts it. Word order around that token
  may be awkward, especially in the already-broken embed `<script>` samples.
- Broken brand masks (`[[РН0]]`, `[PH0]`, `[[पिएच०]]`) were mapped back to
  `{name}` tokens in source order. Where every mask had been deleted, the
  missing names were appended.
- `index (4).html` is a stray English file, not a locale. Do not treat it as
  a translation target.
