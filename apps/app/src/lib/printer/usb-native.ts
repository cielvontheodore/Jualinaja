import type { PrinterTransport, UsbIdentity } from './types.ts'

export interface NativeUsbPrinter {
  readonly vendorId: number
  readonly productId: number
  readonly productName: string | null
  readonly serialNumber: string | null
  readonly manufacturer: string | null
}

export function nativeUsbKey(identity: UsbIdentity): string {
  return `${identity.vendorId}:${identity.productId}:${identity.serialNumber ?? ''}`
}

export async function listNativeUsbPrinters(): Promise<NativeUsbPrinter[]> {
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke<NativeUsbPrinter[]>('list_usb_printers')
}

/** Cetak langsung ke printer USB lewat libusb di shell Tauri. */
export class NativeUsbTransport implements PrinterTransport {
  readonly kind = 'native-usb' as const
  readonly label: string

  constructor(private readonly identity: UsbIdentity) {
    this.label = identity.productName ?? 'Printer USB'
  }

  async write(bytes: Uint8Array): Promise<void> {
    const { invoke } = await import('@tauri-apps/api/core')
    await invoke('print_usb', {
      vendorId: this.identity.vendorId,
      productId: this.identity.productId,
      serialNumber: this.identity.serialNumber ?? null,
      data: Array.from(bytes),
    })
  }

  async close(): Promise<void> {}
}
