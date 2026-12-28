// Every sentence people see. No Figma or DOM here.

type Params = Record<string, string | number>
type Message = string | ((params: Params) => string)

const n = (count: number, one: string, other: string): string =>
  `${count} ${count === 1 ? one : other}`

const MESSAGES = {
  'app.sortPosition': 'Canvas position',
  'app.sortName': 'Name',
  'app.sortLayer': 'Layer order',
  'app.sortManual': 'Custom',
  'app.sortLabel': 'Sort by',
  'app.sortFlip': 'Reverse the order',
  'app.sortReset': 'Undo custom order',
  'app.pageCount': (p) => n(Number(p.count), 'page', 'pages'),
  'app.excludedTitle': (p) => `${n(Number(p.count), 'page', 'pages')} left out`,
  'app.restore': 'Restore',
  'app.preparing': 'Preparing…',
  'app.cancel': 'Cancel',
  'app.export': (p) =>
    Number(p.count) > 0 ? `Export PDF (${n(Number(p.count), 'page', 'pages')})` : 'Export PDF',
  'app.retry': 'Try again',
  'tab.start': 'Start',
  'tab.order': 'Order',
  'tab.fonts': 'Fonts',
  'tab.images': 'Images',
  'tab.options': 'Options',
  'tab.result': 'Result',
  'tab.needsAttention': '{label}, needs attention',

  'result.notYet': 'Nothing exported yet',
  'result.notYetHint':
    'After exporting, this tab shows the file size, which fonts were embedded, and the text embedded in the PDF.',

  'screen.back': 'Back',
  'screen.text': 'Outlined text',
  'screen.preview': 'Embedded text',
  'settings.reset': 'Reset all settings',
  'fonts.none': 'No fonts used in this document',
  'unit.frame': 'frame',
  'unit.frames': 'frames',
  'unit.slide': 'slide',
  'unit.slides': 'slides',
  'app.promise': 'Optimizes images in the selected {units} and embeds fonts for supported text.',

  'start.sectionStatus': 'Needs attention',
  'start.fontsIncluded': (p) => `${n(Number(p.count), 'font', 'fonts')} embedded`,

  'start.textOffHead': 'All text is exported as outlines',
  'start.textOffDetail': 'The Fonts tab has no effect. Turn this off on the Options tab.',
  'start.stopHead': (p) => `Export is off: ${n(Number(p.count), 'font is', 'fonts are')} missing`,
  'start.outlinedHead': (p) =>
    `Text in ${n(Number(p.count), 'font', 'fonts')} will be outlined, as you chose`,
  'start.fontsDetail': (p) => `${p.first}${Number(p.rest) > 0 ? ` and ${p.rest} more` : ''}`,
  'start.structuralHead': (p) =>
    `${n(Number(p.count), 'text layer', 'text layers')} stay outlined even with the font embedded`,
  'start.goOutline': 'See why',

  'start.pagesTitle': 'Pages to export',
  'start.pagesMore': (p) => `and ${n(Number(p.count), 'more page', 'more pages')}`,
  'preflight.frames': (p) => `${n(Number(p.count), String(p.unit), String(p.units))} · ${p.size}`,
  'preflight.framesMixed': 'mixed sizes',
  'preflight.imagesShrink': (p) => `${p.shrink} of ${p.total} images downscaled`,
  'preflight.imagesAllKept': (p) => `${n(Number(p.total), 'image', 'images')} unchanged`,
  'preflight.moreReasons': (p) => ` · ${p.count} more`,
  'app.errorGuide': 'If it keeps failing, try exporting fewer frames at once.',
  'app.crashed': 'Something went wrong. Close and reopen the plugin.',
  'app.restoreAll': 'Restore all',

  'frames.empty': 'Select frames on the canvas to export',
  'frames.emptySlides': 'This deck has no slides yet',
  'frames.emptyHint': 'Select one or more frames, or a section holding them.',
  'frames.move': 'Drag to reorder',
  'frames.moveFor': 'Reorder {name}. Use arrow keys to move it.',
  'frames.exclude': 'Leave out',
  'frames.excludeFor': 'Leave {name} out',
  'frames.focus': 'Click to show it on the canvas. Drag to reorder.',
  'frames.meta': (p) =>
    `${p.width}×${p.height} · ${n(Number(p.images), 'image', 'images')} · ${n(Number(p.texts), 'text', 'texts')}`,

  'presets.sharp': 'Sharp',
  'presets.balanced': 'Balanced',
  'presets.small': 'Smallest',
  'presets.fit': 'Target',
  'presets.tagSharp': 'Print & zoom',
  'presets.tagBalanced': 'Default',
  'presets.tagSmall': 'Upload limits',
  'presets.tagFit': 'Set a size',
  'presets.reset': 'Back to Balanced',
  'presets.custom': 'Custom',
  'presets.resetTip': 'You set the numbers yourself. This returns to the Balanced preset.',
  'images.fitHelp':
    'Automatically finds the best image quality that fits the target. Quality never drops below the minimum. If the target cannot be reached, the smallest possible file is exported and you’ll be notified. This usually takes about twice as long.',
  'fit.label': 'File size',
  'fit.under': 'MB or less',
  'chip.auto': 'auto',
  'chip.autoTip': 'Chosen automatically to fit the target size',
  'images.multiplier': 'Scale',
  'images.sectionQuality': 'Quality',
  'images.qualitySays': (p) =>
    Number(p.quality) >= 0.9
      ? 'JPEG quality. Above 90% the difference is hard to see, and the file grows fast.'
      : Number(p.quality) <= 0.7
        ? 'JPEG quality. Below 70% flat areas start to band.'
        : 'JPEG quality. 80% is a safe middle for screen and print.',
  'presets.detailSharp': 'keeps the most pixels, for print or zooming in',
  'presets.detailBalanced': 'enough for a PDF read on screen',
  'presets.detailSmall': 'for strict upload limits',
  'presets.detailFit': 'you name the size, it finds the quality',
  'images.quality': 'Quality',
  'images.reencode': 'Convert opaque PNGs to JPEG',
  'images.reencodeSays':
    'PNG keeps every pixel, so a photo saved as PNG can be several times larger than the same image as JPEG. Images with transparency are left as PNG.',
  'settings.sectionText': 'Text',
  'settings.outlineAll': 'Export all text as outlines',
  'settings.keepLinks': 'Keep hyperlinks',
  'settings.keepLinksSays': 'Hyperlinks in text remain clickable in the PDF.',
  'settings.glyphFallback': 'Draw missing characters with a fallback font',
  'settings.glyphFallbackSays':
    'Only those characters are replaced, from Inter first, then Pretendard. When off, the whole layer is outlined instead.',
  'settings.sectionImages': 'Images',
  'settings.cropToVisible': 'Trim pictures to the visible area',
  'settings.cropToVisibleSays':
    'When only part of an image is visible, Featherweight stores just that area if every placement stays equally sharp and the PDF becomes smaller. When off, the full image is downscaled.',
  'settings.outlineAllSays':
    'Converts all text to outlines. Search and copy may be limited, and text may not be recognized by an ATS.',
  'images.sectionResolution': 'Image size',
  'images.zoomSays': (p) =>
    `Stays sharp zoomed to ${Number(p.multiplier) * 100}%, or ${Math.round(Number(p.multiplier) * 72)} DPI in print.`,
  'images.cappedSays': (p) =>
    `${n(Number(p.count), 'image hits', 'images hit')} the ${p.maxEdge}px maximum and are exported smaller than the chosen scale. Raise Largest to give them room.`,
  'images.boundLargest': 'Largest',
  'images.boundSmallest': 'Smallest',
  'images.boundScale': 'Scale',
  'images.advanced': 'Advanced',
  'images.boundSummary': '{max}px max · {min}px min · {scale}×',
  'presets.customTip': 'Values differ from every preset. Pick one to go back.',
  'images.repCut': '{original} → {target}px',
  'images.repKept': '{original}px, unchanged',
  'images.mixedFrames': 'Frames vary in size; the largest, {size}pt, is used for the calculation.',
  'images.cutSays': (p) =>
    `${p.shrink} of ${n(Number(p.total), 'image', 'images')} will be downscaled — ${p.percent}% fewer pixels.`,
  'images.cropOn': (p) =>
    `Visible-area trimming is on — applies to ${n(Number(p.count), 'partly visible image', 'partly visible images')}.`,
  'images.cropOff': (p) =>
    `Visible-area trimming is off — ${n(Number(p.count), 'partly visible image is', 'partly visible images are')} stored in full.`,
  'images.cropOnNone': 'Trim pictures to the visible area: on — no images are partly visible.',
  'images.cropOffNone': 'Trim pictures to the visible area: off — no images are partly visible.',
  'images.cropGo': 'Options ›',
  'images.cutNone': (p) =>
    `${n(Number(p.total), 'image is', 'images are')} already within this range.`,
  'images.cutMeasuring': (p) => `Reading the size of ${n(Number(p.total), 'image', 'images')}.`,
  'images.sectionList': 'Images in this document',
  'images.listCount': (p) =>
    `${p.shrink} of ${n(Number(p.total), 'image', 'images')} will be downscaled`,
  'images.listKept': 'unchanged',
  'images.listFind': 'Show this layer on the canvas',
  'images.headUsed': 'Visible area',
  'images.headFrom': 'Original',
  'images.headTo': 'Stored',
  'images.headCut': 'Trimmed',
  'images.listCut': '{percent}%',
  'images.listWhole': 'none',
  'images.clippedSays': (p) =>
    (Number(p.count) === 1
      ? `One image extends past the frame, so only ${p.percent}% of it is shown.`
      : `${p.count} images extend past the frame; as little as ${p.percent}% of one is shown.`) +
    ' The part outside the frame still takes up pixels in the PDF, because the whole image is scaled rather than trimmed. Cropping it in Figma lets just the visible area be stored, so the PDF gets smaller.',
  'images.listUnsized': 'reading size',
  'images.listMore': (p) => `and ${n(Number(p.count), 'more image', 'more images')}`,
  'images.listNone': 'No images in this document',
  'images.fitLocked':
    'Target size mode sets the image size and quality. Pick another preset above to set them yourself.',

  'settings.sectionCareful': 'Use with care',
  'settings.outlineAllEffect':
    'The Fonts tab has no effect while this is on. All text is exported as outlines.',

  'fonts.help':
    'Figma does not provide installed font files to plugins. Free Google fonts are downloaded by themselves. For any other font, select the font file here, or switch on outlines for it. Selected files stay on this computer.',
  'fonts.detailCatalog': 'Free Google font',
  'fonts.detailUploaded': 'Saved · {size}',
  'fonts.whyFile': 'Why is a font file required?',
  'fonts.rowNoFile': 'Font file required',
  'fonts.rowNoRoom': 'Insufficient storage',
  'fonts.delete': 'Delete',
  'fonts.deleteFor': 'Delete the saved copy of {font}',
  'fonts.scanBoxClose': 'Close the scan result',
  'fonts.scanBoxTitle': 'Folder scan:',
  'fonts.scanBoxSaved': '{count} saved',
  'fonts.scanBoxNoRoom': (p) => `${n(Number(p.count), 'font needs', 'fonts need')} more storage`,
  'fonts.scanBoxUnsaved': '{count} failed to save',
  'fonts.scanBoxNotFound': (p) => `${n(Number(p.count), 'font needs', 'fonts need')} a file`,
  'fonts.scanBoxStorage':
    'Storage needed: {need}. Available: {free}. Delete saved font files to free up space, then retry saving.',
  'fonts.scanBoxRetryAll': 'Retry saving ({count})',
  'fonts.detailBuild': ' · v{build}',
  'fonts.detailVersion': ' · file v{version}',
  'fonts.scanFolder': 'Choose font folder…',
  'fonts.scanHint': 'Select the folder, not the files inside it. Greyed-out files are normal.',
  'fonts.scanning': 'Reading fonts… {current}/{total}',
  'fonts.scanResult': (p) => `Added ${n(Number(p.found), 'font', 'fonts')}`,
  'fonts.scanRest': (p) => `${p.count} not in this folder`,
  'fonts.scanAlternatives': (p) =>
    `${n(Number(p.count), 'font had', 'fonts had')} multiple matching files. Styles, supported characters and versions were compared to select a file.`,
  'fonts.scanSaveFailed': (p) =>
    `Could not save ${n(Number(p.count), 'font', 'fonts')}. Details: ${p.error}`,
  'fonts.scanStyleMissing': (p) =>
    `The required style was not found for ${n(Number(p.count), 'font', 'fonts')}.`,
  'fonts.scanVariableOnly': (p) =>
    `Only variable files were found for ${n(Number(p.count), 'font', 'fonts')}. Select static font files.`,
  'fonts.scanRestricted': (p) =>
    `The files found for ${n(Number(p.count), 'font', 'fonts')} restrict embedding.`,
  'fonts.scanUnusable': (p) =>
    `No usable files were found for ${n(Number(p.count), 'font', 'fonts')}.`,
  'fonts.scanUnchecked': (p) =>
    `The scan is incomplete for ${n(Number(p.count), 'font', 'fonts')}.`,
  'fonts.scanIncomplete': 'Scan incomplete: {detail}',
  'fonts.scanUnreadable': (p) => `Could not read ${n(Number(p.count), 'file', 'files')}.`,
  'fonts.scanBrokenFaces': (p) =>
    `Could not read ${n(Number(p.count), 'font style', 'font styles')} in collections.`,
  'fonts.scanCapFiles': (p) =>
    `${n(Number(p.count), 'file was', 'files were')} not checked because the scan limit was reached.`,
  'fonts.scanCapMemory':
    'The scan stopped at the memory limit. Select a smaller folder or add the remaining font files individually.',
  'fonts.saveNoReply': 'No response was received for the save request.',
  'fonts.scanFailed': 'The font scan stopped. Files already saved have been kept. Details: {error}',
  'fonts.parseError':
    'Could not read {file} as a font. Check the file or select another TTF, OTF, TTC or OTC font file.',
  'fonts.storageFull':
    'There is not enough storage for this file ({size}). Review your saved fonts and delete files you no longer need.',
  'fonts.sectionThisFile': 'Fonts in this document',
  'fonts.familyCount': (p) => `${n(Number(p.count), 'style', 'styles')}`,
  'fonts.familyMissing': (p) => `${p.count} missing`,
  'fonts.familyStored': 'Saved · {size}',
  'fonts.familyCatalog': 'Downloaded for you',
  'fonts.familyMixed': 'Mixed sources',
  'fonts.stylesMore': (p) => `and ${n(Number(p.count), 'more style', 'more styles')}`,
  'stops.head': (p) =>
    `Export is off until ${Number(p.count) === 1 ? 'this font is' : 'these fonts are'} sorted`,
  'stops.detail': 'Add the font file, or switch on outlines for the font.',
  'stops.missing': 'Not a free Google font, so the plugin can’t download it.',
  'stops.style': 'A Google font, but Google has no separate file for this style to download.',
  'stops.unusable': 'The font file you added can’t be used for this style.',
  'stops.failed': 'A free Google font, but the download failed. Check your internet connection.',
  'stops.off': 'Missing',
  'stops.outlined': 'Outlines',
  'stops.outline': 'Use outlines for this font',
  'stops.addFile': 'Add font file…',
  'hold.fonts': (p) => `Missing font: ${p.first}${Number(p.rest) > 0 ? ` and ${p.rest} more` : ''}`,
  'hold.fix': 'Fix in Fonts',
  'hold.downloads': (p) => `Getting fonts… ${p.ready} of ${p.total}`,
  'family.usedBy': (p) =>
    `Used by ${n(Number(p.count), 'text layer', 'text layers')} in this document`,
  'family.willOutline': 'Without a font file this text can only be exported as outlines.',
  'family.catalogSource': 'The plugin downloads it from the internet (jsDelivr).',
  'family.pickFile': 'Select font file…',
  'family.replaceFile': 'Select a different file…',
  'family.ownFile': 'Use my own file…',
  'family.deleteStored': 'Delete saved copy',
  'family.header': (p) => `${n(Number(p.count), 'style', 'styles')} in this document`,

  'screen.storage': 'Manage font storage',
  'fonts.storageManage': 'Manage storage',
  'fonts.storageUnused': (p) => `${n(Number(p.count), 'font', 'fonts')} not used here · ${p.size}`,

  'storage.inUse': 'Used in this document',
  'storage.unused': 'Not used in this document',
  'storage.empty': 'No font files are saved in the plugin yet.',
  'storage.listTitle': 'Saved fonts',
  'storage.clear': 'Delete all',
  'storage.clearAsk': (p) =>
    `This deletes all ${p.count} saved font files, including the ones this document uses.`,
  'storage.clearGo': 'Delete all',

  'fonts.storageSection': 'Font storage',
  'fonts.storageUsage': 'Storage {used} of {limit}',
  'fonts.storedAllInUse': 'Every saved font is used by this document.',
  'fonts.storedNone': 'No saved fonts',
  'progress.prepare': 'Preparing…',
  'progress.page': 'Exporting page {page}/{pages}',
  'progress.pageImages': (p) =>
    Number(p.total) > 1
      ? `Page ${p.page}/${p.pages} · optimizing images ${p.current}/${p.total}`
      : `Page ${p.page}/${p.pages} · optimizing image`,
  'progress.measure': 'Measuring the baseline file…',
  'progress.probe': 'Looking for the best quality that fits ({current}/{total})',
  'progress.retry':
    'The file came out over the target. Re-exporting with the next candidate ({current}/{total})',
  'progress.refine': 'Re-exporting at the chosen quality',
  'progress.renderRetry': 'An image was missing from the PDF. Waiting for Figma and retrying once…',
  'export.cancelled': 'Cancelled.',
  'export.imagesMissing':
    'Figma omitted processed images from the PDF twice. The PDF was not saved. Please try again.',
  'export.textLost':
    '{count} text layers passed the check but could not be drawn ({reason}). The PDF was not saved. Please try again.',
  'export.nothing': 'No pages could be exported. See the reasons below.',
  'result.meta': (p) => `${p.size} · ${n(Number(p.pages), 'page', 'pages')} · ${p.seconds}s`,
  'result.sectionText': 'Text',
  'result.sectionImages': 'Images',
  'result.sectionExtracted': 'Embedded text',
  'result.seeAll': 'See all',
  'result.textFoldOk': (p) => `${n(Number(p.count), 'layer', 'layers')}, all embedded`,
  'result.textFoldWarn': (p) => `${p.total} · ${p.count} outlined`,
  'result.firstPage': 'First page of the exported PDF',
  'result.embedded': (p) => `${p.count} embedded with fonts`,
  'result.outlined': (p) => `${p.count} drawn as outlines`,
  'result.imagesAside': (p) => `${p.count} of ${p.total} downscaled`,
  'result.imagesNone': 'No images',
  'result.imagesShrunk': (p) => `${n(Number(p.count), 'image', 'images')} downscaled`,
  'result.imagesKept': (p) => `${n(Number(p.count), 'image', 'images')} exported unchanged`,
  'result.imagesCropped': (p) =>
    `${n(Number(p.count), 'image', 'images')} trimmed to the visible area only`,
  'result.imagesRecovered': (p) =>
    `${n(Number(p.count), 'image was', 'images were')} downscaled in full instead, not trimmed`,
  'result.imageShare': 'Images in the PDF: {size}, {percent}% of the file',
  'result.imagesWarned': (p) => `${n(Number(p.count), 'image', 'images')} had trouble`,
  'result.failed': 'The last export failed',
  'result.countUnit': (p) => `${p.count}`,
  'result.copy': 'Copy all',
  'result.copied': 'Copied',
  'report.saved': '{file} · {size} saved',
  'report.clickHint': 'Click a reason to select those layers on the canvas',
  'report.substituted': (p) =>
    `${n(Number(p.count), 'character', 'characters')} missing from the font (${p.chars}): drawn with ${p.family}`,
  'char.thinSpace': 'thin space',
  'char.narrowNbsp': 'narrow no-break space',
  'char.nbsp': 'no-break space',
  'report.skipped': 'Skipped {name}: {reason}',
  'report.leak':
    'Some invisible leftovers stayed in the file. The text may be read twice. Please report this so it can be fixed.',
  'preview.empty':
    'There is no embedded text to display. Export a PDF with supported text to view it here.',
  'preview.help':
    '{lines} lines were embedded with fonts. Outlined text is not listed. This is not text extracted from the saved PDF.',
  'text.help':
    'These text layers will remain outlined to preserve their appearance. Select a reason to locate the affected layers, then review the font files or layer settings.',
  'text.none': 'Nothing will be outlined.',
  'report.fitOk': 'Fits {target}. This is the best quality that stays under it.',
  'report.fitAlready': 'Already under {target}. It was kept at the best quality that fits.',
  'report.fitOver':
    'The exported file is {actual}, larger than the target {target}. Try a lower target or the Smallest preset.',
  'report.fitProfile': (p) =>
    `Auto: scale ${p.scale}× · max ${p.max}px · JPEG ${p.quality}%${p.png === 'yes' ? ' · PNG kept' : ''}`,
  'report.fitMissed': (p) =>
    `Target ${p.target}: could not meet it this time. Re-exported ${n(Number(p.count), 'more time', 'more times')} and the file is ${p.actual}. Try a lower target or the Smallest preset.`,
  'report.fitUnreachable':
    "Couldn't reach {target}. This document can't go below about {floor} without dropping past the quality floor.",

  'main.cancelled': 'Cancelled',
  'main.exportFinished': 'Export finished',
  'main.orphanCleaned': (p) =>
    `Cleaned up ${n(Number(p.count), 'orphaned font blob', 'orphaned font blobs')}.`,
  'main.leftoverCleaned': (p) =>
    `Removed ${n(Number(p.count), 'temporary layer', 'temporary layers')} left by a previous run.`,
  'main.fontSaved': '{family} {style} saved',
  'main.fontSaveFailed': 'Could not save the font file. Details: {error}',
  'main.fontsCleared': 'All saved font files were deleted.',
  'main.fontDeleteFailed': 'Could not delete the saved font file. Details: {error}',

  'reject.hidden': 'Hidden layer',
  'reject.empty': 'Empty text layer',
  'reject.rotated': 'Rotated or flipped text',
  'reject.noFill': 'No fill',
  'reject.nonSolidFill': 'Gradient or image fill',
  'reject.stroked': 'Stroke on the text',
  'reject.effects': 'Shadow or blur effect',
  'reject.decorated': 'Strikethrough or custom underline',
  'font.metricsDiffer':
    'Text width for {family} {style} differs from Figma by {percent}%. The text will remain outlined to preserve its appearance.',
  'reject.mask': 'Mask applied to the text or its group',
  'reject.blend': 'Non-default blend mode',
  'reject.translucent': 'Parent layer opacity below 100%',
  'reject.parentEffects': 'Parent layer has a blur or a shadow without a fill',
  'reject.clipped': 'Text cut off by its frame',
  'reject.cutShort': 'Text cut short with “…”',
  'reject.outlineChosen': 'You chose outlines for {family}',
  'reject.failed': 'Text that could not be turned into real text',
  'font.looksDifferent':
    'The font file for {family} {style} does not draw the letters the way Figma does',
  'reject.superscript': 'Superscript or subscript is not supported',
  'reject.list': 'Lists in right-to-left scripts keep their outlines',
  'reject.shapeDiffers':
    'Joined letters that would look different from Figma with the font file available',
  'reject.listNumber': 'List numbers that could not be read from Figma',
  'reject.paragraphType': 'List or paragraph type that Figma does not report to plugins',
  'reject.noBounds': 'Text bounds could not be determined',
  'reject.missingFont': 'Font file required: {family} {style}',
  'reject.svgEmpty': 'No text data found in the exported SVG',

  'font.needUpload': 'Font file required: {family} {style}',
  'font.loadFailed': (p) =>
    `Could not load the font file for {family} {style}.{why}`
      .replace('{family}', String(p.family))
      .replace('{style}', String(p.style))
      .replace('{why}', p.why === '' ? '' : ` (${p.why})`),
  'font.readFailed': 'Could not read the font file for {family} {style}.',
  'font.embedFailed': 'Could not embed {family} {style} in the PDF. Details: {error}',
  'font.missingGlyphs': (p) =>
    `${n(Number(p.count), 'character', 'characters')} missing from the font: ${p.sample}`,
  'font.styleMissing':
    'Could not find a font file for {family} {style}. Available styles: {styles}',
  'font.noFile': 'No font file for {family} {style}',
  'fontFile.variable':
    'Variable font files are not supported. Select a static font file for the required style. These files are often in the font download’s static folder.',
  'fontFile.noOutlines':
    'This file has no supported glyph outlines. Select another TTF or OTF font file.',
  'fontFile.restricted':
    'This font file restricts document embedding. Select a font file that permits embedding.',
  'fontFile.bitmapOnly':
    'This font file permits bitmap embedding only, which is not supported. Select another font file.',
  'fontFile.colour':
    'The letters of this font have several colors, which real text in a PDF can’t have.',
  'fonts.fileVariable':
    'Variable font files are not supported. Replace this file with a static font file for {slotStyle}.',
  'fonts.fileVariableAs':
    'This variable font defaults to {fileStyle}. Select a static font file for {slotStyle}.',
  'fonts.fileUnusable': 'This file cannot be embedded. Select another font file for {slotStyle}.',
  'fonts.fileRestricted':
    'Embedding is restricted for this font file ({slotStyle}). The text will remain outlined. Select a file with supported embedding permissions.',
  'fonts.fileMismatch':
    'The selected file uses {fileStyle}, but the text requires {slotStyle}. Select a font file for {slotStyle}.',
  'fontFile.weightMismatch':
    'The selected file uses {fileStyle}, which differs from the requested style, {slotStyle}.',
  'font.ttc': 'This is a font collection (TTC). Select it in Fonts to find the required style.',
  'font.ttcNoFace': 'This collection does not contain {family} {style}. Available styles: {faces}',

  'exporter.nodeGone': 'The layer could not be found. It may have been deleted.',
  'exporter.badType': 'This layer type cannot be exported: {type}',
  'image.warn': 'Image {hash}: {detail}',
  'image.missing': 'Could not find the original image ({hash}).',
  'image.replaceFailed': 'Could not replace image {hash}. Details: {error}',
  'resize.noContext': 'Could not initialize image processing.',
  'pdf.toPage': 'Go to page {page}',
  'pdf.noParts': 'No PDF pages are available to combine.',
  'reason.raw': '{message}',
  'bridge.timeout':
    'The plugin interface did not respond within {seconds} seconds. Request ID: {reqId}',
  'timeout.notFinished': '{label} did not finish within {seconds} seconds.'
} as const satisfies Record<string, Message>

export type MessageKey = keyof typeof MESSAGES

export function t(key: MessageKey, params: Params = {}): string {
  const message: Message = MESSAGES[key]
  if (typeof message === 'function') return message(params)
  return message.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = params[name]
    return value === undefined ? whole : String(value)
  })
}

export const MESSAGE_KEYS = Object.keys(MESSAGES) as MessageKey[]

export function formatReason(reason: { code: MessageKey; params?: Params }): string {
  return t(reason.code, reason.params ?? {})
}

export function formatNumber(value: number): string {
  return value.toLocaleString('en-US')
}
