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

1. Select the frames you want. In Figma Slides, select nothing to export the whole deck.
2. Run the plugin and look at the **Start** tab. It lists anything that needs you, such as a missing
   font.
3. Check the page order in the **Order** tab.
4. Choose an image quality: Sharp, Balanced or Smallest. Choose Target to name a file size instead.
5. Click **Export PDF**. The **Result** tab shows the size, and any text that was not exported with
   real fonts.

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
  number than 1 or has nested levels like "a." and "i.". Before, those could come out as "1.".
- **Screen readers.** PDFs keep the hidden labels that tell a screen reader what to read and in which
  order, links included. Copied text comes out in the right order too. As in Figma's own PDFs, headings
  are not marked as headings and pictures have no description.
- **Suraasa's details on every PDF.** Author is "Creatives at Suraasa", content creator is "Suraasa", and
  encoding software is "Featherweight" with its version. The title is the document name, and the
  language is set to English.
- **English only.** The plugin is in English whatever language Figma is set to.

## Fonts

60 open-licence families are downloaded and embedded automatically, including Inter, Roboto, Open
Sans, Montserrat, Lato and Poppins.

For any other font, open the **Fonts** tab and add its TTF or OTF file once, or pick the folder your
fonts are in. Variable fonts don't work, so use the separate file for each weight. Check that the
font's licence allows embedding in documents.

A font is never swapped for another one. If it can't be embedded, that text stays as a drawing and
looks the same as in Figma.

## What still exports as drawings

These look right in the PDF, but they add to the file size and can't be searched. The Result tab lists
them, and clicking one selects it in Figma.

- Rotated or flipped text, and text on a path
- Text with a gradient or image fill, an outline, a shadow or a blur
- Strikethrough, and underlines with a custom style, position, thickness or colour
- Superscript and subscript
- Text in a mask, with a blend mode, inside a see-through layer, or cut off by its frame
- Text in a font the plugin can't get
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

To try a local build, import the `manifest.json` that `npm run build` creates in this folder.

The author, creator, encoding software and language are set in `src/ui/pdf.ts`.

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
[fontkit](https://github.com/foliojs/fontkit) and
[create-figma-plugin](https://github.com/yuanqing/create-figma-plugin), all MIT.

The automatic fonts are all under the SIL Open Font License 1.1. They come from
[Google Fonts](https://github.com/google/fonts),
[Expo Google Fonts](https://github.com/expo/google-fonts), [Inter](https://github.com/rsms/inter),
[Pretendard](https://github.com/orioncactus/pretendard) and
[Spoqa Han Sans Neo](https://github.com/spoqa/spoqa-han-sans).

This version is maintained by Suraasa. It is not affiliated with or endorsed by the original author,
the font projects or Figma, Inc.
