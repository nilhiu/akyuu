import { DragDropProvider } from '@dnd-kit/react'

export function App() {
  return (
    <DragDropProvider>
      <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-3 px-6 py-16">
        <p className="text-xs font-medium tracking-widest text-muted-foreground uppercase">
          OpenAPI 3.1 Visual Builder
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">Akyuu</h1>
        <p className="text-sm text-muted-foreground">
          Static drag-and-drop specification workspace ready for feature slices.
        </p>
      </main>
    </DragDropProvider>
  )
}
