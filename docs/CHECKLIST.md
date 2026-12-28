# Manual QA

What a person has to check inside Figma, because no automated test can.
Everything else — coordinate math, the SVG parser, font matching, the catalog,
i18n, presets, file names — is covered by `npm test` (and `npm run
verify:catalog` for the real CDN plus a full text-pipeline run against real
fonts).

Work through this before publishing a new version to the Community.
Run `npm run install:local` first (or point Figma at the repo's `manifest.json`
directly), then reopen the plugin and confirm the version under Settings, Advanced
is the build you mean to ship.

## Pages (step 1)

- [ ] Window opens at 440×640; the interface is dark whatever Figma's own theme is set to
- [ ] The plugin opens on "Choose your pages" with **Import all n frames**, whatever is selected.
      **Add n selected frames** follows the selection in Figma within a moment, and is off without one
- [ ] Import all brings in the frames of the open Figma page, also those in sections. Hidden frames, loose
      components and groups stay out, but can be added by selecting them
- [ ] The list does not change when the selection in Figma changes. Switching to another Figma page and
      adding frames there works too, and they come after the first page's
- [ ] Rows show number, picture, name, size and number of images. Pictures arrive a few at a time while
      Figma keeps responding
- [ ] Dragging a row moves it, and the list scrolls along near its top and bottom edge. The same in the
      grid. The sorting then says "Your order", and choosing a sorting puts the pages back
- [ ] Clicking a page shows it in Figma. Arrow keys on the grip move it
- [ ] An unticked page stays in its place, dimmed and without a number; the ones after it move up a number.
      ✕ takes a page off the list, and Import all brings it back
- [ ] Sort by canvas position, name or layer order (the layers panel from top to bottom), each also reversed
- [ ] Deleting a page in Figma takes it off the list. Renaming or changing it updates its row and picture
      within a second, and keeps the order and the ticks
- [ ] A missing font and text that will be outlined each get a bar above Next, with the page numbers. The
      pages have a warning sign that selects those layers in Figma. Unticking the page makes both go away
- [ ] "Fix" opens the settings with the Fonts line open; "Show them" lists the text by reason
- [ ] Figma Slides says "slides" everywhere, and Import all brings in the whole deck in its order

## Settings (step 2)

- [ ] Four presets, then five lines: Fonts, Images, Text and links, PDF details, Advanced. Each says in a few
      words how it is set, and opens in place. They are still open after a visit to another screen
- [ ] Target shows a size field. Typing "0.8" works, an emptied field goes back to the last value, and −/+ go
      in steps of 1 MB (0.5 ↔ 1 at the bottom). The image sliders are off
- [ ] Own values light up no preset, and "Back to Balanced" appears
- [ ] Fonts: a missing font has a yellow box with "Add font file…", "Choose font folder…" and "Use outlines
      for this font". Export stays off until one of them settles it
- [ ] The font list has the most used fonts first, each with its pages, and folds everything after the sixth.
      A font that is only on spaces or empty lines, or only in outlined text, is not in it
- [ ] Clicking a font shows its styles, each with its own file. "Saved fonts" lists what is stored, and
      "Delete all" asks first
- [ ] PDF details: file name and title suggest the document's name, or the page's for a single page. Author
      suggests "Creatives at Suraasa". An emptied field goes back to the suggestion. `pdfinfo` shows
      everything that was typed. Finder's Get Info shows "Suraasa" under Authors, which is a macOS mistake
- [ ] Largest image can't go below Smallest image
- [ ] "Reset all settings" also resets the PDF details and the outlined fonts

## Export (step 3)

- [ ] The window shows the page it is on, a bar that only goes forward, and Cancel, which leads back to the
      settings and saves nothing
- [ ] A page that can't be exported stops the export with its number and name. No file is saved
- [ ] When done: the first page, the file name, size, pages and seconds. Text and Images open to the details;
      clicking a reason selects those layers in Figma
- [ ] "Read the text inside the PDF" lists the real text, which can be selected and copied
- [ ] "Export again" starts right away. "Done" closes the plugin, and the file is still there
- [ ] Target says whether the file fits, and with which image settings

## Language & platform

- [ ] The plugin is in English, whatever the app language
- [ ] On Windows: font paths show `C:\Windows\Fonts` and `%LOCALAPPDATA%\...`,
      and the guidance mentions the file name field (**no ⌘⇧G**)
