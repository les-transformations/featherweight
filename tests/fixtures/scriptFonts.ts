import { createProbe, FontProbe } from '../../src/ui/fontkitAdapter'
import data from './scriptFonts.json'

export type ScriptFont = keyof typeof data.fonts

export const scriptFontBytes = (name: ScriptFont): Uint8Array =>
  new Uint8Array(Buffer.from(data.fonts[name], 'base64'))

export const scriptFont = (name: ScriptFont): FontProbe => createProbe(scriptFontBytes(name))
