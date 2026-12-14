import { PawPrint } from 'lucide-react'

export function IndexPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-canvas text-ink">
      <h1 className="flex items-center gap-3 text-4xl font-semibold tracking-tight sm:text-5xl">
        <PawPrint aria-hidden="true" className="size-[1em] -rotate-12 text-accent" />
        Two-To
      </h1>
    </main>
  )
}