- [ ] On macOS: `~/Library/Fonts` and `/Library/Fonts`, guidance mentions ⌘⇧G
- [ ] Figma in the browser: export and download still work

`npm run ui:preview` shows the window in a browser with a stand-in for Figma behind it. The options are at the
top of `tools/ui-preview.mjs`.

## Export behaviour

- [ ] The file is called what PDF details says, without a date
- [ ] A message in Figma confirms the save

## Text embedding

- [ ] Latin headings match Figma's width (pair kerning): "Forward Deployed"
      in a kerned font is not wider than the native export
- [ ] A layer with a stylistic set on (e.g. SUIT ss18 arrow) exports that
      alternate glyph; a layer with Kerning turned off in Figma exports unkerned
- [ ] A layer mixing two fonts (an arrow in another font) draws each run in its
      own font
- [ ] Body text with word joiners (U+2060) exports as real text, and a
      line's last word lands where Figma put it (letter-spacing counts joiners)
- [ ] A heading inside a component instance with vertical auto layout (hug)
      and a divider below it exports with the divider still below the heading,
      not on top of it; same for a text inside a group inside an auto-layout
      column
- [ ] An .otf (CFF) font file is accepted by the folder picker and by a per-style
      pick, `pdffonts` shows it as "CID Type 0C" with no "Mismatch" warning from
      `pdftotext`, and the text is selectable
- [ ] A single text node mixing Regular and Bold → only the bold part is bold in
      the PDF, and `pdffonts` lists both weights as embedded subsets
- [ ] A layer with two solid colours and a coloured link mid-sentence exports as
      real text, each part in its own colour, and the link opens from its own words
- [ ] A numbered list that starts at 5, continues in another text box, or has nested levels shows the
      same numbers as Figma
- [ ] `pdfinfo` says `Tagged: yes`, and `pdfinfo -struct-text` lists the text of each page from top to
      bottom, with bold words in place and links marked
- [ ] `pdftotext` output matches the Figma text
- [ ] Underlined text exports as real text with its underline where Figma draws it,
      including the gaps around descenders when Skip ink is on
- [ ] Strikethrough and customised underlines stay as outlines, and the report
      says why
- [ ] A layer with superscript/subscript text (e.g. "1st, 2nd" with Position:
      Superscript) stays as outlines and looks exactly as in Figma; the
      pre-flight Text row and the report both say "superscript/subscript"
- [ ] A bulleted or numbered list exports as real text with the marker where
      Figma drew it (`pdftotext` shows the bullet or number); a right-to-left
      list stays outlined with that reason
- [ ] Text used as a mask, text with Multiply blend, text inside a 50% opacity
      group, and text overflowing a clipping frame all stay as outlines with
      their own reason; text inside a card with a filled drop shadow is still
      embedded
- [ ] A 60% opacity text layer is embedded and the PDF shows it at 60%
- [ ] Inter body text: a line of "1111111111" in Inter Regular 40pt has the same
      width in the PDF as in Figma's own PDF export (`pdftotext -bbox`), and an
      Inter Semi Bold layer is embedded (`pdffonts` shows Inter-SemiBold as
      CID Type 0C), not outlined
- [ ] Baseline snap: in the exported PDF's content stream every `Tm` y of our
      text equals Figma's own PDF export for the same layer (integer baselines,
      e.g. 376 not 376.45) and `npm run compare` reports no vertical shift
- [ ] Settings, Fonts, then Inter: shows "Downloaded for you" and its version, and an uploaded file shows
      its name and the version read from the font
- [ ] Font build check: with a font Figma renders in one build and a *different*
      build uploaded for a family that is not in the catalog (e.g. upload an
      older/newer version of a custom font), the export keeps that font's text
      as outlines and the report says "letter widths differ from Figma by N%";
      a full Pretendard/Inter resume produces no such reason (no false alarms)
- [ ] A link on part of a line whose text mixes a fallback glyph (e.g. "—") has
      its link rectangle exactly under the linked words
- [ ] Cancelling at any point (page loop, Fit-to-Size probing, final pass) saves
      nothing, shows a "Cancelled" toast and returns the panel to idle at once;
      clicking Export again right away runs a fresh export after the previous
      one finishes cleaning up, with no leftover clone on the canvas
- [ ] The result card says the target was missed if the file is bigger than the
      Fit-to-Size target
- [ ] With Wi-Fi turned off after the pre-flight check passed, an export whose
      catalog font can't be fetched at draw time ends with "could not be drawn"
      and saves nothing, instead of a PDF with missing text
