# Glossary

Terms for the themes.innioasis.app catalogs (`i18n/catalogs/<locale>.json`).
Polish has its own reviewed guide and stays the authority for `pl`:
[`docs/i18n-glossary-pl.md`](../docs/i18n-glossary-pl.md). This file does not
replace that retranslation.

The sibling site `y1-community/Innioasis-Updater` (innioasis.app) uses the same
catalog shape and the same wording for shared product names. updater-ce-neo
stores app UI as message ids (`nav_home`, `action_unpacking_fmt`) in
`assets/i18n/<locale>.json`. Those ids were copied into these catalogs beside
the English-keyed site strings. They are app strings, not gallery sentences.
Do not translate the id, and do not treat braces inside the value as a
mismatch against the id.

Theme folders (`<ThemeName>/index.html` and the creator's description) are
out of scope. A theme's name and description belong to its creator.

## Leave unchanged

Keep these as written, including inside a translated sentence:

- Product and tool names from `i18n/config.json` `protectedTerms`: Innioasis,
  Innioasis Updater, Updater CE, Timmkoo, Mechen, Rockbox, Rockbox-Y1,
  Rockbox-Y2, Solar, Rondo, Classy, Inniclassic, Koensayr, Y2Player, Y2Linux,
  Y2Reborn, Better-Y, Lithium, Nugget, JJ Launcher, SP Flash Tool, MTKClient,
  MediaTek, and the model codes Y1, Y2, G1, G3, G5, PR1, R1, D1, Q3, Q5, A5,
  SR1, Q3E, Q8.
- **Theme Studio** as the name of the editor. Translate the words around it
  ("open in Theme Studio"), not the name itself.
- The SP Flash Tool button **Download** and the app action **Install / Restore**.
  They are labels on the tool, not verbs to localise. "Press Download" keeps
  the word Download.
- File names and tokens: `rom.zip`, `rom_<model>.zip`, `scatter.txt`, `.zip`,
  `<package>`, APK, ROM, USB, microSD, Type A, Type B.
- Placeholders exactly: `{amount}`, `{count}`, `{period}`, `{supporter}`,
  `{method}`, `{time}`, `{project}`, `{raised}`, `{target}`, `{coffees}`,
  and the same shape for any other `{name}`. URLs stay byte-for-byte.
- Code samples (`<script>`, `<iframe>`, `<package>`, `rom_<model>.zip`). If a
  catalog translated one of these, put the English source back.

`firmware` stays the word firmware in Polish. Other launch languages already
use their own word in the catalogs (German Firmware, French firmware, Japanese
ファームウェア, Chinese 固件 / 韌體, Russian прошивка). Match the existing
catalog, do not invent a second term.

On this site, **theme** in Polish is **motyw** (never "temat"). The gallery
is **Galeria motywów**. See the Polish guide.

## Wording already used for shared UI

Use the catalog's existing short form when a new sentence names the same thing.
"Original Software" and "Download" as measured in the launch catalogs:

| Locale | Original Software | Download (the verb, not the SP Flash Tool button) |
| --- | --- | --- |
| de | Original-Software | Herunterladen |
| fr | Logiciel d'origine | Télécharger |
| es | Software original | Descargar |
| pt-BR | Software original | Baixar |
| it | Software originale | Scarica |
| nl | Originele software | Downloaden |
| pl | Oryginalne oprogramowanie (heading; prose in the Polish guide is lowercase) | Pobierz |
| ru | Заводское ПО | Скачать |
| uk | Заводське ПЗ | Завантажити |
| tr | Orijinal yazılım | İndir |
| ar | البرنامج الأصلي | تنزيل |
| he | תוכנה מקורית | הורדה |
| fa | نرم‌افزار اصلی | دانلود |
| hi | मूल सॉफ़्टवेयर | डाउनलोड |
| bn | মূল সফটওয়্যার | ডাউনলোড |
| id | Perangkat lunak asli | Unduh |
| ms | Perisian Asal | Muat turun |
| fil | Orihinal na Software | I-download |
| vi | Phần mềm gốc | Tải xuống |
| th | ซอฟต์แวร์ดั้งเดิม | ดาวน์โหลด |
| ja | 純正ソフトウェア | ダウンロード |
| ko | 원본 소프트웨어 | 다운로드 |
| zh-CN | 原厂软件 | 下载 |
| zh-TW | 原廠軟體 | 下載 |
| sv | Originalprogramvara | Ladda ner |
| da | Original software | Download |
| fi | Alkuperäinen ohjelmisto | Lataa |
| no | Original programvare | Last ned |
| cs | Původní software | Stáhnout |
| ro | Software original | Descarcă |

Danish keeps **Download** because that is the verb already in the catalog.
Polish button and safety tone are specified in the Polish guide: informal ty,
imperative buttons, firmware untranslated, theme as motyw, warnings kept as
strong as the English. Do not soften "do not unplug", "charge first", or
"wrong model can make the controls worse" in any language.

Gallery chrome already uses **থিম** (bn), **tema** (ms, id, fil), **テーマ** (ja),
**主题** / **主題** (zh-CN / zh-TW). Match that word. Do not introduce a second
word for the same thing.

On the Y1 skins page, **skin** is the same download as a theme. Polish uses
**skórka**. Other launch catalogs already say skin, kulit, স্কিন, or スキン
in nearby sentences. Keep that existing word.

**Direct Install via USB** is the theme-page action that hands the folder to
the site. Keep USB in English. Polish already uses **Bezpośrednia instalacja
przez USB**. The player's **theme folder** and **theme picker** follow the
catalog's existing word for theme (`Themenordner`, `folder motywów`,
`テーマフォルダー`).

## Tone for the launch languages

Match the voice already in each catalog:

- German: Sie. French: vous. Spanish: tú. Portuguese (Brazil): você.
  Italian: tu. Dutch: je / imperative. Russian and Ukrainian: вы / ви.
  Turkish: siz. Japanese: です/ます. Chinese: 请 / 不要, not a softer maybe.
  Malay: anda. Bengali: আপনি. Filipino: the same kayo / mo mix already in
  `fil.json`.

Right-to-left catalogs (`ar`, `he`, `fa`, and the other `dir: rtl` locales in
`i18n/locales.json`: `bal`, `ckb`, `dv`, `fa-AF`, `iw`, `ms-Arab`, `pa-Arab`,
`ps`, `sd`, `ug`, `ur`, `yi`) keep placeholders and product names in logical
order. Do not reverse a sentence to "fix" display, and do not wrap a name in
extra markup.
