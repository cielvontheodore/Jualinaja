import type { PrinterTransport, SerialIdentity } from './types.ts'

interface SerialPortInfo {
  readonly usbVendorId?: number
  readonly usbProductId?: number
}

interface SerialPortLike {
  readonly readable: ReadableStream<Uint8Array> | null
  readonly writable: WritableStream<Uint8Array> | null
  open(options: {
    readonly baudRate: number
    readonly dataBits?: 7 | 8
    readonly stopBits?: 1 | 2
    readonly parity?: 'none' | 'even' | 'odd'
    readonly flowControl?: 'none' | 'hardware'
    readonly bufferSize?: number
  }): Promise<void>
  close(): Promise<void>
  getInfo?(): SerialPortInfo
}

interface SerialLike {
  requestPort(options?: { readonly filters?: readonly unknown[] }): Promise<SerialPortLike>
  getPorts(): Promise<readonly SerialPortLike[]>
}

export function serialApi(): SerialLike | null {
  const navigatorLike = navigator as unknown as { serial?: SerialLike }
  return navigatorLike.serial ?? null
}

function matchesIdentity(port: SerialPortLike, identity: SerialIdentity | null): boolean {
  if (!identity) return true
  const info = port.getInfo?.()
  if (!info) return false
  if (identity.usbVendorId && info.usbVendorId !== identity.usbVendorId) return false
  if (identity.usbProductId && info.usbProductId !== identity.usbProductId) return false
  return true
}

function labelFor(port: SerialPortLike): string {
  const info = port.getInfo?.()
  if (info?.usbVendorId) {
    return `Serial USB ${info.usbVendorId.toString(16)}:${(info.usbProductId ?? 0).toString(16)}`
  }
  return 'Printer serial'
}

export class WebSerialTransport implements PrinterTransport {
  readonly kind = 'web-serial' as const
  readonly label: string
  readonly identity: SerialIdentity
  private readonly port: SerialPortLike
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null

  private constructor(port: SerialPortLike) {
    this.port = port
    this.label = labelFor(port)
    const info = port.getInfo?.()
    this.identity = {
      usbVendorId: info?.usbVendorId,
      usbProductId: info?.usbProductId,
    }
  }

  static async connect(
    identity: SerialIdentity | null,
    options: { readonly requestAccess: boolean; readonly baudRate: number },
  ): Promise<WebSerialTransport> {
    const api = serialApi()
    if (!api) {
      throw new Error('Browser ini tidak mendukung Web Serial. Pakai Chrome/Edge atau mode HTML.')
    }

    if (!options.requestAccess && !identity) {
      throw new Error('Printer serial belum terhubung. Buka Pengaturan lalu hubungkan printer.')
    }

    let port: SerialPortLike | undefined
    if (options.requestAccess) {
      port = await api.requestPort()
    } else {
      const ports = await api.getPorts()
      port = ports.find((candidate) => matchesIdentity(candidate, identity))
    }

    if (!port) {
      throw new Error('Printer serial tidak ditemukan. Hubungkan ulang lewat Pengaturan.')
    }

    try {
      await port.open({
        baudRate: options.baudRate,
        dataBits: 8,
        stopBits: 1,
        parity: 'none',
        flowControl: 'none',
        bufferSize: 4096,
      })
    } catch {
      throw new Error(
        'Port serial gagal dibuka. Pastikan tidak sedang dipakai tab atau aplikasi lain.',
      )
    }

    const transport = new WebSerialTransport(port)
    const writable = port.writable
    if (!writable) {
      await port.close().catch(() => undefined)
      throw new Error('Port serial terbuka tetapi tidak bisa ditulis.')
    }
    transport.writer = writable.getWriter()
    return transport
  }

  async write(bytes: Uint8Array): Promise<void> {
    if (!this.writer) throw new Error('Printer serial belum terhubung.')
    await this.writer.write(bytes)
  }

  async close(): Promise<void> {
    this.writer?.releaseLock()
    this.writer = null
    await this.port.close().catch(() => undefined)
  }
}
