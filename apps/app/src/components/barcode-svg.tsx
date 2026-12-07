import JsBarcode from 'jsbarcode'
import { useEffect, useRef, useState } from 'react'
import { barcodeError, barcodeFormat } from '../lib/barcode'

interface BarcodeSvgProps {
  readonly value: string
  readonly className?: string
  readonly height?: number
  readonly displayValue?: boolean
}

export function BarcodeSvg({
  value,
  className,
  height = 36,
  displayValue = true,
}: BarcodeSvgProps) {
  const ref = useRef<SVGSVGElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!ref.current) return
    setFailed(false)
    try {
      JsBarcode(ref.current, value, {
        format: barcodeFormat(value),
        displayValue,
        height,
        width: 1.4,
        fontSize: 9,
        textMargin: 0,
        margin: 2,
        background: '#ffffff',
        lineColor: '#000000',
      })
    } catch {
      setFailed(true)
    }
  }, [value, height, displayValue])

  const error = barcodeError(value)
  if (error) return <p className="text-[10px] text-danger">{error}</p>
  if (failed) return <p className="text-[10px] text-danger">Barcode gagal dirender.</p>

  return <svg ref={ref} className={className} aria-label={`Barcode ${value}`} />
}
