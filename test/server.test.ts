import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Client, InMemoryTransport } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { disk } from '../src/disk.ts'
import { banned, createStudio, guideSchema, prompt, type Painter } from '../src/engine.ts'
import { gemini } from '../src/gemini.ts'
import { createServer } from '../src/server.ts'

const guide = guideSchema.parse(JSON.parse(readFileSync('ejemplos/guia.json', 'utf8')))
const idea = 'Una taza de café sobre una mesa redonda'
const PNG = 'iVBORw0KGgo='

async function setup(paint: Painter['paint'] = async () => ({ data: PNG, mimeType: 'image/png' })) {
  const folder = await mkdtemp(join(tmpdir(), 'imagenes-'))
  const calls: string[] = []
  let day = '2026-12-31'
  const painter: Painter = { model: 'prueba', paint: (p, r) => (calls.push(p), paint(p, r)) }
  const studio = createStudio({ guide, painter, store: await disk(folder), today: () => day })
  const [a, b] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'prueba', version: '1.0.0' })
  await createServer(studio).connect(b)
  await client.connect(a)
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: args })
    const content = result.content as { type: string; text?: string; data?: string }[]
    return { error: result.isError === true, content, text: content.map((c) => c.text ?? '').join('') }
  }
  return { folder, calls, client, call, setDay: (d: string) => (day = d) }
}

test('publica tres herramientas y solo generar no es de lectura', async () => {
  const { tools } = await (await setup()).client.listTools()
  assert.deepEqual(tools.filter((t) => !t.annotations?.readOnlyHint).map((t) => t.name), ['generar_imagen'])
  assert.equal(tools.length, 3)
})

test('la guía de marca entra en cada pedido', () => {
  const text = prompt(guide, { idea, proporcion: '1:1', tamano: '1K' })
  for (const piece of [idea, guide.estilo, ...guide.colores, ...guide.evitar]) assert.ok(text.includes(piece))
})

test('revisar no genera ni gasta', async () => {
  const s = await setup()
  assert.match((await s.call('revisar_pedido', { idea })).text, /Quedan 3 de 3/)
  assert.equal(s.calls.length, 0)
  assert.deepEqual(await readdir(s.folder), [])
})

test('la misma imagen no se paga dos veces', async () => {
  const s = await setup()
  const first = await s.call('generar_imagen', { idea })
  assert.equal(first.content[0]!.data, PNG)
  assert.match((await s.call('generar_imagen', { idea })).text, /Ya existía, sin gasto.*Quedan 2/)
  assert.equal(s.calls.length, 1)
  await s.call('generar_imagen', { idea, proporcion: '16:9' })
  assert.equal(s.calls.length, 2)
})

test('dos pedidos iguales a la vez generan una sola imagen', async () => {
  const s = await setup()
  await Promise.all([s.call('generar_imagen', { idea }), s.call('generar_imagen', { idea })])
  assert.equal(s.calls.length, 1)
})

test('el límite se respeta aunque lleguen juntos y se renueva al día siguiente', async () => {
  const s = await setup()
  const all = await Promise.all([1, 2, 3, 4, 5].map((n) => s.call('generar_imagen', { idea: `${idea} número ${n}` })))
  assert.deepEqual(all.map((r) => r.error), [false, false, false, true, true])
  assert.equal(s.calls.length, 3)
  s.setDay('2027-01-01')
  assert.equal((await s.call('generar_imagen', { idea: `${idea} número 4` })).error, false)
})

test('una llamada fallida cuenta para el límite y no deja ficha', async () => {
  const s = await setup(async () => { throw new Error('caída') })
  assert.deepEqual(await s.call('generar_imagen', { idea }).then((r) => [r.error, r.text]), [true, 'caída'])
  assert.match((await s.call('revisar_pedido', { idea })).text, /Quedan 2 de 3/)
  assert.deepEqual(await readdir(s.folder), ['gasto.log'])
})

test('una palabra prohibida detiene el pedido antes de gastar', async () => {
  assert.deepEqual(banned(guide, 'El LOGÓ de la tienda'), ['logo'])
  assert.deepEqual(banned(guide, 'Una taza con logotipos y unos logos'), ['logo', 'logotipo'])
  assert.deepEqual(banned(guide, 'Una clase de logopedia'), [])
  const s = await setup()
  assert.match((await s.call('generar_imagen', { idea: 'Una taza con un logotipo grande' })).text, /no permite: logotipo/)
  assert.equal(s.calls.length, 0)
})

test('el archivo se llama como su huella y la ficha guarda la instrucción', async () => {
  const s = await setup()
  await s.call('generar_imagen', { idea: '../../fuera de la carpeta' })
  const entry = JSON.parse(await readFile(join(s.folder, 'registro.jsonl'), 'utf8'))
  assert.match(entry.archivo, /^[0-9a-f]{12}\.png$/)
  assert.ok((await readdir(s.folder)).includes(entry.archivo))
  assert.ok(entry.instruccion.includes(guide.estilo))
})

test('argumentos inválidos no llegan al generador', async () => {
  const s = await setup()
  assert.ok((await s.call('generar_imagen', { idea, proporcion: '7:3' })).error)
  assert.ok((await s.call('generar_imagen', { idea: 'corta' })).error)
  assert.equal(s.calls.length, 0)
})

test('Gemini: arma el pedido, lee la imagen y no filtra la clave en los errores', async () => {
  let sent: { headers: Record<string, string>; body: string } | undefined
  const ok = gemini('clave-de-prueba', (async (_: string, init: typeof sent) => {
    sent = init
    return Response.json({ status: 'completed', steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'image', data: PNG, mime_type: 'image/jpeg' }] }] })
  }) as unknown as typeof fetch)
  const request = { idea, proporcion: '16:9', tamano: '2K' } as const
  assert.deepEqual(await ok.paint('texto', request), { data: PNG, mimeType: 'image/jpeg' })
  assert.deepEqual(JSON.parse(sent!.body).response_format, { type: 'image', mime_type: 'image/jpeg', aspect_ratio: '16:9', image_size: '2K' })
  const bad = gemini('clave-de-prueba', (async () => new Response('clave-de-prueba', { status: 403 })) as unknown as typeof fetch)
  await assert.rejects(bad.paint('texto', request), (e: Error) => e.message.includes('403') && !e.message.includes('clave'))
})

test('el servidor arranca por stdio y responde a un cliente', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'imagenes-'))
  const client = new Client({ name: 'prueba', version: '1.0.0' })
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ['src/cli.ts', 'ejemplos/guia.json', folder], env: { GEMINI_API_KEY: 'clave-de-prueba' } }))
  const result = await client.callTool({ name: 'revisar_pedido', arguments: { idea } })
  assert.match(JSON.stringify(result.content), /Quedan 3 de 3/)
  await client.close()
})
