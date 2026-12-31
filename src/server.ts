import { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { remaining, requestSchema, type Studio } from './engine.ts'

const text = (value: string) => ({ type: 'text' as const, text: value })

export function createServer(studio: Studio): McpServer {
  const server = new McpServer({ name: 'imagenes-mcp', version: '1.0.0' })

  server.registerTool(
    'revisar_pedido',
    {
      title: 'Revisar un pedido de imagen',
      description: 'Muestra, sin generar ni gastar, la instrucción final con la guía de marca, si la imagen ya existe y cuántas quedan hoy. Úsala antes de generar_imagen.',
      inputSchema: requestSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (request) => {
      const p = await studio.plan(request)
      const verdict = p.banned.length
        ? `No se puede generar: la guía no permite ${p.banned.join(', ')}.`
        : p.existing
          ? `Ya existe como ${p.existing.archivo}: pedirla de nuevo no gasta.`
          : p.left
            ? `Se puede generar. ${remaining(p.left)} de ${studio.guide.porDia} hoy.`
            : `No se puede generar: ya se usaron las ${studio.guide.porDia} imágenes de hoy.`
      return { content: [text(`${verdict}\n\nInstrucción final:\n${p.instruccion}`)] }
    },
  )

  server.registerTool(
    'generar_imagen',
    {
      title: 'Generar una imagen',
      description: 'Genera una imagen con la guía de marca y la guarda con su ficha. Cuesta dinero y cuenta para el límite del día, salvo que la misma imagen ya exista.',
      inputSchema: requestSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async (request) => {
      try {
        const { entry, picture, reused, left } = await studio.generate(request)
        return {
          content: [
            { type: 'image' as const, data: picture.data, mimeType: picture.mimeType },
            text(`${reused ? 'Ya existía, sin gasto' : 'Imagen nueva'}: ${entry.archivo}. ${remaining(left)} hoy.\n\nInstrucción final:\n${entry.instruccion}`),
          ],
        }
      } catch (error) {
        return { isError: true, content: [text(error instanceof Error ? error.message : 'No se pudo generar la imagen')] }
      }
    },
  )

  server.registerTool(
    'listar_imagenes',
    {
      title: 'Listar las imágenes guardadas',
      description: 'Lista las últimas imágenes con su idea, modelo y fecha.',
      inputSchema: z.object({ cantidad: z.number().int().min(1).max(50).default(10) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ cantidad }) => {
      const last = (await studio.entries()).slice(-cantidad).reverse()
      return { content: [text(last.length ? last.map((e) => `${e.archivo} · ${e.dia} · ${e.modelo} · ${e.idea}`).join('\n') : 'Todavía no hay imágenes.')] }
    },
  )
  return server
}
