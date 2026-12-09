import type { PrinterTransport } from './types.ts'

export function tauriAvailable(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

/** Kirim byte ESC/POS ke printer jaringan lewat perintah native Tauri. */
export class TcpTransport implements PrinterTransport {
  readonly kind = 'tcp' as const
  readonly label: string

  constructor(
    private readonly host: string,
    private readonly port: number,
  ) {
    this.label = `Printer jaringan ${host}:${port}`
  }

  async write(bytes: Uint8Array): Promise<void> {
    const { invoke } = await import('@tauri-apps/api/core')
    await invoke('print_tcp', { host: this.host, port: this.port, data: Array.from(bytes) })
  }

  async close(): Promise<void> {}
}
