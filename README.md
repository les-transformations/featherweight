![Featherweight: white feather logo and wordmark over green feathers](docs/brand/banner.jpg)

# Featherweight for Suraasa

A Figma plugin that exports frames and slides as small PDFs with real fonts. We made this version for
our learner handbooks, and it works for any text-heavy document or deck.

This is Suraasa's own version of the open-source plugin Featherweight. It works separately from the
one on the Figma Community: you install it from this page, and updates come from here too.

**[Download the plugin](https://github.com/les-transformations/featherweight/releases/latest/download/featherweight-suraasa.zip)** · [How to add it to Figma](#add-it-to-figma) · [All releases](https://github.com/les-transformations/featherweight/releases)

## Why we use it

Figma's own PDF export turns every letter into a drawing, so long documents become very large and
ordinary compression tools can't do much about it. Featherweight puts the real fonts in the PDF
instead.

| PgCTL Executive handbook, 41 pages | Size    |
| ---------------------------------- | ------- |
| Exported from Figma                | 27.5 MB |
| Exported with this plugin          | 2.9 MB  |

- Text stays sharp, and you can select, search and copy it.
- Links stay clickable.
- Images are reduced to the size they are shown at.
- Your Figma layers are never changed.

## Add it to Figma

You need the Figma desktop app. Each person does this once on their own computer.

1. [Download the zip](https://github.com/les-transformations/featherweight/releases/latest/download/featherweight-suraasa.zip)
   and unzip it.
2. Move the `featherweight-suraasa` folder somewhere permanent, such as Documents. Figma remembers
   where it is, so the plugin stops working if the folder moves.
3. Open any design file in the Figma desktop app.
4. In the menu, choose **Plugins → Development → Import plugin from manifest…**
5. Pick `manifest.json` in the `featherweight-suraasa` folder.

The plugin is now under **Plugins → Development → Featherweight (Suraasa)**.

### Update it

Download the zip again and replace the old folder with the new one, in the same place. You don't need
to import it again.

### If you also have the Community version

You can keep both. For the fixes listed below, run the one named **Featherweight (Suraasa)**.

## Export a PDF

The plugin takes you through three steps.

1. **Pages.** Bring in all frames of the Figma page, or select some and add only those. Drag them into
   order, and untick what shouldn't be in the PDF. The list stays as it is while you click around in
   Figma. Anything that needs attention, such as a missing font, is shown here with its page number.
2. **Settings.** Choose an image quality: Sharp, Balanced or Smallest. Choose Target to name a file size
   instead. Most of the time you can then click **Export**. The lines below are for fonts, images, links,
   PDF details (file name, title, author, subject and keywords) and rarely used settings.
3. **Export.** You see which page it is on and can cancel. When the file is saved, you see its size and
   any text that was not exported with real fonts.

If a page can't be exported, the plugin stops and names it. You never get a PDF with a page missing.

### Before you share it

- Look through every page. Text is redrawn with real fonts and can differ slightly from Figma.
- Click every link. A stray space in a link's address breaks it, and the text on the page can still
  look right.

## What this version adds

Based on Featherweight 3.3.0. Before these changes, the first three kinds of text box were exported as
drawings, which made the file bigger.

- **Several colours in one text box.** A heading and body text in different colours, or a coloured
  link inside a paragraph, now export as real text.
- **Underlines.** Standard underlines are drawn where Figma draws them, including the gaps around
  letters like "p" and "g".
- **Unusual paragraph types.** Pasted text can contain a paragraph type that Figma does not share with
  plugins. The rest of the text box no longer suffers for it.
- **List numbers.** Numbered lists show the same number as in Figma, also when a list starts at another
  number than 1 or has nested levels like "a." and "i.". Before, those could come out as "1.". The
  numbers are spaced as in Figma, so 9, 10 and 11 line up.
- **Arabic, Hebrew, Urdu, Hindi, Bengali, Tamil, Telugu and Thai.** These export as real text, with
  letters joined and marks placed as in Figma. Every text box is compared with Figma's own shapes first,
  and stays a drawing if it would look different. Copied Arabic, Urdu and Hebrew keep every letter and
  mark in its place, which PDFs often get wrong.
- **Repeated pictures are stored once.** A logo or background that is on every page no longer adds to the
  file size each time.
- **Small gradients.** Angular and diamond gradients are compressed, which Figma doesn't do. A single one
  can be more than a megabyte in Figma's own PDFs.
- **Letters that depend on their neighbours.** The colon in 9:30, the x in 10x20, joined letters such as
  "fi" and small caps look the same as in Figma, and you can still search for them and copy them.
- **Screen readers.** PDFs keep the hidden labels that tell a screen reader what to read and in which
  order, links included. Copied text comes out in the right order too. As in Figma's own PDFs, headings
  are not marked as headings and pictures have no description.
- **Every free Google font.** Any Google font on your pages is downloaded as soon as you add them, about
  2,000 families in all. Before, it was 60.
- **No silent outlines.** When a paid or custom font is missing, the plugin names it and Export stays off
  until you add its file or choose outlines for that font. A font that only sits on a space or an empty line
  is ignored.
- **Links between pages.** A link to another page of the same export jumps there. Before, it was lost or
  opened Figma's website.
- **Crisp small pictures.** QR codes, pixel art and other tiny pictures keep sharp edges when shown large.
- **Hidden text stays hidden.** Text cut off by its frame, or cut short with "…", looks the same as in Figma.
- **One problem, one text box.** A text box that can't become real text no longer takes the rest of the
  page with it.
- **Three clear steps.** Pages, Settings, Export. The original has six tabs and exports whatever is selected
  at that moment.
- **Suraasa's details on every PDF.** Author is "Creatives at Suraasa", content creator is "Suraasa", and
  encoding software is "Featherweight" with its version. The title is the document name, and the
  language is set to English. You can change the title and author, and add a subject and keywords.
- **English only.** The plugin is in English whatever language Figma is set to.

## Fonts

**Free Google fonts** are downloaded for you, along with Inter and Pretendard. There is nothing to set up.
Text in Arabic, Urdu, Hebrew, Hindi, Bengali, Tamil, Telugu and Thai becomes real text too, when the font
has those letters.

**Any other font**, such as Times New Roman, needs its file once. Figma doesn't give font files to plugins.
Until the plugin has it, Export stays off. Under **Fonts** in the settings you can:

- add its TTF or OTF file, or pick the folder your fonts are in. On a Mac, Times New Roman is in
  `/System/Library/Fonts/Supplemental`
- or tick **Use outlines for this font**. The text then goes into the PDF as a drawing. This choice lasts
  until you close the plugin

Variable font files don't work, so use the separate file for each weight. Check that the font's licence
allows embedding in documents.

A font is never swapped for another one. The plugin also compares the letters of each font file with the
ones Figma draws, and keeps the text as a drawing when they differ. This can happen with fonts that change
shape with their size, such as DM Sans in very small or large text.

## What still exports as drawings

These look right in the PDF, but they add to the file size. You can still search for most of this text,
because Figma adds a hidden copy of it, but some letters may be missing when you copy it. The Pages step
shows it before you export, and clicking a line selects the text in Figma.

- Rotated or flipped text, and text on a path
- Text with a gradient or image fill, an outline, a shadow or a blur
- Strikethrough, and underlines with a custom style, position, thickness or colour
- Superscript and subscript
- Text in a mask, with a blend mode, inside a see-through layer, or cut off by its frame
- Text cut short with "…"
- Joined scripts not named above, such as Gujarati, Kannada, Malayalam and Punjabi
- Lists and underlined text in right-to-left scripts
- Emoji, and fonts whose letters have several colours
- Text in a font you chose outlines for
- Numbered lists whose numbers the plugin can't read for certain

## Privacy

Exports are made on your computer. The plugin goes online only to download open-licence fonts from
`cdn.jsdelivr.net`. Your documents are not uploaded, and nothing is tracked.

## For developers

You need Node 22.12 or newer.

```
npm ci
npm run dev       # rebuild on every change
npm test          # unit tests
npm run lint      # eslint and prettier
npm run build     # production build
npm run package   # after a build: make the release zip in dist/
```

`node tools/google-fonts.mjs` updates the list of Google fonts.

To try a local build, import the `manifest.json` that `npm run build` creates in this folder.

`npm run ui:preview` shows the plugin's window in a browser, with a stand-in for Figma behind it.

The suggested author is set in `src/lib/pdfDetails.ts`, and the creator, encoding software and language in
`src/ui/pdf.ts`. Since macOS 14, Finder's Get Info shows the content creator under Authors as well.

`package.json` still has the original plugin's Figma ID. Replace it with your own before publishing
this version anywhere on Figma.

The notes in `docs/` come from the original project and cover testing and export speed.

## Credits

Featherweight was created by Wonseok Jang ([coffeequickly](https://github.com/coffeequickly)), who
designed and built the plugin this version is based on. Thank you for making it open source.

- Original project: [github.com/coffeequickly/featherweight](https://github.com/coffeequickly/featherweight)
- Original plugin: [Featherweight on the Figma Community](https://www.figma.com/community/plugin/1672509720278498323/featherweight-compressed-pdf-export-with-real-fonts)
- Licence: [MIT](LICENSE), copyright 2026 coffeequickly. Suraasa's changes use the same licence.

Built with [pdf-lib](https://github.com/Hopding/pdf-lib),
[fontkit](https://github.com/foliojs/fontkit),
[bidi-js](https://github.com/lojjic/bidi-js) and
[create-figma-plugin](https://github.com/yuanqing/create-figma-plugin), all MIT.

The automatic fonts are all free to use and embed, nearly all of them under the SIL Open Font License 1.1.
They come from
[Google Fonts](https://github.com/google/fonts),
[Expo Google Fonts](https://github.com/expo/google-fonts), [Inter](https://github.com/rsms/inter),
[Pretendard](https://github.com/orioncactus/pretendard) and
[Spoqa Han Sans Neo](https://github.com/spoqa/spoqa-han-sans).

This version is maintained by Suraasa. It is not affiliated with or endorsed by the original author,
the font projects or Figma, Inc.
