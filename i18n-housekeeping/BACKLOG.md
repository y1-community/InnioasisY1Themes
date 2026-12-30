# Backlog

Ordered for the next localisation passes. Nothing here is a behaviour change
to theme validation, upload, submission, auto-merge, or the gallery runtime.

## Done in Batch 1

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

## Done in Batch 2

- Rechecked catalogs on current `main`. The checker reported **0** placeholder,
  URL, markup, or syntax mismatches before this pass, and **0** after it.
- Filled live gallery chrome, navigation, analytics/privacy modals, upload
  review sentences, report-theme copy, and the privacy page for `bn`, `ms`,
  and `fil`. Reviewed copy is in `i18n/reviewed/gallery-chrome.json`. Catalogs
  were updated only where the key was missing or still English.
- Small gaps in those same strings: `pt-BR` received 32 keys already present
  in other launch catalogs; `da`, `fi`, and `no` received accent-colour and
  firmware-browse labels; several launch catalogs received `Search themes...`
  and `Install steps`.
- Creator theme titles and the long tail of theme listings were not translated.

## Done in Batch 3

- Rechecked catalogs on current `main`. The checker reported **0** placeholder,
  URL, markup, or syntax mismatches before this pass, and **0** after it.
- Translated the user-visible text nodes of `how-to-install-y1-y2-themes.html`,
  `install-themes.html`, and `y1-skins.html` for the launch set, including
  `bn`, `ms`, `fil`, and `pt-BR`. Reviewed copy is in
  `i18n/reviewed/install-guides.json`. Catalogs were updated only where the
  key was missing or still identical to English.
- Reused existing catalog wording for shared chrome (`Themes Gallery`,
  `Before you start`, `Install steps`, and the related-page labels) and
  glossary terms (`Original Software`, Download, theme). The same sentences
  were not present in the Updater reviewed install-guide bundles. Product
  names, model codes, USB, Wi-Fi, and OS names stayed in English.
- The three SEO keyword dumps on those pages were left for a later pass.
  Static locale HTML copies were not generated. `en.json` already contained
  the extracted guide strings.

## P1 — thin launch catalogs beyond this gallery batch

`bn`, `ms`, and `fil` are still the thin launch catalogs (19.75%, 18.74%, and
16.98% of the current 20,628 source strings, against about 23–26% for German,
French, Japanese, and the others). Batch 2 closed the high-visibility
gallery, modal, upload, and privacy gap. Batch 3 closed the shared
install-guide gap. The thin catalogs are still behind German by roughly
1,300 source keys.

Leftover Theme Studio sentences that sit outside `studio-shell.json` are still
missing in `bn`, `ms`, and `fil`. So are SEO keyword dumps, including the
three keyword lists on the install guides. Neither is the live gallery chrome.

16 of the 116 Studio strings are not in `en.json` at all (the extract is
behind the worklist). They are in the catalogs now, because the runtime looks
up the exact text node. Re-extract before treating `en.json` as complete.

## P1 — the long tail

11 of 275 catalogs cover under 1% of the 20,628 source strings. Another 14
are between 1% and 5%. 214 catalogs sit between 5% and 7%: that band is the
shared shell after the source list grew, not a finished translation of the
gallery. 36 catalogs are at 7% or more.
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
`gallery-chrome.json` was applied by hand for that reason.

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
