import { getSetting, setSetting } from '@jualinaja/db'
import {
  encodeDrawerKick,
  encodeEscPos,
  type ReceiptDocument,
  renderReceiptText,
} from '@jualinaja/printing'
import { getDatabase } from '../../db'
import { SESSION } from '../session'
import { WebSerialTransport } from './serial.ts'
import { TcpTransport, tauriAvailable } from './tcp.ts'
import type { PrinterConfig, PrinterTransport } from './types.ts'
import { normalizePrinterConfig } from './types.ts'
import { WebUsbTransport } from './usb.ts'
import { NativeUsbTransport } from './usb-native.ts'

export { serialApi } from './serial.ts'
export { tauriAvailable } from './tcp.ts'
export type { PrinterConfig, PrinterConnection } from './types.ts'
export { DEFAULT_PRINTER_CONFIG, normalizePrinterConfig } from './types.ts'
export { usbApi } from './usb.ts'
export type { NativeUsbPrinter } from './usb-native.ts'
export { listNativeUsbPrinters, nativeUsbKey } from './usb-native.ts'

const PRINTER_KEY = 'printer'

let activeTransport: PrinterTransport | null = null

export async function loadPrinterConfig(): Promise<PrinterConfig> {
  const database = await getDatabase()
  const saved = await getSetting<unknown>(database, 'device', SESSION.deviceId, PRINTER_KEY)
  return normalizePrinterConfig(saved)
}

export async function savePrinterConfig(config: PrinterConfig): Promise<void> {
  const database = await getDatabase()
  await setSetting(database, 'device', SESSION.deviceId, PRINTER_KEY, config)
}

export function activePrinterLabel(): string | null {
  return activeTransport?.label ?? null
}

export async function disconnectPrinter(): Promise<void> {
  const transport = activeTransport
  activeTransport = null
  await transport?.close()
}

export interface ConnectResult {
  readonly config: PrinterConfig
  readonly label: string
}

/** Minta izin ke browser; harus dipanggil dari klik pengguna. */
export async function connectPrinter(config: PrinterConfig): Promise<ConnectResult> {
  await disconnectPrinter()

  if (config.connection === 'usb') {
    const transport = await WebUsbTransport.connect(config.usb, { requestAccess: true })
    activeTransport = transport
    return {
      label: transport.label,
      config: { ...config, usb: transport.identity },
    }
  }

  if (config.connection === 'usb-native') {
    if (!tauriAvailable()) {
      throw new Error('USB native hanya tersedia di aplikasi desktop.')
    }
    if (!config.usb) {
      throw new Error('Pilih printer USB yang terdeteksi terlebih dahulu.')
    }
    const transport = new NativeUsbTransport(config.usb)
    activeTransport = transport
    return { label: transport.label, config }
  }

  if (config.connection === 'serial') {
    const transport = await WebSerialTransport.connect(config.serial, {
      requestAccess: true,
      baudRate: config.baudRate,
    })
    activeTransport = transport
    return {
      label: transport.label,
      config: { ...config, serial: transport.identity },
    }
  }

  if (config.connection === 'tcp') {
    if (!tauriAvailable()) {
      throw new Error('Printer jaringan hanya tersedia di aplikasi desktop.')
    }
    if (!config.tcp) {
      throw new Error('Isi alamat IP dan port printer terlebih dahulu.')
    }
    const transport = new TcpTransport(config.tcp.host, config.tcp.port)
    activeTransport = transport
    return { label: transport.label, config }
  }

  return { config, label: 'Cetak lewat browser' }
}

