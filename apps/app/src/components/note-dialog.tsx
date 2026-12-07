import { useEffect, useState } from 'react'
import { Modal } from './modal'

interface NoteDialogProps {
  readonly open: boolean
  readonly onClose: () => void
  readonly title: string
  readonly initial?: string
  readonly onSave: (note: string | undefined) => void
}

export function NoteDialog({ open, onClose, title, initial, onSave }: NoteDialogProps) {
  const [value, setValue] = useState('')

  useEffect(() => {
    if (open) setValue(initial ?? '')
  }, [open, initial])

  function save() {
    const note = value.trim()
    onSave(note.length > 0 ? note : undefined)
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title={title} description="Catatan untuk baris ini.">
      <form
        className="flex flex-col gap-4 overflow-y-auto px-4 py-4"
        onSubmit={(event) => {
          event.preventDefault()
          save()
        }}
      >
        <label className="block">
          <span className="text-xs font-medium text-muted">Catatan (opsional)</span>
          <textarea
            value={value}
            onChange={(event) => setValue(event.target.value)}
            rows={3}
            maxLength={160}
            placeholder="Contoh: tanpa sambal, bungkus terpisah"
            className="mt-1 w-full resize-none rounded-control border border-line bg-surface px-3 py-2 text-sm leading-6 placeholder:text-faint focus:border-accent focus:outline-none"
          />
        </label>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-11 flex-1 rounded-control border border-line bg-surface text-sm font-medium hover:bg-surface-muted"
          >
            Batal
          </button>
          <button
            type="submit"
            className="h-11 flex-1 rounded-control bg-accent text-sm font-semibold text-surface hover:bg-accent-strong"
          >
            Simpan
          </button>
        </div>
      </form>
    </Modal>
  )
}
