export function PlaceholderPage({ title, description }: { title: string; description: string }) {
  return (
    <div className="px-4 py-12 md:px-6 md:py-16">
      <div className="max-w-xl">
        <p className="text-xs text-muted">Segera</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm leading-6 text-muted">{description}</p>
      </div>
    </div>
  )
}
