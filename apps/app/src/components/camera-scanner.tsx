import type { IScannerControls } from '@zxing/browser'
import { Camera, Loader2, ScanBarcode } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Modal } from './modal'

interface CameraScannerProps {
  readonly open: boolean
  readonly onClose: () => void
  readonly onDetected: (barcode: string) => void
}

type ScannerStatus = 'starting' | 'scanning' | 'error'

function cameraErrorMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') {
      return 'Izin kamera ditolak. Izinkan akses kamera di browser lalu coba lagi.'
    }
    if (error.name === 'NotFoundError') {
      return 'Kamera tidak ditemukan di perangkat ini.'
    }
    if (error.name === 'NotReadableError') {
      return 'Kamera sedang dipakai aplikasi lain.'
    }
  }
  if (error instanceof Error && /not supported/i.test(error.message)) {
    return 'Kamera tidak tersedia di browser ini. Gunakan scanner HID atau ketik barcode manual.'
  }
  return error instanceof Error ? error.message : 'Kamera tidak bisa dibuka.'
}

export function CameraScanner({ open, onClose, onDetected }: CameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const controlsRef = useRef<IScannerControls | null>(null)
  const handledRef = useRef(false)
  const detectedRef = useRef(onDetected)
  const [status, setStatus] = useState<ScannerStatus>('starting')
  const [error, setError] = useState<string | null>(null)
  const [manual, setManual] = useState('')

  useEffect(() => {
    detectedRef.current = onDetected
  }, [onDetected])

  useEffect(() => {
    if (!open) return

    handledRef.current = false
    setStatus('starting')
    setError(null)
    setManual('')

    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('error')
      setError('Browser ini tidak mendukung akses kamera. Gunakan scanner HID atau ketik manual.')
      return
    }

    let cancelled = false

    async function start() {
      try {
        const { BrowserMultiFormatReader } = await import('@zxing/browser')
        if (cancelled) return
        const reader = new BrowserMultiFormatReader(undefined, {
          delayBetweenScanAttempts: 150,
        })
        const controls = await reader.decodeFromConstraints(
          {
            video: { facingMode: { ideal: 'environment' } },
            audio: false,
          },
          videoRef.current ?? undefined,
          (result) => {
            if (!result || handledRef.current) return
            const text = result.getText().trim()
            if (text.length === 0) return
            handledRef.current = true
            detectedRef.current(text)
          },
        )
        if (cancelled) {
          controls.stop()
          return
        }
        controlsRef.current = controls
        setStatus('scanning')
      } catch (cause) {
        if (cancelled) return
        setStatus('error')
        setError(cameraErrorMessage(cause))
      }
    }

    void start()

    return () => {
      cancelled = true
      controlsRef.current?.stop()
      controlsRef.current = null
    }
  }, [open])

  function handleManualSubmit() {
    const value = manual.trim()
    if (value.length === 0) return
    handledRef.current = true
    detectedRef.current(value)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Scan barcode"
      description="Arahkan kamera ke barcode produk."
    >
      <div className="space-y-3 px-4 py-4">
        <div className="relative overflow-hidden rounded-card border border-line bg-ink/90">
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            aria-label="Pratinjau kamera"
            className="aspect-[4/3] w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-6 rounded-control border-2 border-surface/70" />
          {status === 'starting' && (
            <div className="absolute inset-0 grid place-items-center bg-ink/50 text-surface">
              <span className="inline-flex items-center gap-2 text-sm">
                <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={1.75} />
                Membuka kamera…
              </span>
            </div>
          )}
          {status === 'scanning' && (
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 bg-ink/60 px-3 py-2 text-xs text-surface">
              <Camera aria-hidden className="size-3.5" strokeWidth={1.75} />
              Mencari barcode…
            </div>
          )}
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-control bg-danger-soft px-3 py-2 text-xs leading-5 text-danger"
          >
            {error}
          </p>
        )}

        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault()
            handleManualSubmit()
          }}
        >
          <label className="block">
            <span className="text-xs font-medium text-muted">Barcode manual</span>
            <div className="mt-1 flex gap-2">
              <input
                value={manual}
                onChange={(event) => setManual(event.target.value)}
                autoComplete="off"
                inputMode="numeric"
                aria-label="Barcode manual"
                placeholder="Contoh: 8991002100059"
                className="h-10 min-w-0 flex-1 rounded-control border border-line bg-surface px-3 text-sm tabular focus:border-accent focus:outline-none"
              />
              <button
                type="submit"
                disabled={manual.trim().length === 0}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-control bg-accent px-3 text-sm font-semibold text-surface hover:bg-accent-strong disabled:opacity-60"
              >
                <ScanBarcode aria-hidden className="size-4" strokeWidth={1.75} />
                Cari
              </button>
            </div>
          </label>
        </form>

        <p className="text-[11px] leading-5 text-faint">
          Kamera memerlukan HTTPS atau localhost. Kalau kamera tidak tersedia, scanner HID dan input
          manual tetap bisa dipakai.
        </p>
      </div>
    </Modal>
  )
}
