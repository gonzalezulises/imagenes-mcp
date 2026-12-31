/** El servidor MCP real, conectado a un cliente dentro de la página. Solo cambian quien dibuja y dónde se guarda. */
import { Client, InMemoryTransport } from '@modelcontextprotocol/client'
import example from '../ejemplos/guia.json'
import { createStudio, guideSchema, type Entry, type Painter, type Picture, type Store } from './engine.ts'
import { createServer } from './server.ts'

export const guide = guideSchema.parse(example)

/** Dibujo de prueba: formas con la paleta de la guía. No interpreta la idea. */
const sketch: Painter = {
  model: 'dibujo-de-prueba',
  async paint(prompt, request) {
    const [w, h] = request.proporcion.split(':').map((n) => Number(n) * 100) as [number, number]
    let seed = [...prompt].reduce((s, c) => (Math.imul(s, 31) + c.codePointAt(0)!) | 0, 7)
    const next = (max: number) => {
      seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) | 0
      return ((seed >>> 0) / 4294967296) * max
    }
    const colors = guide.colores
    const unit = Math.min(w, h)
    const first = Math.floor(next(colors.length))
    const color = (i: number) => colors[(first + 1 + (i % (colors.length - 1))) % colors.length]
    const shapes = Array.from({ length: 6 }, (_, i) => {
      const size = unit * (0.62 - i * 0.08)
      const x = next(w)
      const y = next(h)
      const kind = Math.floor(next(3))
      if (kind === 0) return `<circle cx="${x}" cy="${y}" r="${size / 2}" fill="${color(i)}"/>`
      if (kind === 1) return `<rect x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size}" fill="${color(i)}"/>`
      return `<path d="M${x - size / 2} ${y}a${size / 2} ${size / 2} 0 0 1 ${size} 0z" fill="${color(i)}"/>`
    })
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${colors[first]}"/>${shapes.join('')}</svg>`
    return { data: btoa(svg), mimeType: 'image/svg+xml' }
  },
}

function memory(): Store {
  const entries: Entry[] = []
  const pictures = new Map<string, Picture>()
  const spending: string[] = []
  return {
    entries: async () => entries,
    read: async (e) => pictures.get(e.id)!,
    async save(entry, picture) {
      const saved = { ...entry, archivo: `${entry.id}.svg` }
      entries.push(saved)
      pictures.set(entry.id, picture)
      return saved
    },
    spent: async (day) => spending.filter((d) => d === day).length,
    spend: async (day) => void spending.push(day),
  }
}

export type Reply = { error: boolean; text: string; image: string | null; result: unknown }
export type Call = (name: string, args: Record<string, unknown>) => Promise<Reply>

export async function start(): Promise<Call> {
  const studio = createStudio({ guide, painter: sketch, store: memory(), today: () => new Date().toLocaleDateString('sv') })
  const [near, far] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'demo', version: '1.0.0' })
  await createServer(studio).connect(far)
  await client.connect(near)
  return async (name, args) => {
    const result = await client.callTool({ name, arguments: args })
    const blocks = result.content as { type: string; text?: string; data?: string; mimeType?: string }[]
    const image = blocks.find((b) => b.type === 'image')
    return {
      error: result.isError === true,
      text: blocks.map((b) => b.text ?? '').join(''),
      image: image ? `data:${image.mimeType};base64,${image.data}` : null,
      result: { ...result, content: blocks.map((b) => (b.data ? { ...b, data: `${b.data.slice(0, 24)}… (${b.data.length} caracteres)` } : b)) },
    }
  }
}
