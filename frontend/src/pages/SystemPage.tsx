import { PawPrint } from 'lucide-react'
import { ConnectionCheck } from '@/features/system/ConnectionCheck'

export function SystemPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-canvas px-4 py-10 text-ink">
      <div className="w-full max-w-[30rem]">
        <h1 className="mb-7 flex items-center justify-center gap-3 text-4xl font-semibold tracking-tight sm:text-5xl">
          <PawPrint aria-hidden="true" className="size-[1em] -rotate-12 text-accent" />
          Two-To
        </h1>
        <ConnectionCheck />
      </div>
    </main>
  )
}
