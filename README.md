![Featherweight: white feather logo and wordmark over green feathers](docs/brand/banner.jpg)

# Featherweight for Suraasa

**Turn your Figma designs into small PDFs, with text people can select and links they can click.**

Featherweight is a plugin, which is a small tool that runs inside Figma. We made this version at Suraasa
for our learner handbooks. It works for any document or presentation with a lot of text, and you don't
need to know any code.

### [Download the plugin](https://github.com/les-transformations/featherweight/releases/latest/download/featherweight-suraasa.zip)

First time here? [Set it up](#set-it-up), then [make your first PDF](#make-a-pdf).

## What it does

When Figma makes a PDF, it saves every letter as a small drawing. In a long document, that makes a very
large file. This plugin saves real text with its real fonts instead.

| PgCTL Executive handbook, 41 pages | File size  |
| ---------------------------------- | ---------- |
| Exported from Figma                | 27.5 MB    |
| Exported with this plugin          | **1.7 MB** |

In your PDF:

- Text stays sharp, and people can select, search and copy it.
- Links can be clicked.
- Images are only as large as they need to be.

Your Figma design is never changed.

## Set it up

You do this once on each computer. You need the
[Figma desktop app](https://www.figma.com/downloads/) for Mac or Windows. It doesn't work with Figma in a
web browser.

1. [Download the plugin](https://github.com/les-transformations/featherweight/releases/latest/download/featherweight-suraasa.zip).
   It arrives as a zip file. Open it to get a folder named `featherweight-suraasa`.
2. Move that folder to a place where it can stay, such as Documents. If you move it later, the plugin stops
   working.
3. Open the Figma desktop app, and open any design file.
4. Click the Figma logo in the top left corner, then choose
   **Plugins → Development → Import plugin from manifest…**
5. In the `featherweight-suraasa` folder, pick the file named `manifest.json`.

That's it. You can now find it under **Plugins → Development → Featherweight (Suraasa)**.

### Get the newest version

Download the plugin again and replace the old folder with the new one, in the same place. You don't need to
repeat the other steps.

## Make a PDF

Open your design in Figma and choose **Plugins → Development → Featherweight (Suraasa)**. The plugin takes
you through three steps.

### Step 1: Pages

Choose what goes in the PDF. In Figma, each page or slide you design is called a frame. Every frame becomes
one page of the PDF.

- **Import all** brings in every frame on the Figma page you have open.
- **Add selected** brings in only the frames you have selected in Figma.

Then drag the pages into the right order, and untick any page you want to leave out. A yellow bar tells you
if something needs attention, and the button on it shows you what. When you're ready, click **Next**.

<p>
  <img src="docs/images/1-start.png" width="49%" alt="The first screen, with a button to import all frames and a button to add the selected ones">
  <img src="docs/images/1-pages.png" width="49%" alt="The list of pages. One page is unticked, and a yellow bar says that three pieces of text will be outlined">
</p>

### Step 2: Settings

Choose a quality. If you're not sure, keep **Balanced**.

| Quality      | Choose it when                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------------------ |
| **Sharp**    | People will print the PDF or zoom in                                                                   |
| **Balanced** | People will read it on a screen                                                                        |
| **Smallest** | The PDF is going somewhere that only accepts small files                                               |
| **Target**   | You need a certain size, such as 5 MB. You type it in, and the plugin finds the best quality that fits |

The lines below the quality are optional. In **PDF details** you can change the file name, title and author.

<p>
  <img src="docs/images/2-settings.png" width="49%" alt="The settings, with four quality choices at the top and optional lines below">
  <img src="docs/images/2-pdf-details.png" width="49%" alt="PDF details opened, with fields for file name, title, author, subject and keywords">
</p>

### Step 3: Export

Click **Export** and keep the window open until it's done. Your PDF is then saved, and the plugin shows how
large it is.

<p>
  <img src="docs/images/3-export.png" width="49%" alt="The export in progress, showing page 6 of 9 and a progress bar">
</p>

### Before you share the PDF

- **Look through every page.** Text can look slightly different from Figma.
- **Click every link.** A link can look right on the page and still have a mistake in its address.

## If something goes wrong

Click a line to open it.

<details>
<summary><b>I can't click Export, because a font is missing</b></summary>

<br>

The plugin downloads free Google fonts by itself. It can't do that for other fonts, such as Times New Roman
or a font your company bought. Open **Fonts** in the settings and do one of these:

- **Add the font.** Click **Add font file…** and pick its file, or **Choose font folder…** and pick the
  folder your fonts are in. The file name ends in `.ttf` or `.otf`. On a Mac, Times New Roman is in
  `/System/Library/Fonts/Supplemental`.
- **Continue without it.** Tick **Use outlines for this font**. The text will look right, but it is saved as
  drawings, so the file gets bigger. The plugin forgets this choice when you close it.

If a font file is refused, it may hold all weights in one file, which is called a variable font. Use the
separate file for each weight, such as Regular and Bold. Also check that the font's licence allows you to
put it in documents.

<img src="docs/images/missing-font.png" width="49%" alt="The Fonts setting, saying that Times New Roman is missing, with buttons to add a font file or choose a font folder">

</details>

<details>
<summary><b>The plugin has disappeared or won't open</b></summary>

<br>

The `featherweight-suraasa` folder was probably moved, renamed or deleted. Put it back, or follow
[Set it up](#set-it-up) again.

</details>

<details>
<summary><b>The PDF is still too large</b></summary>

<br>

Choose **Smallest**, or choose **Target** and type the size you need. If a lot of text is saved as drawings,
that also makes the file bigger. The next answer explains why it happens.

</details>

<details>
<summary><b>The plugin says that some text will be outlined</b></summary>

<br>

"Outlined" means that the letters are saved as drawings instead of real text. They look right in the PDF, but
the file gets a little bigger, and some letters may be missing when someone copies the text.

Click **Show them** to see which text it is. Click a line there to find that text in Figma. You can change it,
or export it as it is.

[See which kinds of text this happens to](#text-that-is-still-saved-as-drawings).

</details>

<details>
<summary><b>The export stopped at one page</b></summary>

<br>

The plugin names the page and saves no file, so you never get a PDF with a page missing. Try again. If it
stops at the same page, go back and untick that page.

</details>

<details>
<summary><b>I also have Featherweight from the Figma Community</b></summary>

<br>

You can keep both. The one with **(Suraasa)** in its name is the one described here.

</details>

## Good to know

### Text that is still saved as drawings

This text looks right in the PDF, but some letters may be missing when you copy it. We want to improve this,
and each kind has its own entry in our [to-do list](https://github.com/les-transformations/featherweight/issues).

<details>
<summary><b>See the full list</b></summary>

<br>

| Kind of text                                                                           | To-do                                                                 |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Rotated or flipped text, and text on a curved path                                     | [#1](https://github.com/les-transformations/featherweight/issues/1)   |
| Text with a gradient or image fill, an outline, a shadow or a blur                     | [#2](https://github.com/les-transformations/featherweight/issues/2)   |
| Strikethrough, and underlines with their own style, position, thickness or colour      | [#3](https://github.com/les-transformations/featherweight/issues/3)   |
| Superscript and subscript, which are small raised or lowered letters and numbers       | [#4](https://github.com/les-transformations/featherweight/issues/4)   |
| Text in a mask, with a blend mode, inside a see-through layer, or cut off by its frame | [#5](https://github.com/les-transformations/featherweight/issues/5)   |
| Text that Figma cuts short with "…"                                                    | [#6](https://github.com/les-transformations/featherweight/issues/6)   |
| Gujarati, Kannada, Malayalam, Punjabi and some other scripts with joined letters       | [#7](https://github.com/les-transformations/featherweight/issues/7)   |
| Lists and underlined text in Arabic, Urdu and Hebrew                                   | [#8](https://github.com/les-transformations/featherweight/issues/8)   |
| Emoji, and fonts whose letters have several colours                                    | [#9](https://github.com/les-transformations/featherweight/issues/9)   |
| Text in a font you chose outlines for                                                  | [#10](https://github.com/les-transformations/featherweight/issues/10) |
| Numbered lists whose numbers the plugin can't read for certain                         | [#11](https://github.com/les-transformations/featherweight/issues/11) |

</details>

### Languages and fonts

Besides English and other languages in the same alphabet, these become real text too: Arabic, Urdu, Hebrew,
Hindi, Bengali, Tamil, Telugu and Thai. The plugin itself is always in English.

About 2,000 free Google fonts work without any setup. The plugin never swaps your font for another one. It
compares each font with Figma's own letters, and saves the text as drawings if they don't match. This can
happen with fonts that change shape with their size, such as DM Sans in very small or very large text.

### Your files stay private

The PDF is made on your computer. The plugin only goes online to download free fonts, from
`cdn.jsdelivr.net`. Your documents are never uploaded, and nothing is tracked.

### What we added to the original

This version is based on Featherweight 3.3.0.

<details>
<summary><b>See everything we added</b></summary>

<br>

**Easier to use**

- **Three clear steps.** Pages, Settings, Export. The original has six tabs and exports whatever is selected
  at that moment.
- **Free Google fonts are automatic.** About 2,000 font families are downloaded when you need them. Before,
  it was 60.
- **Missing fonts are never hidden.** The plugin names the font and waits until you add it or choose outlines.
- **PDF details.** The author is "Creatives at Suraasa" and the content creator is "Suraasa". You can change
  the title and author, and add a subject and keywords.
- **English only,** whatever language Figma is set to.

**More real text**

- **Several colours in one text box,** such as a coloured link inside a paragraph.
- **Underlines,** drawn where Figma draws them.
- **Numbered lists** with the same numbers as in Figma. Before, some came out as "1."
- **Arabic, Hebrew, Urdu, Hindi, Bengali, Tamil, Telugu and Thai,** with letters joined as in Figma.
- **Letters that change next to each other,** such as a joined "fi" or the colon in 9:30.
- **Pasted text with a paragraph type that Figma doesn't share with plugins.** The rest of the text box is now
  real text.
- **One problem stays in one text box.** It no longer affects the rest of the page.

**Better PDFs**

- **Links between pages** jump to the right page. Before, they were lost or opened Figma's website.
- **Repeated images are saved once,** so a logo on every page doesn't add up.
- **Some gradients take less space.** One angular or diamond gradient can be more than 1 MB in Figma's own PDF.
- **Small images stay crisp,** such as QR codes.
- **Hidden text stays hidden** when it is cut off by its frame or cut short with "…".
- **Screen readers** can read the text and links in the right order. As in Figma's own PDFs, headings are not
  marked as headings and images have no description.

</details>

## For developers

<details>
<summary><b>Build it and change it</b></summary>

<br>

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

- `npm run ui:preview` shows the plugin's window in a browser, with a stand-in for Figma behind it. The
  pictures on this page were made with it.
- `node tools/google-fonts.mjs` updates the list of Google fonts.
- The suggested author is set in `src/lib/pdfDetails.ts`, and the creator, encoding software and language in
  `src/ui/pdf.ts`. Since macOS 14, Finder's Get Info shows the content creator under Authors as well.
- `package.json` still has the original plugin's Figma ID. Replace it with your own before publishing this
  version anywhere on Figma.
- The notes in `docs/` started in the original project and cover testing and export speed.

</details>

## Credits

Featherweight was created by Wonseok Jang ([coffeequickly](https://github.com/coffeequickly)), who designed and
built the plugin this version is based on. Thank you for making it open source.

- Original project: [github.com/coffeequickly/featherweight](https://github.com/coffeequickly/featherweight)
- Original plugin: [Featherweight on the Figma Community](https://www.figma.com/community/plugin/1672509720278498323/featherweight-compressed-pdf-export-with-real-fonts)
- Licence: [MIT](LICENSE), copyright 2026 coffeequickly. Suraasa's changes use the same licence.

<details>
<summary><b>Tools and fonts it uses</b></summary>

<br>

Built with [pdf-lib](https://github.com/Hopding/pdf-lib), [fontkit](https://github.com/foliojs/fontkit),
[bidi-js](https://github.com/lojjic/bidi-js) and
[create-figma-plugin](https://github.com/yuanqing/create-figma-plugin), all MIT.

The automatic fonts are all free to use and embed, nearly all of them under the SIL Open Font License 1.1. They
come from [Google Fonts](https://github.com/google/fonts),
[Expo Google Fonts](https://github.com/expo/google-fonts), [Inter](https://github.com/rsms/inter),
[Pretendard](https://github.com/orioncactus/pretendard) and
[Spoqa Han Sans Neo](https://github.com/spoqa/spoqa-han-sans).

</details>

This version is maintained by Suraasa. It is not affiliated with or endorsed by the original author, the font
projects or Figma, Inc.
