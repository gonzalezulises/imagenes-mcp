/** Servidor MCP por stdio. Uso: node src/cli.ts [guia.json] [carpeta]. La clave se lee de GEMINI_API_KEY. */
import { readFile } from 'node:fs/promises'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { disk } from './disk.ts'
import { createStudio, guideSchema } from './engine.ts'
import { gemini } from './gemini.ts'
import { createServer } from './server.ts'

const [guidePath = 'ejemplos/guia.json', folder = 'imagenes'] = process.argv.slice(2)
const key = process.env.GEMINI_API_KEY
if (!key) {
  // stdout es del protocolo: los avisos van a stderr.
  console.error('Falta GEMINI_API_KEY')
  process.exit(1)
}
const guide = guideSchema.parse(JSON.parse(await readFile(guidePath, 'utf8')))
const studio = createStudio({ guide, painter: gemini(key), store: await disk(folder), today: () => new Date().toLocaleDateString('sv') })
serveStdio(() => createServer(studio))
