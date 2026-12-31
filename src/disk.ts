import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Entry, Store } from './engine.ts'

const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
const lines = async (path: string) => {
  try {
    return (await readFile(path, 'utf8')).split('\n').filter(Boolean)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    // Cualquier otra falla detiene el pedido: leer «cero gastadas» por error quitaría el límite.
    throw error
  }
}

/** Una carpeta con las imágenes, `registro.jsonl` con sus fichas y `gasto.log` con un día por intento. */
export async function disk(folder: string): Promise<Store> {
  await mkdir(folder, { recursive: true })
  const log = join(folder, 'registro.jsonl')
  const spending = join(folder, 'gasto.log')
  return {
    entries: async () => (await lines(log)).map((l) => JSON.parse(l) as Entry),
    read: async (e) => ({
      data: (await readFile(join(folder, e.archivo))).toString('base64'),
      mimeType: Object.keys(TYPES).find((t) => e.archivo.endsWith(`.${TYPES[t]}`))!,
    }),
    async save(entry, picture) {
      const extension = TYPES[picture.mimeType]
      if (!extension) throw new Error(`Formato de imagen no admitido: ${picture.mimeType}`)
      // El nombre sale de la huella: quien llama no puede elegir la ruta.
      const saved = { ...entry, archivo: `${entry.id}.${extension}` }
      await writeFile(join(folder, saved.archivo), Buffer.from(picture.data, 'base64'))
      await appendFile(log, `${JSON.stringify(saved)}\n`)
      return saved
    },
    spent: async (day) => (await lines(spending)).filter((l) => l === day).length,
    spend: (day) => appendFile(spending, `${day}\n`),
  }
}
