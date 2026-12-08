import { normalizePrintableText } from './format.ts'
import { renderReceiptLines } from './layout.ts'
import type { Align, PaperWidth, ReceiptDocument } from './receipt.ts'

export interface EscPosOptions {
  readonly paper: PaperWidth
  /** Jumlah salinan; salinan kedua dan seterusnya diberi label SALINAN. */
  readonly copies?: number
  /** Kirim perintah potong kertas. Default true. */
  readonly cut?: boolean
  /** Kirim pulse buka cash drawer. Default false. */
  readonly drawerKick?: boolean
  /** Jumlah baris kosong sebelum potong. Default 3. */
  readonly feedLines?: number
}

const ESC = 0x1b
const GS = 0x1d
const LF = 0x0a

const INIT = [ESC, 0x40]
/** ESC t 2 = PC850 multilingual, aman untuk teks latin. */
const SELECT_CP850 = [ESC, 0x74, 0x02]
/**
 * GS V 1 = partial cut. Varian `GS V B 0` (0x1d 0x56 0x42 0x00) membuat
 * beberapa printer Caysn/clone mencetak huruf "B" sebagai teks.
 */
const CUT_PARTIAL = [GS, 0x56, 0x01]
const DRAWER_KICK = [ESC, 0x70, 0x00, 0x19, 0xfa]

const ALIGN_CODE: Readonly<Record<Align, number>> = {
  left: 0,
  center: 1,
  right: 2,
}

/** Karakter non-ASCII yang sering muncul di struk. */
const CP850_EXTRA: Readonly<Record<string, number>> = {
  é: 0x82,
  ü: 0x81,
  ä: 0x84,
  ç: 0x87,
  ê: 0x88,
  è: 0x8a,
  ö: 0x94,
  á: 0xa0,
  í: 0xa1,
  ó: 0xa2,
  ú: 0xa3,
  ñ: 0xa4,
  Ñ: 0xa5,
  '°': 0xf8,
  '±': 0xf1,
}

function sanitizeText(text: string): string {
  return normalizePrintableText(text)
}

function encodeText(text: string): number[] {
  const bytes: number[] = []
  for (const char of sanitizeText(text)) {
    const code = char.codePointAt(0)
    if (code === undefined) continue
    if (code < 0x80) {
      bytes.push(code)
      continue
    }
    const mapped = CP850_EXTRA[char]
    bytes.push(mapped ?? 0x3f)
  }
  return bytes
}

export function encodeEscPos(doc: ReceiptDocument, options: EscPosOptions): Uint8Array {
  const copies = Math.max(1, Math.trunc(options.copies ?? 1))
  const feedLines = Math.max(0, Math.trunc(options.feedLines ?? 3))
  const bytes: number[] = []

  for (let copy = 1; copy <= copies; copy += 1) {
    const copyDoc: ReceiptDocument =
      copy === 1 ? doc : { ...doc, copyLabel: doc.copyLabel ?? 'SALINAN' }
    const lines = renderReceiptLines(copyDoc, options.paper)

    bytes.push(...INIT, ...SELECT_CP850)

    let currentAlign: Align = 'left'
    let bold = false

    for (const line of lines) {
      const align = line.align ?? 'left'
      if (align !== currentAlign) {
        bytes.push(ESC, 0x61, ALIGN_CODE[align])
        currentAlign = align
      }
      if (line.bold !== bold) {
        bold = line.bold ?? false
        bytes.push(ESC, 0x45, bold ? 1 : 0)
      }
      bytes.push(...encodeText(line.text), LF)
    }

    if (bold) bytes.push(ESC, 0x45, 0)
    if (feedLines > 0) {
      bytes.push(ESC, 0x64, feedLines)
    }
    if (options.cut !== false) {
      bytes.push(...CUT_PARTIAL)
    }
    if (options.drawerKick) {
      bytes.push(...DRAWER_KICK)
    }
  }

  return Uint8Array.from(bytes)
}

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(' ')
}

/** Perintah pulse untuk membuka laci kas yang tersambung ke printer. */
export function encodeDrawerKick(): Uint8Array {
  return Uint8Array.from(DRAWER_KICK)
}
