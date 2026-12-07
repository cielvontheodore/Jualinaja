import type { PrinterTransport, UsbIdentity } from './types.ts'

interface UsbEndpointLike {
  readonly endpointNumber: number
  readonly direction: 'in' | 'out'
  readonly type: 'bulk' | 'interrupt' | 'isochronous'
}

interface UsbAlternateInterfaceLike {
  readonly interfaceClass: number
  readonly endpoints: readonly UsbEndpointLike[]
}

interface UsbInterfaceLike {
  readonly interfaceNumber: number
  readonly alternates: readonly UsbAlternateInterfaceLike[]
}

interface UsbConfigurationLike {
  readonly configurationValue: number
  readonly interfaces: readonly UsbInterfaceLike[]
}

interface UsbDeviceLike {
  readonly vendorId: number
  readonly productId: number
  readonly productName?: string
  readonly manufacturerName?: string
  readonly serialNumber?: string
  readonly configuration: UsbConfigurationLike | null
  readonly configurations: readonly UsbConfigurationLike[]
  open(): Promise<void>
  close(): Promise<void>
  selectConfiguration(configurationValue: number): Promise<void>
  claimInterface(interfaceNumber: number): Promise<void>
  releaseInterface(interfaceNumber: number): Promise<void>
  transferOut(
    endpointNumber: number,
    data: BufferSource,
  ): Promise<{ readonly status: string; readonly bytesWritten?: number }>
}

interface UsbLike {
  requestDevice(options: { readonly filters: readonly unknown[] }): Promise<UsbDeviceLike>
  getDevices(): Promise<readonly UsbDeviceLike[]>
}

export function usbApi(): UsbLike | null {
  const navigatorLike = navigator as unknown as { usb?: UsbLike }
  return navigatorLike.usb ?? null
}

function matchesIdentity(device: UsbDeviceLike, identity: UsbIdentity | null): boolean {
  if (!identity) return true
  if (device.vendorId !== identity.vendorId || device.productId !== identity.productId) {
    return false
  }
  if (identity.serialNumber && device.serialNumber !== identity.serialNumber) return false
  return true
}

interface BulkOutEndpoint {
  readonly interfaceNumber: number
  readonly endpointNumber: number
}

/** Cari endpoint bulk OUT; utamakan interface kelas printer (7). */
export function findBulkOutEndpoint(configuration: UsbConfigurationLike): BulkOutEndpoint | null {
  const candidates: Array<BulkOutEndpoint & { printerClass: boolean }> = []

  for (const usbInterface of configuration.interfaces) {
    for (const alternate of usbInterface.alternates) {
      for (const endpoint of alternate.endpoints) {
        if (endpoint.direction !== 'out' || endpoint.type !== 'bulk') continue
        candidates.push({
          interfaceNumber: usbInterface.interfaceNumber,
          endpointNumber: endpoint.endpointNumber,
          printerClass: alternate.interfaceClass === 7,
        })
      }
    }
  }

  const preferred = candidates.find((candidate) => candidate.printerClass) ?? candidates[0]
  if (!preferred) return null
  return {
    interfaceNumber: preferred.interfaceNumber,
    endpointNumber: preferred.endpointNumber,
  }
}

const CHUNK_SIZE = 4096

export class WebUsbTransport implements PrinterTransport {
  readonly kind = 'web-usb' as const
  readonly label: string
  readonly identity: UsbIdentity
  private readonly device: UsbDeviceLike
  private readonly endpoint: BulkOutEndpoint

  private constructor(device: UsbDeviceLike, endpoint: BulkOutEndpoint) {
    this.device = device
    this.endpoint = endpoint
    this.label =
      device.productName ?? device.manufacturerName ?? `USB ${device.vendorId}:${device.productId}`
    this.identity = {
      vendorId: device.vendorId,
      productId: device.productId,
      serialNumber: device.serialNumber ?? null,
      productName: device.productName ?? null,
    }
  }

  static async connect(
    identity: UsbIdentity | null,
    options: { readonly requestAccess: boolean },
  ): Promise<WebUsbTransport> {
    const api = usbApi()
    if (!api) {
      throw new Error('Browser ini tidak mendukung WebUSB. Pakai Chrome/Edge atau mode HTML.')
    }

    if (!options.requestAccess && !identity) {
      throw new Error('Printer USB belum terhubung. Buka Pengaturan lalu hubungkan printer.')
    }

    let device: UsbDeviceLike | undefined
    if (options.requestAccess) {
      device = await api.requestDevice({ filters: [] })
    } else {
      const devices = await api.getDevices()
      device = devices.find((candidate) => matchesIdentity(candidate, identity))
    }

    if (!device) {
      throw new Error('Printer USB tidak ditemukan. Hubungkan ulang lewat Pengaturan.')
    }

    const configuration = device.configuration ?? device.configurations[0]
    if (!configuration) {
      throw new Error('Printer tidak punya konfigurasi USB yang bisa dipakai.')
    }

    const endpoint = findBulkOutEndpoint(configuration)
    if (!endpoint) {
      throw new Error('Printer tidak punya endpoint tulis (bulk OUT).')
    }

    try {
      await device.open()
    } catch {
      throw new Error(
        'Printer USB gagal dibuka. Pastikan tidak sedang dipakai tab atau aplikasi lain.',
      )
    }

    try {
      if (!device.configuration) {
        await device.selectConfiguration(configuration.configurationValue)
      }
      await device.claimInterface(endpoint.interfaceNumber)
    } catch (error) {
      await device.close().catch(() => undefined)
      throw error
    }

    return new WebUsbTransport(device, endpoint)
  }

  async write(bytes: Uint8Array): Promise<void> {
    for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
      const chunk = bytes.slice(offset, offset + CHUNK_SIZE)
      const result = await this.device.transferOut(this.endpoint.endpointNumber, chunk)
      if (result.status !== 'ok') {
        throw new Error(`Transfer USB gagal: ${result.status}`)
      }
    }
  }

  async close(): Promise<void> {
    await this.device.releaseInterface(this.endpoint.interfaceNumber).catch(() => undefined)
    await this.device.close().catch(() => undefined)
  }
}