async function ensureTransport(config: PrinterConfig): Promise<PrinterTransport> {
  if (activeTransport) {
    const expectedKind =
      config.connection === 'usb'
        ? 'web-usb'
        : config.connection === 'usb-native'
          ? 'native-usb'
          : config.connection === 'serial'
            ? 'web-serial'
            : 'tcp'
    if (activeTransport.kind === expectedKind) return activeTransport
    await disconnectPrinter()
  }

  if (config.connection === 'usb') {
    activeTransport = await WebUsbTransport.connect(config.usb, { requestAccess: false })
    return activeTransport
  }

  if (config.connection === 'usb-native') {
    if (!tauriAvailable() || !config.usb) {
      throw new Error('Printer USB belum siap. Pilih printer lewat Pengaturan.')
    }
    activeTransport = new NativeUsbTransport(config.usb)
    return activeTransport
  }

  if (config.connection === 'serial') {
    activeTransport = await WebSerialTransport.connect(config.serial, {
      requestAccess: false,
      baudRate: config.baudRate,
    })
    return activeTransport
  }

  if (config.connection === 'tcp') {
    if (!tauriAvailable() || !config.tcp) {
      throw new Error('Printer jaringan belum siap. Hubungkan lewat Pengaturan.')
    }
    activeTransport = new TcpTransport(config.tcp.host, config.tcp.port)
    return activeTransport
  }

  throw new Error('Mode cetak HTML tidak memakai transport printer.')
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Cetak struk teks lewat dialog print browser (fallback semua browser). */
export function printHtmlReceipt(doc: ReceiptDocument, paper: PrinterConfig['paper']): void {
  const text = renderReceiptText(doc, paper)
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.position = 'fixed'
  frame.style.right = '0'
  frame.style.bottom = '0'
  frame.style.width = '0'
  frame.style.height = '0'
  frame.style.border = '0'
  document.body.append(frame)

  const frameDocument = frame.contentDocument
  const frameWindow = frame.contentWindow
  if (!frameDocument || !frameWindow) {
    frame.remove()
    throw new Error('Gagal menyiapkan halaman cetak.')
  }

  frameDocument.open()
  frameDocument.write(`<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<style>
  @page { size: ${paper}mm 200mm; margin: 3mm; }
  html, body { margin: 0; background: #fff; }
  body { width: ${paper}mm; color: #000; font-family: ui-monospace, "Courier New", monospace; font-size: 12px; }
  pre { margin: 0; white-space: pre-wrap; word-break: break-word; }
</style>
</head>
<body><pre>${escapeHtml(text)}</pre></body>
</html>`)
  frameDocument.close()

  frameWindow.focus()
  frameWindow.print()
  window.setTimeout(() => frame.remove(), 1_000)
}

/** Kirim struk ke printer thermal; HTML memakai dialog print browser. */
export async function printReceipt(doc: ReceiptDocument, config: PrinterConfig): Promise<void> {
  if (config.connection === 'html') {
    printHtmlReceipt(doc, config.paper)
    return
  }

  const transport = await ensureTransport(config)
  const bytes = encodeEscPos(doc, {
    paper: config.paper,
    copies: config.copies,
    cut: config.cut,
    drawerKick: config.drawerKick,
    feedLines: config.feedLines,
  })
  await transport.write(bytes)
}

export async function kickCashDrawer(config: PrinterConfig): Promise<void> {
  if (config.connection === 'html') {
    throw new Error('Laci kas hanya bisa dibuka lewat printer USB/Serial.')
  }
  const transport = await ensureTransport(config)
  await transport.write(encodeDrawerKick())
}

export function buildTestReceipt(config: PrinterConfig): ReceiptDocument {
  const now = Date.now()
  return {
    store: {
      name: SESSION.outletName,
      address: SESSION.outletAddress,
    },
    meta: {
      number: `TES-${config.paper}MM`,
      createdAt: now,
      cashier: SESSION.cashierName,
      device: SESSION.deviceCode,
      timeZone: SESSION.timeZone,
    },
    items: [
      {
        id: 'test-item',
        name: 'Contoh Produk',
        qty: 2,
        unitPrice: 5_000,
        lineSubtotal: 10_000,
        note: 'Baris catatan contoh',
      },
    ],
    totals: {
      subtotal: 10_000,
      itemDiscountTotal: 0,
      orderDiscountTotal: 0,
      taxTotal: 0,
      serviceCharge: 0,
      rounding: 0,
      total: 10_000,
    },
    payments: [{ id: 'test-payment', method: 'Tunai', tendered: 10_000 }],
    changeDue: 0,
    copyLabel: `TES CETAK ${config.paper} MM`,
    footer: ['Tes cetak berhasil', 'Jualin aja.'],
  }
}

export async function testPrint(config: PrinterConfig): Promise<void> {
  await printReceipt(buildTestReceipt(config), config)
}
