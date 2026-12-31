import { useRef, useState, type ReactNode } from 'react'
import { guide, start, type Call, type Reply } from './demo.ts'
import { RATIOS } from './engine.ts'

type Line = { id: number; name: string; args: Record<string, unknown>; reply: Reply }
type Shot = { file: string; idea: string; ratio: string; image: string }

const IDEAS = [
  { label: 'Pedido normal', text: 'Una taza de café humeante sobre una mesa redonda, vista desde arriba' },
  { label: 'Pedido que la guía no permite', text: 'Una taza de café con el logotipo de la tienda en grande' },
]
const NAMES: Record<string, string> = { revisar_pedido: 'Revisión', generar_imagen: 'Generación' }

const refused = (r: Reply) => r.error || r.text.startsWith('No se puede')
const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="block">
    <h3>{title}</h3>
    {children}
  </div>
)

export function App() {
  const [idea, setIdea] = useState(IDEAS[0]!.text)
  const [ratio, setRatio] = useState<string>('4:3')
  const [lines, setLines] = useState<Line[]>([])
  const [shots, setShots] = useState<Shot[]>([])
  const [left, setLeft] = useState(guide.porDia)
  const [busy, setBusy] = useState(false)
  const call = useRef<Promise<Call> | null>(null)
  const [fresh, setFresh] = useState(false)
  const answer = useRef<HTMLElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const short = idea.trim().length < 10

  /** Un pedido distinto deja sin vigencia la respuesta anterior. */
  const ask = (text: string, proportion: string) => {
    setIdea(text)
    setRatio(proportion)
    setFresh(false)
  }
  const send = async (name: string) => {
    if (busy || short) return
    setBusy(true)
    const args = { idea, proporcion: ratio }
    let reply: Reply
    try {
      reply = await (await (call.current ??= start()))(name, args)
    } catch (error) {
      call.current = null
      reply = { error: true, text: 'El servidor de la demo no respondió. Vuelve a intentarlo.', image: null, result: String(error) }
    }
    setLines((all) => [{ id: all.length + 1, name, args, reply }, ...all])
    const rest = reply.text.match(/Quedan? (\d+)/)
    if (rest) setLeft(Number(rest[1]))
    const file = reply.text.match(/[0-9a-f]{12}\.\w+/)?.[0]
    if (reply.image && file) setShots((all) => (all.some((s) => s.file === file) ? all : [{ file, idea, ratio, image: reply.image! }, ...all]))
    setFresh(true)
    setBusy(false)
    // En pantallas angostas la respuesta queda debajo del formulario.
    if (matchMedia('(max-width: 860px)').matches)
      requestAnimationFrame(() => answer.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }))
  }
  const reset = () => {
    call.current = null
    setLines([])
    setShots([])
    setLeft(guide.porDia)
    ask(IDEAS[0]!.text, '4:3')
    field.current?.focus()
  }
  const last = fresh ? lines[0] : undefined
  const instruction = last?.reply.text.split('Instrucción final:\n')[1]

  return (
    <>
      <header className="top">
        <div className="wrap">
          <div>
            <h1>Imágenes por MCP</h1>
            <p>Un conector para que un asistente de IA genere imágenes sin salirse de la guía de marca ni del límite diario. Aquí haces tú los pedidos que haría el asistente.</p>
          </div>
          <p className="left"><strong>{left}</strong> <span>de {guide.porDia} imágenes disponibles hoy</span></p>
        </div>
      </header>

      <main className="wrap">
        <div className="cols">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void send('generar_imagen')
            }}
          >
            <h2>Pedido</h2>
            <div className="acts">
              {IDEAS.map((x) => <button type="button" className="ghost" key={x.label} onClick={() => ask(x.text, ratio)}>{x.label}</button>)}
            </div>
            <label className="field">
              Qué debe mostrar la imagen
              <textarea rows={4} maxLength={600} value={idea} aria-describedby="ayuda" ref={field} onChange={(e) => ask(e.target.value, ratio)} />
            </label>
            <p id="ayuda" className={short ? 'flag' : 'sub'}>{short ? 'Escribe al menos 10 caracteres.' : 'El estilo y los colores los agrega el conector.'}</p>
            <fieldset>
              <legend>Proporción</legend>
              {RATIOS.map((r) => (
                <label key={r}><input type="radio" name="proporcion" className="sr" checked={r === ratio} onChange={() => ask(idea, r)} />{r}</label>
              ))}
            </fieldset>
            <div className="acts">
              <button className="primary" disabled={short}>Generar</button>
              <button type="button" className="ghost" disabled={short} onClick={() => void send('revisar_pedido')}>Revisar sin gastar</button>
            </div>
          </form>

          <section ref={answer} className="result" aria-labelledby="respuesta">
            <h2 id="respuesta">Respuesta del conector</h2>
            <div role="status" className="answer">
              {last ? <p className={refused(last.reply) ? 'flag' : 'ok'}>{last.reply.text.split('\n\n')[0]}</p> : <p>{lines.length ? 'Pulsa «Generar» para enviar este pedido.' : 'Genera el pedido de ejemplo, repítelo igual y prueba después el que la guía no permite.'}</p>}
            </div>
            {last?.reply.image && (
              <figure>
                <img src={last.reply.image} alt={`Dibujo de prueba con la paleta de ${guide.marca}`} />
                <figcaption className="sub">Dibujo de prueba: usa la paleta, pero no representa la idea. El programa completo genera la imagen con Gemini.</figcaption>
              </figure>
            )}
            {instruction ? (
              <Block title={last!.name === 'generar_imagen' ? 'Instrucción enviada, con la guía de marca' : 'Instrucción que se enviaría, con la guía de marca'}>
                <pre>{instruction}</pre>
              </Block>
            ) : (
              <Block title="Guía de marca">
              <dl>
                <dt>Marca</dt><dd>{guide.marca} (ficticia)</dd>
                <dt>Estilo</dt><dd>{guide.estilo}</dd>
                <dt>Paleta</dt><dd className="swatches">{guide.colores.map((c) => <span key={c}><i style={{ background: c }} />{c}</span>)}</dd>
                <dt>Evita</dt><dd>{guide.evitar.join(', ')}</dd>
                <dt>Detiene el pedido</dt><dd>{guide.prohibido.join(', ')}</dd>
              </dl>
              </Block>
            )}
          </section>
        </div>

        {lines.length > 0 && (
          <>
            {shots.length > 0 && (
              <section aria-labelledby="guardadas">
                <h2 id="guardadas">Imágenes guardadas</h2>
                <ul className="shots">
                  {shots.map((s) => (
                    <li key={s.file}>
                      <div><img src={s.image} alt="" /></div>
                      <b>{s.file}</b>
                      <span className="sub">{s.idea}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section aria-labelledby="mensajes">
              <div className="head">
                <h2 id="mensajes">Mensajes MCP</h2>
                <button type="button" className="ghost" onClick={reset}>Empezar de nuevo</button>
              </div>
              <ul className="log">
                {lines.map((l) => (
                  <li key={l.id}>
                    <details>
                      <summary>
                        <b>{l.id}. {NAMES[l.name]}</b>
                        <span className={refused(l.reply) ? 'flag' : 'sub'}>{l.reply.text.split('\n\n')[0]}</span>
                      </summary>
                      <div className="pair">
                        <div><h3>Pedido</h3><pre tabIndex={0}>{JSON.stringify({ name: l.name, arguments: l.args }, null, 2)}</pre></div>
                        <div><h3>Respuesta</h3><pre tabIndex={0}>{JSON.stringify(l.reply.result, null, 2)}</pre></div>
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </main>

      <footer className="wrap foot">
        <p>
          Demo de <a href="https://gonzalezulises.github.io/">Ulises González</a> ·{' '}
          <a href="https://github.com/gonzalezulises/imagenes-mcp">Código en GitHub</a>
        </p>
        <p>El servidor MCP corre dentro de esta página. No llama a ningún servicio ni guarda lo que escribes.</p>
      </footer>
    </>
  )
}
