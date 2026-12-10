import type { PaperWidth } from '@jualinaja/printing'

export type PrinterConnection = 'html' | 'usb' | 'usb-native' | 'serial' | 'tcp'

export interface UsbIdentity {
  readonly vendorId: number
  readonly productId: number
  readonly serialNumber?: string | null
  readonly productName?: string | null
}

export interface SerialIdentity {
  readonly usbVendorId?: number
  readonly usbProductId?: number
}

export interface TcpIdentity {
  readonly host: string
  readonly port: number
}

export interface PrinterConfig {
  readonly connection: PrinterConnection
  readonly paper: PaperWidth
  readonly copies: number
  readonly feedLines: number
  readonly cut: boolean
  readonly drawerKick: boolean
  readonly baudRate: number
  readonly usb: UsbIdentity | null
  readonly serial: SerialIdentity | null
  readonly tcp: TcpIdentity | null
}

export interface PrinterTransport {
  readonly kind: 'web-usb' | 'native-usb' | 'web-serial' | 'tcp'
  readonly label: string
  write(bytes: Uint8Array): Promise<void>
  close(): Promise<void>
}

export const DEFAULT_PRINTER_CONFIG: PrinterConfig = {
  connection: 'html',
  paper: 80,
  copies: 1,
  feedLines: 3,
  cut: true,
  drawerKick: false,
  baudRate: 9600,
  usb: null,
  serial: null,
  tcp: null,
}

const CONNECTIONS: readonly PrinterConnection[] = ['html', 'usb', 'usb-native', 'serial', 'tcp']
const PAPERS: readonly PaperWidth[] = [58, 80]
const BAUD_RATES = [9600, 19200, 38400, 57600, 115200] as const

function clampInteger(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(value)))
}

/** Bersihkan konfigurasi dari DB agar nilai rusak tidak membuat app crash. */
export function normalizePrinterConfig(value: unknown): PrinterConfig {
  if (!value || typeof value !== 'object') return DEFAULT_PRINTER_CONFIG
  const input = value as Partial<PrinterConfig>

  const connection = CONNECTIONS.includes(input.connection as PrinterConnection)
    ? (input.connection as PrinterConnection)
    : DEFAULT_PRINTER_CONFIG.connection

  const paper = PAPERS.includes(input.paper as PaperWidth)
    ? (input.paper as PaperWidth)
    : DEFAULT_PRINTER_CONFIG.paper

  const baudRate = BAUD_RATES.includes(input.baudRate as (typeof BAUD_RATES)[number])
    ? (input.baudRate as number)
    : DEFAULT_PRINTER_CONFIG.baudRate

  return {
    connection,
    paper,
    copies: clampInteger(input.copies, DEFAULT_PRINTER_CONFIG.copies, 1, 5),
    feedLines: clampInteger(input.feedLines, DEFAULT_PRINTER_CONFIG.feedLines, 0, 10),
    cut: typeof input.cut === 'boolean' ? input.cut : DEFAULT_PRINTER_CONFIG.cut,
    drawerKick:
      typeof input.drawerKick === 'boolean' ? input.drawerKick : DEFAULT_PRINTER_CONFIG.drawerKick,
    baudRate,
    usb: input.usb ?? null,
    serial: input.serial ?? null,
    tcp: normalizeTcp(input.tcp),
  }
}

function normalizeTcp(value: unknown): TcpIdentity | null {
  if (!value || typeof value !== 'object') return null
  const input = value as Partial<TcpIdentity>
  if (typeof input.host !== 'string' || input.host.trim() === '') return null
  const port = clampInteger(input.port, 9100, 1, 65_535)
  return { host: input.host.trim(), port }
}