- [ ] Clicking a reason on the last screen selects those layers on the canvas
- [ ] Editing a text (characters, font, size) or swapping an image on a page of the list
      refreshes the notices within a second while the order and the ticks are kept

## Fonts & fallback

- [ ] Adding pages with a Google font that is not in the checked list (e.g. Caveat): the settings
      say "Getting fonts… n of m" for a moment, then Export turns on
- [ ] Adding pages with a paid font (e.g. Times New Roman): Export is off, the bar at the bottom names the
      font and the Fonts line is open. Adding the file, or ticking "Use outlines for this font", turns it
      on. Closing and reopening the plugin forgets the tick
- [ ] With the internet off, a Google font says "The download didn’t work" with Try again, and Export is off
- [ ] The stress test file: pages 4, 5 and 7 have real text (`pdffonts -f 4 -l 7`), the links on page 2 jump to
      their pages, the QR code and the tiles are crisp in Preview, and "Cut off here" is cut off
- [ ] A catalog font (e.g. Nanum Gothic) is embedded with no upload needed
- [ ] A catalog font whose style Figma spells differently ("Semi Bold" vs
      "SemiBold", "Regular Italic" vs "Italic", a "… Variable" family) still
      shows as "auto-downloaded"
- [ ] macOS: "Find in a font folder…" on /System/Library/Fonts adds Helvetica
      Neue and Apple SD Gothic Neo from their .ttc collections, and the stored
      entry says "HelveticaNeue.ttc (Bold)"; exporting embeds them (`pdffonts`
      shows Helvetica Neue as CID TrueType, Apple SD Gothic Neo as CID Type 0C)
- [ ] Uploading a .ttc to a slot it doesn't contain (e.g. Helvetica.ttc for
      "Helvetica Neue Bold") says which faces the collection has
- [ ] A Google Fonts download folder holding both the variable file and a
      `static` folder: the scan adds the static weights (not the variable file),
      and a folder with only the variable file reports "only as variable files"
- [ ] An optical-size family whose static files are all suffixed (Inter,
      Merriweather, Newsreader, Fraunces, Bodoni Moda — "Inter 18pt" in the
      name table) is found under the family name Figma shows; with the text at
      14 px the 18pt file is picked, at 40 px the 28pt file
- [ ] "Open Sans" / "Condensed Bold" (variable Open Sans installed) gets
      `OpenSans_Condensed-Bold.ttf`, not the normal-width Bold; with no
      Condensed file in the folder the font is reported as weight missing
- [ ] After looking for font files, a box says how many were added, how many styles are still missing and why:
      the style was not found, only a variable file, unusable, not among these files, or could not be saved
- [ ] Only files the plugin confirmed saving count as added; fill the storage close to 5 MB first and the
      box says how much room is needed and free, with "Try saving again"
- [ ] The box stays until it is closed or the next search starts, also after visiting another screen. It goes
      away by itself when every font was found
- [ ] With the storage nearly full: choose the folder, delete a saved font, then "Try saving again" saves the
      rest without choosing the folder again
- [ ] "Saved fonts, 1.2 of 5 MB" is at the bottom of the Fonts line and opens the list of files
- [ ] Nothing saved is deleted automatically when there is no room left
- [ ] macOS: Helvetica Neue "Medium Italic" and "Thin Italic" from the .ttc are
      stored without a "will export as Medium weight" warning (their italic
      bits are unset in the file; the name decides)
- [ ] A font whose OS/2 fsType is Restricted only is refused, with the reason; Futura Medium (Restricted +
      Preview & Print) and DIN Alternate (Preview & Print) are accepted; Helvetica Neue (Installable) too
- [ ] A restricted font saved by an older version is read again on open and counts as missing, so Export stays
      off until there is another file or its text may be outlined
- [ ] Clicking "Try saving again" twice quickly counts every font once
- [ ] Opening a file whose stored font has no version or embedding data does not
      loop: the Fonts line settles and the font list is not rewritten
      repeatedly (watch the console/Network idle after the panel loads)
- [ ] A font file whose glyph table is broken is skipped as one candidate: the
      scan reads the rest of the folder, counts it under "scan incomplete", and
      if the scan does stop, the result box says why and keeps what was added
- [ ] Memory: scanning /System/Library/Fonts (370 files, 778 MB) with a font that
      is not there finishes in about a second and the plugin stays responsive.
      Node measurement 2026-09-08: reading every file gave peak RSS 1 GB from
      file buffers awaiting GC (heap 21 MB, retained faces 3 MB); with files
      over 32 MB whose names don't match skipped (4 of 370, reported as not
      checked) the peak is 400 MB in 0.6 s. The 64 MB cap is on retained faces,
      not on the peak

