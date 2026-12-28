// Every sentence people see. No Figma or DOM here.

type Params = Record<string, string | number>
type Message = string | ((params: Params) => string)

const n = (count: number, one: string, other: string): string =>
  `${count} ${count === 1 ? one : other}`

const MESSAGES = {
  'app.next': 'Next',
  'app.back': 'Back',
  'app.cancel': 'Cancel',
  'app.close': 'Close',
  'app.done': 'Done',
  'app.retry': 'Try again',
  'app.export': (p) =>
    Number(p.count) > 0 ? `Export ${n(Number(p.count), 'page', 'pages')}` : 'Export',
  'app.exportAgain': 'Export again',
  'app.backToSettings': 'Back to settings',
  'app.crashed': 'Something went wrong. Close the plugin and open it again.',

  'step.pages': 'Pages',
  'step.settings': 'Settings',
  'step.export': 'Export',

  'unit.frame': 'frame',
  'unit.slide': 'slide',

  'pages.emptyTitle': 'Choose your pages',
  'pages.emptyFrames':
    'Bring in every frame on this Figma page, or select a few frames first and add only those.',
  'pages.emptySlides':
    'Bring in every slide of this deck, or select a few slides first and add only those.',
  'pages.importAll': (p) =>
    Number(p.count) === 1 ? `Import 1 ${p.unit}` : `Import all ${p.count} ${p.unit}s`,
  'pages.importedAll': (p) =>
    Number(p.count) === 1 ? `The ${p.unit} is added` : `All ${p.count} ${p.unit}s are added`,
  'pages.importNone': 'No {unit}s on this page',
  'pages.addSelected': (p) => (Number(p.count) > 0 ? `Add ${p.count} selected` : 'Add selected'),
  'pages.addSelectedLong': (p) =>
    Number(p.count) > 0
      ? `Add ${p.count} selected ${p.unit}${Number(p.count) === 1 ? '' : 's'}`
      : `Add selected ${p.unit}s`,
  'pages.count': (p) =>
    p.ticked === p.all
      ? n(Number(p.all), 'page', 'pages')
      : `${p.ticked} of ${n(Number(p.all), 'page', 'pages')}`,
  'pages.many': (p) => n(Number(p.count), 'page', 'pages'),
  'pages.none': 'No pages yet',
  'pages.noneTicked': 'No pages ticked',
  'pages.sameSize': 'all {size}',
  'pages.mixedSizes': 'in different sizes',
  'pages.numbers': (p) =>
    `${Number(p.count) === 1 ? 'Page' : 'Pages'} ${p.list}` +
    (Number(p.rest) > 0 ? ` and ${p.rest} more` : ''),
  'pages.tickAll': 'Tick or untick all pages',

  'page.size': '{width} × {height}',
  'page.images': (p) =>
    Number(p.count) === 0 ? 'no images' : n(Number(p.count), 'image', 'images'),
  'page.hint': 'Click to show it in Figma. Drag to move it.',
  'page.move': 'Move {name}. Use the up and down arrow keys.',
  'page.moveCard': 'Move {name}. Use the left and right arrow keys.',
  'page.tick': 'Put {name} in the PDF',
  'page.remove': 'Take {name} off the list',

  'sort.label': 'Sort the pages',
  'sort.position': 'Canvas position',
  'sort.name': 'Name',
  'sort.layer': 'Layer order',
  'sort.manual': 'Your order',
  'sort.reverse': 'Reverse the order',
  'view.label': 'View',
  'view.list': 'List',
  'view.grid': 'Grid',

  'notice.fontMissing': '{family} is missing',
  'notice.fontsMissing': (p) => `${n(Number(p.count), 'font is', 'fonts are')} missing`,
  'notice.outlined': (p) => `${n(Number(p.count), 'text layer', 'text layers')} will be outlined`,
  'notice.moreReasons': '{count} more',
  'notice.textOff': 'All text will be outlined',
  'notice.textOffWhy': 'This is switched on in the settings.',
  'notice.fix': 'Fix',
  'notice.show': 'Show them',
  'notice.change': 'Change',
  'reason.show': 'Click to select it in Figma',

  'presets.title': 'Quality',
  'presets.sharp': 'Sharp',
  'presets.sharpTag': 'Print & zoom',
  'presets.sharpSays': 'Good for print or zooming in. Images at {scale}× and {quality}% quality.',
  'presets.balanced': 'Balanced',
  'presets.balancedTag': 'Default',
  'presets.balancedSays': 'Good for reading on screen. Images at {scale}× and {quality}% quality.',
  'presets.small': 'Smallest',
  'presets.smallTag': 'Upload limits',
  'presets.smallSays': 'Good for strict size limits. Images at {scale}× and {quality}% quality.',
  'presets.fit': 'Target',
  'presets.fitTag': 'Set a size',
  'presets.fitSays': 'Finds the best image quality that fits. Takes about twice as long.',
  'presets.customSays': 'Your own values. Images at {scale}× and {quality}% quality.',
  'presets.reset': 'Back to Balanced',
  'target.label': 'File size',
  'target.less': '1 MB less',
  'target.more': '1 MB more',
  'target.orLess': 'or less',

  'hold.reading': 'Looking through the pages…',
  'hold.downloads': (p) => `Getting fonts… ${p.ready} of ${p.total}`,

  'fonts.title': 'Fonts',
  'fonts.summaryOff': 'Not used',
  'fonts.summaryNone': 'No fonts',
  'fonts.summary': (p) =>
    [
      [p.missing, 'missing'],
      [p.ready, 'ready'],
      [p.outlined, 'outlined']
    ]
      .filter(([count]) => Number(count) > 0)
      .map((part) => part.join(' '))
      .join(', '),
  'fonts.unused': 'All text is exported as outlines, so no fonts are needed.',
  'fonts.none': 'There is no text on these pages that needs a font.',
  'fonts.ready': 'Ready: {families}',
  'fonts.sourceGoogle': 'Google font',
  'fonts.sourceFree': 'Free font',
  'fonts.sourceYours': 'Your file',
  'fonts.sourceNone': 'Only in outlined text',
  'fonts.chooseFolder': 'Choose font folder…',
  'fonts.storage': 'Saved fonts, {used} of {limit} MB',
  'fonts.found': (p) =>
    Number(p.found) === 0
      ? 'No matching font files found'
      : `${n(Number(p.found), 'file', 'files')} added, ${n(Number(p.missing), 'style', 'styles')} still missing`,
  'fonts.needRoom':
    'There is no room for {need} more. {free} is free. Delete saved fonts you no longer need, then try again.',
  'fonts.retrySaving': 'Try saving again',
  'fonts.rowNoRoom': 'Insufficient storage',
  'fonts.scanning': 'Reading fonts… {current}/{total}',
  'fonts.scanRest': (p) => `${n(Number(p.count), 'style is', 'styles are')} not among these files.`,
  'fonts.scanAlternatives': (p) =>
    `${n(Number(p.count), 'font had', 'fonts had')} multiple matching files. Styles, supported characters and versions were compared to select a file.`,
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
  'stops.missing': 'It isn’t a free Google font, so the plugin can’t download it.',
  'stops.style': 'Google has no separate file for this style, so the plugin can’t download it.',
  'stops.unusable': 'The font file you added can’t be used for this style.',
  'stops.failed': 'The download didn’t work. Check your internet connection.',
  'stops.addFile': 'Add font file…',
  'stops.byStyle': 'Details',
  'stops.outline': 'Use outlines for this font',
  'stops.outlineSays': 'Looks the same, but the file gets bigger.',

  'family.gone': 'These pages no longer use this font.',
  'family.usedBy': (p) => `Used by ${n(Number(p.count), 'text layer', 'text layers')}`,
  'family.free': 'Free font',
  'family.downloaded': 'Downloaded for you{version}',
  'family.version': ' · version {version}',
  'family.saved': 'Your file, {size}',
  'family.missing': 'Missing',
  'family.willOutline': 'Without a font file, this text can only be exported as outlines.',
  'family.replaceFile': 'Choose another file…',
  'family.ownFile': 'Use my own file…',
  'family.deleteStored': 'Delete saved file',

  'storage.used': '{used} of {limit} used',
  'storage.empty': 'No font files are saved in the plugin.',
  'storage.clear': 'Delete all',
  'storage.clearAsk': (p) =>
    `Delete ${Number(p.count) === 1 ? 'the saved font file' : `all ${p.count} saved font files`}? You will have to add them again the next time a document needs them.`,
  'storage.inUse': 'On these pages',
  'storage.unused': 'Not on these pages',
  'storage.delete': 'Delete {font}',

  'images.title': 'Images',
  'images.summaryNone': 'No images',
  'images.summaryTarget': 'Set by the target size',
  'images.summaryKept': (p) => `${n(Number(p.total), 'image', 'images')}, none get smaller`,
  'images.summarySmaller': '{shrink} of {total} get smaller',
  'images.setByTarget':
    'The target size sets the image size and quality. Choose another preset to set them yourself.',
  'images.quality': 'Quality',
  'images.scale': 'Scale',
  'images.scaleSays': (p) =>
    `Stays sharp zoomed to ${Number(p.scale) * 100}%, or ${Math.round(Number(p.scale) * 72)} DPI in print.`,
  'images.seeAll': (p) => (Number(p.count) === 1 ? 'See the image' : `See all ${p.count} images`),
  'images.allSmaller': (p) =>
    `${p.shrink} of ${n(Number(p.total), 'image', 'images')} get smaller, ${p.percent}% fewer pixels in all.`,
  'images.allKept': (p) =>
    `${n(Number(p.total), 'image', 'images')}, already small enough to stay as they are.`,
  'images.capped': (p) =>
    `${n(Number(p.count), 'image is', 'images are')} held back by the largest size of ${p.max} px. You can raise it under Advanced.`,
  'images.headName': 'Image',
  'images.headNow': 'Now',
  'images.headAfter': 'In the PDF',
  'images.same': 'same',
  'images.trimmed': 'trimmed',

  'text.title': 'Text and links',
  'text.real': 'Real text, links kept',
  'text.noLinks': 'Real text, no links',
  'text.off': 'All text outlined',
  'text.keepLinks': 'Keep links',
  'text.keepLinksSays': 'Web links open, and links to other pages jump there.',
  'text.outlineAll': 'Export all text as outlines',
  'text.outlineAllSays':
    'Only if someone asks for it. The file gets bigger and copied text can miss letters.',

  'details.title': 'PDF details',
  'details.fileName': 'File name',
  'details.docTitle': 'Title',
  'details.author': 'Author',
  'details.subject': 'Subject',
  'details.keywords': 'Keywords',
  'details.optional': 'Optional',
  'details.keywordsHint': 'Optional, with commas between',

  'advanced.title': 'Advanced',
  'advanced.default': 'Default',
  'advanced.changed': 'Changed',
  'advanced.largest': 'Largest image',
  'advanced.smallest': 'Smallest image',
  'advanced.smallestSays': 'Images already smaller than this are left alone.',
  'advanced.trim': 'Trim images to the visible part',
  'advanced.trimSays': 'Leaves out what a frame or mask hides.',
  'advanced.jpeg': 'Turn solid PNGs into JPEG',
  'advanced.jpegSays': 'Much smaller. PNGs with transparency stay PNG.',
  'advanced.fill': 'Fill in missing characters',
  'advanced.fillSays': 'Uses Inter for a character your font doesn’t have.',
  'advanced.reset': 'Reset all settings',
  'advanced.version': 'Version {version}',

  'behind.outlined': 'Text that will be outlined',
  'behind.images': 'Images',
  'behind.storage': 'Saved fonts',
  'behind.inside': 'Text inside the PDF',
  'outlined.help':
    'This text looks right in the PDF, but as a drawing. Click a line to select the text in Figma.',
  'outlined.none': 'No text will be outlined.',
  'inside.help': 'All text people can select and copy. Outlined text is not in here.',
  'inside.copy': 'Copy all',
  'inside.copied': 'Copied',

  'progress.prepare': 'Getting ready',
  'progress.pageOf': 'Page {page} of {pages}',
  'progress.page': 'Reading the page',
  'progress.images': 'Making images smaller',
  'progress.measure': 'Measuring the file',
  'progress.probe': 'Finding the best quality that fits',
  'progress.retry': 'A little too big, trying again',
  'progress.refine': 'Exporting at the best quality',
  'progress.renderRetry': 'Waiting for Figma to draw an image',
  'progress.merge': 'Putting the PDF together',
  'progress.keepOpen': 'Keep this window open until it’s done',

  'export.failed': 'Something went wrong, so no file was saved. Try again.',
  'export.pageFailed':
    'Page {page}, {name}, could not be exported, so no file was saved. Try again, or go back and untick that page.',
  'export.nothing': 'Figma gave no pages back, so no file was saved. Try again.',
  'export.textLost': (p) =>
    `${n(Number(p.count), 'text layer', 'text layers')} could not be drawn, so no file was saved. Try again.`,
  'stopped.title': 'The export stopped',

  'done.saved': (p) =>
    `Saved · ${p.size} · ${n(Number(p.pages), 'page', 'pages')} · ${n(Number(p.seconds), 'second', 'seconds')}`,
  'done.text': 'Text',
  'done.textCount': (p) =>
    Number(p.outlined) === 0
      ? `${p.real}, all real text`
      : `${p.real} real, ${p.outlined} outlined`,
  'done.textReal': (p) =>
    `${n(Number(p.count), 'text layer is', 'text layers are')} in the PDF with real fonts.`,
  'done.textOutlined': (p) =>
    `${n(Number(p.count), 'is', 'are')} drawn as outlines. Click a line to select the text in Figma.`,
  'done.imagesCount': (p) =>
    Number(p.count) === 0
      ? `${n(Number(p.total), 'image', 'images')}, none made smaller`
      : `${p.count} of ${p.total} made smaller`,
  'done.imagesKept': (p) => `${n(Number(p.count), 'image', 'images')} went in unchanged.`,
  'done.imagesTrouble': (p) => `${n(Number(p.count), 'image', 'images')} had trouble`,
  'done.trimmed': (p) =>
    `${n(Number(p.count), 'image was', 'images were')} trimmed to the visible part.`,
  'done.untrimmed': (p) => `${p.count} could not be trimmed and went in whole.`,
  'done.imageShare': 'Images take up {size}, {percent}% of the file.',
  'done.read': 'Read the text inside the PDF',
  'done.substituted': (p) =>
    `${n(Number(p.count), 'character is', 'characters are')} not in the font (${p.chars}) and drawn with ${p.family}.`,
  'done.leak':
    'Some invisible leftovers stayed in the file. Text may be read twice by a screen reader.',
  'done.targetMet': 'Under {target}, at the best quality that fits.',
  'done.targetMissed':
    'Larger than the target of {target}. Try a lower target or the Smallest preset.',
  'done.targetUnreachable':
    'Can’t reach {target}. This document stays around {floor} without images getting too rough.',
  'done.targetSettings': 'Images at {scale}×, {max} px at most, {quality}% quality',

  'export.cancelled': 'Cancelled.',
  'export.imagesMissing':
    'Figma omitted processed images from the PDF twice. The PDF was not saved. Please try again.',
  'report.saved': '{file} · {size} saved',
  'char.thinSpace': 'thin space',
  'char.narrowNbsp': 'narrow no-break space',
  'char.nbsp': 'no-break space',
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
