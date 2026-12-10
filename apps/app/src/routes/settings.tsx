import { useQueryClient } from '@tanstack/react-query'
import {
  Cable,
  Check,
  ImagePlus,
  Loader2,
  Network,
  Printer,
  QrCode,
  Trash2,
  Usb,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { AuditSettings } from '../components/audit-settings'
import { StoreSettings } from '../components/store-settings'
import { TaxSettings } from '../components/tax-settings'
import { UserSettings } from '../components/user-settings'
import { formatDateTime } from '../lib/format'
import {
  connectPrinter,
  kickCashDrawer,
  listNativeUsbPrinters,
  type NativeUsbPrinter,
  nativeUsbKey,
  type PrinterConfig,
  type PrinterConnection,
  savePrinterConfig,
  serialApi,
  tauriAvailable,
  testPrint,
  usbApi,
} from '../lib/printer'
import { clearQrisConfig, MAX_QRIS_BYTES, readFileAsDataUrl, saveQrisConfig } from '../lib/qris'
import { queryKeys, usePrinterConfig, useQrisConfig } from '../lib/queries'

const CONNECTION_LABEL: Record<PrinterConnection, string> = {
  html: 'HTML (semua browser)',
  usb: 'USB (WebUSB)',
  'usb-native': 'USB langsung (desktop)',
  serial: 'Serial (Web Serial)',
  tcp: 'Jaringan / LAN (desktop)',
}

const BAUD_RATES = [9600, 19200, 38400, 57600, 115200] as const

type Busy = 'connect' | 'save' | 'test' | 'drawer' | null

interface Notice {
  readonly kind: 'ok' | 'error'
  readonly text: string
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Terjadi kesalahan.'
}

export function SettingsPage() {
  const configQuery = usePrinterConfig()
  const qrisQuery = useQrisConfig()
  const queryClient = useQueryClient()
  const [form, setForm] = useState<PrinterConfig | null>(null)
  const [busy, setBusy] = useState<Busy>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [connected, setConnected] = useState<string | null>(null)
  const [qrisBusy, setQrisBusy] = useState(false)
  const [qrisNotice, setQrisNotice] = useState<Notice | null>(null)
  const [usbPrinters, setUsbPrinters] = useState<readonly NativeUsbPrinter[]>([])
  const [usbLoading, setUsbLoading] = useState(false)

  useEffect(() => {
    if (configQuery.data) setForm(configQuery.data)
  }, [configQuery.data])

  useEffect(() => {
    if (form?.connection !== 'usb-native' || !tauriAvailable()) return
    let active = true
    setUsbLoading(true)
    listNativeUsbPrinters()
      .then((printers) => {
        if (active) setUsbPrinters(printers)
      })
      .catch((error: unknown) => {
        if (active) setNotice({ kind: 'error', text: errorMessage(error) })
      })
      .finally(() => {
        if (active) setUsbLoading(false)
      })
    return () => {
      active = false
    }
  }, [form?.connection])

  const usbSupported = usbApi() !== null
  const serialSupported = serialApi() !== null
  const desktopNative = tauriAvailable()
  const savedPrinter =
    form?.connection === 'usb' || form?.connection === 'usb-native'
      ? form.usb
      : form?.connection === 'tcp'
        ? form.tcp
        : (form?.serial ?? null)

  function update<K extends keyof PrinterConfig>(key: K, value: PrinterConfig[K]) {
    setForm((previous) => (previous ? { ...previous, [key]: value } : previous))
    if (key === 'connection') setConnected(null)
    setNotice(null)
  }

  async function handleConnect() {
    if (!form) return
    setBusy('connect')
    setNotice(null)
    try {
      const result = await connectPrinter(form)
      setForm(result.config)
      setConnected(result.label)
      await savePrinterConfig(result.config)
      await queryClient.invalidateQueries({ queryKey: queryKeys.printer })
      setNotice({ kind: 'ok', text: `Terhubung ke ${result.label}.` })
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) })
    } finally {
      setBusy(null)
    }
  }

  async function handleSave() {
    if (!form) return
    setBusy('save')
    setNotice(null)
    try {
      await savePrinterConfig(form)
      await queryClient.invalidateQueries({ queryKey: queryKeys.printer })
      setNotice({ kind: 'ok', text: 'Pengaturan printer disimpan untuk perangkat ini.' })
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) })
    } finally {
      setBusy(null)
    }
  }

  async function refreshUsbPrinters() {
    setUsbLoading(true)
    setNotice(null)
    try {
      setUsbPrinters(await listNativeUsbPrinters())
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) })
    } finally {
      setUsbLoading(false)
    }
  }

  async function handleTestPrint() {
    if (!form) return
    setBusy('test')
    setNotice(null)
    try {
      await testPrint(form)
      setNotice({
        kind: 'ok',
        text:
          form.connection === 'html'
            ? 'Dialog cetak browser dibuka.'
            : 'Perintah cetak tes dikirim ke printer.',
      })
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) })
    } finally {
      setBusy(null)
    }
  }

  async function handleDrawer() {
    if (!form) return
    setBusy('drawer')
    setNotice(null)
    try {
      await kickCashDrawer(form)
      setNotice({ kind: 'ok', text: 'Perintah buka laci dikirim.' })
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) })
    } finally {
      setBusy(null)
    }
  }

  async function handleQrisFile(file: File | undefined) {
    if (!file) return
    setQrisNotice(null)
    if (!file.type.startsWith('image/')) {
      setQrisNotice({ kind: 'error', text: 'File harus berupa gambar PNG, JPG, atau WebP.' })
      return
    }
    if (file.size > MAX_QRIS_BYTES) {
      setQrisNotice({ kind: 'error', text: 'Ukuran gambar maksimal 1,5 MB.' })
      return
    }

    setQrisBusy(true)
    try {
      const dataUrl = await readFileAsDataUrl(file)
      await saveQrisConfig(dataUrl)
      await queryClient.invalidateQueries({ queryKey: queryKeys.qris })
      setQrisNotice({ kind: 'ok', text: 'Gambar QRIS disimpan di perangkat ini.' })
    } catch (error) {
      setQrisNotice({ kind: 'error', text: errorMessage(error) })
    } finally {
      setQrisBusy(false)
    }
  }

  async function handleQrisRemove() {
    setQrisBusy(true)
    setQrisNotice(null)
    try {
      await clearQrisConfig()
      await queryClient.invalidateQueries({ queryKey: queryKeys.qris })
      setQrisNotice({ kind: 'ok', text: 'Gambar QRIS dihapus.' })
    } catch (error) {
      setQrisNotice({ kind: 'error', text: errorMessage(error) })
    } finally {
      setQrisBusy(false)
    }
  }

  return (
    <div className="max-w-3xl px-4 py-5 md:px-6">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Pengaturan</h1>
        <p className="mt-0.5 text-sm text-muted">
          Konfigurasi disimpan di perangkat ini, bukan di server.
        </p>
      </div>

      {!form ? (
        <p className="mt-5 rounded-card border border-line bg-surface px-4 py-6 text-sm text-muted">
          {configQuery.isError ? 'Gagal memuat pengaturan printer.' : 'Memuat pengaturan…'}
        </p>
      ) : (
        <section className="mt-5 rounded-card border border-line bg-surface">
          <header className="flex items-center gap-3 border-b border-line px-4 py-3.5">
            <span className="grid size-9 place-items-center rounded-control bg-accent-soft text-accent-strong">
              <Printer aria-hidden className="size-4.5" strokeWidth={1.75} />
            </span>
            <div>
              <h2 className="text-sm font-semibold">Printer & laci kas</h2>
              <p className="text-xs text-muted">Struk thermal 58 mm atau 80 mm.</p>
            </div>
          </header>

          <div className="space-y-5 px-4 py-4">
            <div>
              <label htmlFor="printer-connection" className="text-sm font-medium">
                Koneksi
              </label>
              <select
                id="printer-connection"
                value={form.connection}
                onChange={(event) => update('connection', event.target.value as PrinterConnection)}
                className="mt-1.5 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
              >
                <option value="html">{CONNECTION_LABEL.html}</option>
                <option value="usb" disabled={!usbSupported}>
                  {CONNECTION_LABEL.usb}
                  {usbSupported ? '' : ' — tidak didukung browser ini'}
                </option>
                <option value="usb-native" disabled={!desktopNative}>
                  {CONNECTION_LABEL['usb-native']}
                  {desktopNative ? '' : ' — hanya di aplikasi desktop'}
                </option>
                <option value="serial" disabled={!serialSupported}>
                  {CONNECTION_LABEL.serial}
                  {serialSupported ? '' : ' — tidak didukung browser ini'}
                </option>
                <option value="tcp" disabled={!desktopNative}>
                  {CONNECTION_LABEL.tcp}
                  {desktopNative ? '' : ' — hanya di aplikasi desktop'}
                </option>
              </select>
              <p className="mt-1.5 text-xs leading-5 text-muted">
                WebUSB dan Web Serial hanya tersedia di Chrome/Edge. Printer jaringan dipakai dari
                aplikasi desktop. Mode HTML memakai dialog cetak browser.
              </p>
            </div>

            {form.connection !== 'html' && (
              <div className="rounded-control border border-line bg-surface-muted px-3 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm">
                    {form.connection === 'usb' || form.connection === 'usb-native' ? (
                      <Usb aria-hidden className="size-4 text-muted" strokeWidth={1.75} />
                    ) : form.connection === 'tcp' ? (
                      <Network aria-hidden className="size-4 text-muted" strokeWidth={1.75} />
                    ) : (
                      <Cable aria-hidden className="size-4 text-muted" strokeWidth={1.75} />
                    )}
                    <span>
                      {connected ??
                        (form.connection === 'usb'
                          ? form.usb
                            ? 'Printer USB tersimpan'
                            : 'Belum ada printer USB'
                          : form.connection === 'usb-native'
                            ? form.usb
                              ? (form.usb.productName ?? 'Printer USB tersimpan')
                              : 'Belum ada printer USB'
                            : form.connection === 'tcp'
                              ? form.tcp
                                ? `${form.tcp.host}:${form.tcp.port}`
                                : 'Belum ada printer jaringan'
                              : form.serial
                                ? 'Printer serial tersimpan'
                                : 'Belum ada printer serial')}
                    </span>
                  </div>
                  {form.connection !== 'tcp' && (
                    <button
                      type="button"
                      onClick={handleConnect}
                      disabled={busy !== null}
                      className="inline-flex h-9 items-center gap-2 rounded-control border border-line bg-surface px-3 text-sm font-medium hover:bg-surface-muted disabled:opacity-60"
                    >
                      {busy === 'connect' ? (
                        <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={1.75} />
                      ) : (
                        <Usb aria-hidden className="size-4" strokeWidth={1.75} />
                      )}
                      {savedPrinter ? 'Ganti printer' : 'Hubungkan'}
                    </button>
                  )}
                </div>
                {connected && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-accent-strong">
                    <Check aria-hidden className="size-3.5" strokeWidth={2} />
                    Siap dipakai sampai tab ditutup atau printer dicabut.
                  </p>
                )}
              </div>
            )}

            {form.connection === 'usb-native' && (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="printer-usb-native" className="text-sm font-medium">
                    Printer terdeteksi
                  </label>
                  <button
                    type="button"
                    onClick={refreshUsbPrinters}
                    disabled={usbLoading}
                    className="inline-flex h-8 items-center gap-1.5 rounded-control border border-line bg-surface px-2.5 text-xs font-medium hover:bg-surface-muted disabled:opacity-60"
                  >
                    {usbLoading && (
                      <Loader2 aria-hidden className="size-3.5 animate-spin" strokeWidth={1.75} />
                    )}
                    Cari ulang
                  </button>
                </div>
                <select
                  id="printer-usb-native"
                  value={form.usb ? nativeUsbKey(form.usb) : ''}
                  onChange={(event) => {
                    const selected = usbPrinters.find(
                      (printer) =>
                        nativeUsbKey({
                          vendorId: printer.vendorId,
                          productId: printer.productId,
                          serialNumber: printer.serialNumber,
                        }) === event.target.value,
                    )
                    update(
                      'usb',
                      selected
                        ? {
                            vendorId: selected.vendorId,
                            productId: selected.productId,
                            serialNumber: selected.serialNumber,
                            productName: selected.productName,
                          }
                        : null,
                    )
                  }}
                  className="mt-1.5 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
                >
                  <option value="">Pilih printer USB</option>
                  {usbPrinters.map((printer) => {
                    const identity = {
                      vendorId: printer.vendorId,
                      productId: printer.productId,
                      serialNumber: printer.serialNumber,
                      productName: printer.productName,
                    }
                    return (
                      <option key={nativeUsbKey(identity)} value={nativeUsbKey(identity)}>
                        {printer.productName ?? 'Printer USB'} ({printer.manufacturer ?? 'USB'}) ·{' '}
                        {printer.vendorId.toString(16).padStart(4, '0')}:
                        {printer.productId.toString(16).padStart(4, '0')}
                      </option>
                    )
                  })}
                </select>
                {!usbLoading && usbPrinters.length === 0 && (
                  <p className="mt-1.5 text-xs text-muted">
                    Tidak ada printer USB terdeteksi. Pastikan kabel terpasang dan izin USB
                    tersedia.
                  </p>
                )}
                <p className="mt-1.5 text-xs leading-5 text-muted">
                  Cetak langsung tanpa dialog browser. Di Linux, akses USB butuh aturan udev; di
                  Windows, printer perlu driver WinUSB.
                </p>
              </div>
            )}

            {form.connection === 'tcp' && (
              <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
                <div>
                  <label htmlFor="printer-host" className="text-sm font-medium">
                    Alamat IP printer
                  </label>
                  <input
                    id="printer-host"
                    value={form.tcp?.host ?? ''}
                    onChange={(event) =>
                      update('tcp', {
                        host: event.target.value,
                        port: form.tcp?.port ?? 9100,
                      })
                    }
                    placeholder="192.168.1.50"
                    className="mt-1.5 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="printer-port" className="text-sm font-medium">
                    Port
                  </label>
                  <input
                    id="printer-port"
                    inputMode="numeric"
                    value={form.tcp?.port ?? 9100}
                    onChange={(event) =>
                      update('tcp', {
                        host: form.tcp?.host ?? '',
                        port: Number(event.target.value) || 9100,
                      })
                    }
                    className="mt-1.5 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm tabular focus:border-accent focus:outline-none"
                  />
                </div>
                <p className="text-xs leading-5 text-muted sm:col-span-2">
                  Printer thermal LAN biasanya memakai port 9100. Pastikan printer dan komputer
                  berada di jaringan yang sama, lalu kirim cetak tes.
                </p>
              </div>
            )}

            {form.connection === 'serial' && (
              <div>
                <label htmlFor="printer-baud" className="text-sm font-medium">
                  Baud rate
                </label>
                <select
                  id="printer-baud"
                  value={form.baudRate}
                  onChange={(event) => update('baudRate', Number(event.target.value))}
                  className="mt-1.5 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none"
                >
                  {BAUD_RATES.map((rate) => (
                    <option key={rate} value={rate}>
                      {rate}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <fieldset>
              <legend className="text-sm font-medium">Lebar kertas</legend>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {([58, 80] as const).map((paper) => (
                  <button
                    key={paper}
                    type="button"
                    aria-pressed={form.paper === paper}
                    onClick={() => update('paper', paper)}
                    className={
                      form.paper === paper
                        ? 'h-10 rounded-control border border-accent bg-accent-soft text-sm font-semibold text-accent-strong'
                        : 'h-10 rounded-control border border-line bg-surface text-sm text-muted hover:bg-surface-muted'
                    }
                  >
                    {paper} mm
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="printer-copies" className="text-sm font-medium">
                  Jumlah salinan
                </label>
                <input
                  id="printer-copies"
                  type="number"
                  min={1}
                  max={5}
                  value={form.copies}
                  onChange={(event) => update('copies', Number(event.target.value))}
                  className="mt-1.5 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm tabular focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="printer-feed" className="text-sm font-medium">
                  Baris kosong sebelum potong
                </label>
                <input
                  id="printer-feed"
                  type="number"
                  min={0}
                  max={10}
                  value={form.feedLines}
                  onChange={(event) => update('feedLines', Number(event.target.value))}
                  className="mt-1.5 h-10 w-full rounded-control border border-line bg-surface px-3 text-sm tabular focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              <label className="flex items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={form.cut}
                  onChange={(event) => update('cut', event.target.checked)}
                  className="size-4 accent-[var(--color-accent)]"
                />
                Potong kertas otomatis
              </label>
              <label className="flex items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={form.drawerKick}
                  onChange={(event) => update('drawerKick', event.target.checked)}
                  className="size-4 accent-[var(--color-accent)]"
                />
                Buka laci kas setiap kali mencetak struk
              </label>
            </div>

            {notice && (
              <p
                role="status"
                className={
                  notice.kind === 'ok'
                    ? 'rounded-control bg-accent-soft px-3 py-2 text-sm text-accent-strong'
                    : 'rounded-control bg-danger-soft px-3 py-2 text-sm text-danger'
                }
              >
                {notice.text}
              </p>
            )}

            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              <button
                type="button"
                onClick={handleSave}
                disabled={busy !== null}
                className="inline-flex h-10 items-center gap-2 rounded-control bg-accent px-4 text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
              >
                {busy === 'save' && (
                  <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={1.75} />
                )}
                Simpan
              </button>
              <button
                type="button"
                onClick={handleTestPrint}
                disabled={busy !== null}
                className="inline-flex h-10 items-center gap-2 rounded-control border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-muted disabled:opacity-60"
              >
                {busy === 'test' && (
                  <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={1.75} />
                )}
                Cetak tes
              </button>
              <button
                type="button"
                onClick={handleDrawer}
                disabled={busy !== null || form.connection === 'html'}
                className="inline-flex h-10 items-center gap-2 rounded-control border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-muted disabled:opacity-60"
              >
                {busy === 'drawer' && (
                  <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={1.75} />
                )}
                Buka laci
              </button>
            </div>
          </div>
        </section>
      )}

      <section className="mt-5 rounded-card border border-line bg-surface">
        <header className="flex items-center gap-3 border-b border-line px-4 py-3.5">
          <span className="grid size-9 place-items-center rounded-control bg-accent-soft text-accent-strong">
            <QrCode aria-hidden className="size-4.5" strokeWidth={1.75} />
          </span>
          <div>
            <h2 className="text-sm font-semibold">QRIS statis</h2>
            <p className="text-xs text-muted">Gambar QR merchant untuk pembayaran manual.</p>
          </div>
        </header>

        <div className="space-y-4 px-4 py-4">
          {qrisQuery.isPending ? (
            <p className="text-sm text-muted">Memuat gambar QRIS…</p>
          ) : qrisQuery.isError ? (
            <p className="text-sm text-danger">Gagal memuat gambar QRIS.</p>
          ) : qrisQuery.data ? (
            <div className="rounded-control border border-line bg-white px-4 py-4 text-center">
              <img
                src={qrisQuery.data.imageDataUrl}
                alt="QRIS merchant"
                className="mx-auto max-h-56 w-auto"
              />
              <p className="mt-2 text-[11px] text-muted tabular">
                Diperbarui {formatDateTime(qrisQuery.data.updatedAt)}
              </p>
            </div>
          ) : (
            <p className="rounded-control border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted">
              Belum ada gambar QRIS. Unggah screenshot QR merchant dari aplikasi pembayaran.
            </p>
          )}

          <p className="text-xs leading-5 text-muted">
            Gambar hanya disimpan di perangkat ini dan ditampilkan saat kasir memilih pembayaran
            QRIS. Konfirmasi pembayaran tetap manual dengan nomor referensi.
          </p>

          {qrisNotice && (
            <p
              role="status"
              className={
                qrisNotice.kind === 'ok'
                  ? 'rounded-control bg-accent-soft px-3 py-2 text-sm text-accent-strong'
                  : 'rounded-control bg-danger-soft px-3 py-2 text-sm text-danger'
              }
            >
              {qrisNotice.text}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-control bg-accent px-4 text-sm font-semibold text-surface hover:bg-accent-strong">
              {qrisBusy ? (
                <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={1.75} />
              ) : (
                <ImagePlus aria-hidden className="size-4" strokeWidth={1.75} />
              )}
              {qrisQuery.data ? 'Ganti gambar' : 'Unggah gambar'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                aria-label="Gambar QRIS"
                disabled={qrisBusy}
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  void handleQrisFile(file)
                }}
                className="sr-only"
              />
            </label>
            {qrisQuery.data && (
              <button
                type="button"
                onClick={handleQrisRemove}
                disabled={qrisBusy}
                className="inline-flex h-10 items-center gap-2 rounded-control border border-line bg-surface px-4 text-sm font-medium text-danger hover:bg-danger-soft disabled:opacity-60"
              >
                <Trash2 aria-hidden className="size-4" strokeWidth={1.75} />
                Hapus
              </button>
            )}
          </div>
          <p className="text-[11px] text-faint">PNG, JPG, atau WebP. Maksimal 1,5 MB.</p>
        </div>
      </section>

      <StoreSettings />
      <TaxSettings />
      <UserSettings />
      <AuditSettings />
    </div>
  )
}
