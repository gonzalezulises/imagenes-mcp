import { z } from 'zod'

export const RATIOS = ['1:1', '4:5', '3:4', '4:3', '16:9', '9:16'] as const
export const SIZES = ['1K', '2K'] as const

/** La guía visual de la marca. Se agrega a cada pedido; el modelo que llama no puede quitarla. */
export const guideSchema = z.object({
  marca: z.string().min(1),
  estilo: z.string().min(1),
  colores: z.array(z.string().regex(/^#[0-9a-f]{6}$/i)).min(1),
  evitar: z.array(z.string().min(1)),
  /** Palabras que detienen el pedido antes de gastar. */
  prohibido: z.array(z.string().min(1)),
  porDia: z.number().int().positive(),
})
export type Guide = z.infer<typeof guideSchema>

export const requestSchema = z.object({
  idea: z.string().trim().min(10).max(600).describe('Qué debe mostrar la imagen, en una o dos frases. No describas estilo ni colores: los pone la guía de marca.'),
  proporcion: z.enum(RATIOS).default('1:1'),
  tamano: z.enum(SIZES).default('1K'),
})
export type Request = z.infer<typeof requestSchema>

export type Picture = { data: string; mimeType: string }
export type Entry = { id: string; idea: string; instruccion: string; proporcion: string; tamano: string; modelo: string; dia: string; archivo: string }

/** Quien dibuja: la API de Gemini en el programa y un generador de prueba en la demo. */
export type Painter = { model: string; paint: (prompt: string, request: Request) => Promise<Picture> }
export type Store = {
  entries: () => Promise<Entry[]>
  read: (entry: Entry) => Promise<Picture>
  /** Guarda la imagen y su ficha juntas, y devuelve la ficha con el nombre del archivo. */
  save: (entry: Omit<Entry, 'archivo'>, picture: Picture) => Promise<Entry>
  /** Intentos cobrables del día. Se anotan antes de llamar, también si la llamada falla. */
  spent: (day: string) => Promise<number>
  spend: (day: string) => Promise<void>
}

export function prompt(guide: Guide, request: Request): string {
  return [
    request.idea,
    `Estilo: ${guide.estilo}.`,
    `Paleta: ${guide.colores.join(', ')}.`,
    guide.evitar.length ? `Evita: ${guide.evitar.join(', ')}.` : '',
  ].filter(Boolean).join('\n')
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
/** Compara palabras completas, en singular o plural: «logo» detiene «logos» pero no «logopedia». */
export function banned(guide: Guide, idea: string): string[] {
  const words = ` ${plain(idea).replace(/[^\p{L}\p{N}]+/gu, ' ')} `
  return guide.prohibido.filter((x) => ['', 's', 'es'].some((end) => words.includes(` ${plain(x)}${end} `)))
}

/** Mismo modelo, texto, proporción y tamaño dan la misma huella: es la misma imagen. */
export async function fingerprint(model: string, text: string, request: Request): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify([model, text, request.proporcion, request.tamano]))
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return [...hash.slice(0, 6)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const remaining = (n: number) => (n === 1 ? 'Queda 1' : `Quedan ${n}`)

export type Outcome = { entry: Entry; picture: Picture; reused: boolean; left: number }
export type Studio = ReturnType<typeof createStudio>

export function createStudio({ guide, painter, store, today }: { guide: Guide; painter: Painter; store: Store; today: () => string }) {
  // Los pedidos van en fila: dos a la vez podrían pasar el límite o pagar dos veces la misma imagen.
  let queue: Promise<unknown> = Promise.resolve()

  async function plan(request: Request) {
    const instruccion = prompt(guide, request)
    const id = await fingerprint(painter.model, instruccion, request)
    const existing = (await store.entries()).find((e) => e.id === id)
    return { id, instruccion, existing, banned: banned(guide, request.idea), left: Math.max(0, guide.porDia - (await store.spent(today()))) }
  }
  async function run(request: Request): Promise<Outcome> {
    const p = await plan(request)
    if (p.banned.length) throw new Error(`La guía de ${guide.marca} no permite: ${p.banned.join(', ')}. Cambia el texto y vuelve a intentarlo; no se gastó.`)
    if (p.existing) return { entry: p.existing, picture: await store.read(p.existing), reused: true, left: p.left }
    if (!p.left) throw new Error(`Se alcanzó el límite de ${guide.porDia} imágenes por día. Mañana se renueva; las ya guardadas se pueden pedir sin gasto.`)
    const dia = today()
    await store.spend(dia)
    const picture = await painter.paint(p.instruccion, request)
    const entry = await store.save({ id: p.id, idea: request.idea, instruccion: p.instruccion, proporcion: request.proporcion, tamano: request.tamano, modelo: painter.model, dia }, picture)
    return { entry, picture, reused: false, left: p.left - 1 }
  }
  return {
    guide,
    plan,
    entries: store.entries,
    generate(request: Request): Promise<Outcome> {
      const next = queue.then(() => run(request))
      queue = next.catch(() => {})
      return next
    },
  }
}
