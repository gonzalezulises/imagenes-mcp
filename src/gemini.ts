import { z } from 'zod'
import type { Painter } from './engine.ts'

const MODEL = 'gemini-nano-banana-3'
const responseSchema = z.object({
  status: z.string(),
  steps: z.array(z.object({ type: z.string(), content: z.array(z.object({ type: z.string(), data: z.string().optional(), mime_type: z.string().optional() })).optional() })),
})

/** API Interactions de Gemini: https://aistudio.google.com/docs/image-generation */
export function gemini(key: string, call: typeof fetch = fetch): Painter {
  return {
    model: MODEL,
    async paint(prompt, request) {
      const response = await call('https://generativelanguage.googleapis.com/v1beta/interactions', {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json', 'Api-Revision': '2026-05-20' },
        body: JSON.stringify({ model: MODEL, input: prompt, response_format: { type: 'image', mime_type: 'image/jpeg', aspect_ratio: request.proporcion, image_size: request.tamano } }),
        signal: AbortSignal.timeout(120_000),
      })
      // El cuerpo del error puede repetir datos del pedido: solo se informa el código.
      if (!response.ok) throw new Error(`Gemini respondió con el código ${response.status}`)
      const { status, steps } = responseSchema.parse(await response.json())
      const image = steps.flatMap((s) => (s.type === 'model_output' ? (s.content ?? []) : [])).find((c) => c.type === 'image' && c.data)
      if (!image?.data) throw new Error(`Gemini no devolvió una imagen (estado: ${status})`)
      return { data: image.data, mimeType: image.mime_type ?? 'image/jpeg' }
    },
  }
}