## Images

- [ ] A logo well within the frame's budget comes out untouched —
      `pdfimages -list` shows the original dimensions and encoding
- [ ] An oversized screenshot is downscaled; no image exceeds its target
- [ ] Transparent PNGs stay PNG (no black boxes)
- [ ] Advanced: "Trim images to the visible part" is on by default. With a document whose fills are cropped,
      the exported PDF carries piece-sized images (`pdfimages -list`), they sit where Figma draws them, and
      the same export with it off is larger
- [ ] The Images line on the last screen counts trimmed images, and any that could not be trimmed
- [ ] A rotated CROP fill, a FILL at 90°, and a photo with EXIF orientation 6
      all come out in the same place as Figma draws them
- [ ] A cropped or aspect-mismatched fill keeps the density its visible part
      needs — `pdfimages -list` x-ppi for it is no lower than for a plainly
      placed image at the same scale
- [ ] At 2× on an image-heavy deck the file is smaller than the same export
      from the previous release, and the text is byte-identical (same word
      count from `pdftotext`, same font object count from `pdffonts`)
- [ ] At 1× the file is no larger than the previous release's 1× — the Balanced
      preset's floor is 640, and a floor above that silently overrides the scale
      bar for anything placed small

## Fit to Size

Exports a baseline pass, then patches verified image streams directly. Unsupported structures fall
back to the full chosen pass, with up to two retries if the finished file is over target. Budget time.
Watch the progress bar — it must fill in one direction only, never restart at a later pass.

- [ ] A target well above the document's size finishes in one pass and reports
      "already under" — the file is byte-identical to the same export with the
      Balanced preset
- [ ] A reachable target lands **under** it — check `pdfinfo` against the number
      you typed, not just the report line
- [ ] An impossible target (say 0.5MB on an image-heavy deck) reports the floor
      in the warning colour, and the file it produced matches that floor
- [ ] A text-only document with a target below its size reports unreachable
      without burning a second pass
- [ ] Cancelling mid-search still leaves a usable PDF and no `__sheaf_tmp__`
      layers
- [ ] The saved file's size (`pdfinfo`) equals the number on the result card —
      the measured merge is what gets saved, not a fresh one
- [ ] The result card carries one settings line under the verdict: "Auto: scale
      2× · max 4096px · JPEG 92%" (plus "· PNG kept" on the top rung), and no
      prediction or candidate numbers — those live in the plugin console
- [ ] A target the first candidate misses shows "The file came out over the
      target. Re-exporting with the next candidate (1/2)" and saves the retry
- [ ] A mixed JPEG/transparent-PNG document whose partial direct result is over target falls back to
      a full Figma pass and can still reach a target that requires shrinking the PNG
- [ ] An image exported with an unverified RGB ICC profile falls back to the full Figma pass; colours
      match Figma's own export
- [ ] When nothing fits, the card says "could not meet …" with the number of
      re-exports, and the file is still saved
- [ ] Cancelling during a retry pass saves nothing and leaves no `__sheaf_tmp__`

## Document safety

- [ ] After exporting, the Figma document is unchanged (text fills intact)
- [ ] No `__sheaf_tmp__` layers left behind, including after a cancel or an error
- [ ] Cancelling mid-export leaves the document clean

## Inspecting the result

```bash
pdfinfo out.pdf                 # size, pages, producer
pdffonts out.pdf                # embedded subsets (emb=yes, uni=yes)
pdftotext out.pdf - | head -40  # extracted text
pdfimages -list out.pdf         # per-image dimensions and encoding
```

## Extracted text (ATS)

The whole point of embedding real fonts is that a parser reads them. Check the
text, not just the picture — a leftover outline is invisible on screen and only
shows up in extraction.

```bash
pdftotext out.pdf - | head -40    # is every paragraph there exactly once?
pdffonts out.pdf                  # Type 3 count should match the outline count
```

- [ ] No paragraph appears twice — once garbled, once whole. That means glyphs
      were hidden but not removed, and a parser reads both
- [ ] The name/heading line is intact (no doubled or mixed-in letters)
- [ ] "Read the text inside the PDF" matches what `pdftotext` prints
- [ ] With every font embedded, `pdffonts` shows no Type 3 at all
