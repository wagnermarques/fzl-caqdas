import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { decodeHtmlBytes, parseLegislationHtmlToBlocks } from '../src/services/legislation-utils.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const OUT_PATH = resolve(ROOT, 'public/data/legislacao/lei-12764-2012.json')

const PLANALTO_URL = 'https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2012/lei/l12764.htm'
const CAMARA_URL =
  'https://www2.camara.leg.br/legin/fed/lei/2012/lei-12764-27-dezembro-2012-774838-normaatualizada-pl.html'
const NORMAS_URL = 'https://normas.leg.br/?urn=urn:lex:br:federal:lei:2012-12-27;12764'

const CHROME_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

async function fetchWithRetry(url, attempts = 3) {
  let lastErr = null
  for (let i = 1; i <= attempts; i++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20000)
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': CHROME_UA,
          Accept: 'text/html,application/xhtml+xml'
        },
        signal: controller.signal
      })
      clearTimeout(timer)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const buf = new Uint8Array(await res.arrayBuffer())
      if (buf.byteLength < 2500) throw new Error(`Corpo inesperado (${buf.byteLength} bytes)`)
      return buf
    } catch (err) {
      clearTimeout(timer)
      lastErr = err
      console.warn(`Tentativa ${i}/${attempts} em ${url} falhou (${err.message}).`)
      if (i < attempts) await new Promise((r) => setTimeout(r, 3000))
    }
  }
  throw lastErr
}

async function fetchOfficialSource() {
  const candidates = [
    {
      url: PLANALTO_URL,
      label: 'Planalto — Presidência da República (texto oficial, domínio público)'
    },
    {
      url: CAMARA_URL,
      label: 'Câmara dos Deputados — Legislação Informatizada (texto consolidado, domínio público)'
    }
  ]

  let lastErr = null
  for (const candidate of candidates) {
    try {
      console.log(`Baixando Lei nº 12.764/2012 de ${candidate.url}...`)
      const bytes = await fetchWithRetry(candidate.url, 3)
      return { ...candidate, bytes }
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr
}

async function main() {
  const { url: usedUrl, label: sourceLabel, bytes } = await fetchOfficialSource()
  const html = decodeHtmlBytes(bytes)
  const { blocks } = parseLegislationHtmlToBlocks(html)

  if (!blocks.some((b) => /LEI N[º°o]\s*12\.764,\s*DE 27 DE DEZEMBRO DE 2012/i.test(b.text))) {
    throw new Error('Cabeçalho da LEI Nº 12.764, DE 27 DE DEZEMBRO DE 2012 não encontrado nos blocos extraídos.')
  }

  for (let i = 1; i <= 8; i++) {
    const re = new RegExp(`^Art\\.\\s*${i}(?:º|o|\\b)`, 'i')
    if (!blocks.some((b) => re.test(b.text))) {
      throw new Error(`Art. ${i} não encontrado nos blocos extraídos.`)
    }
  }

  const payload = {
    schema: 'caqdas-legislacao/v1',
    id: 'lei-12764-2012',
    docId: 'doc-lei-12764-2012',
    tipo: 'LEI',
    numero: '12764',
    ano: '2012',
    title:
      'Lei nº 12.764/2012 — Política Nacional de Proteção dos Direitos da Pessoa com Transtorno do Espectro Autista (Lei Berenice Piana)',
    ementa:
      'Institui a Política Nacional de Proteção dos Direitos da Pessoa com Transtorno do Espectro Autista; e altera o § 3º do art. 98 da Lei nº 8.112, de 11 de dezembro de 1990.',
    dataAssinatura: '27/12/2012',
    planaltoUrl: PLANALTO_URL,
    camaraUrl: CAMARA_URL,
    normasUrl: NORMAS_URL,
    sourceUrl: usedUrl,
    sourceLabel,
    fetchedAt: new Date().toISOString(),
    blockCount: blocks.length,
    blocks
  }

  mkdirSync(dirname(OUT_PATH), { recursive: true })
  writeFileSync(OUT_PATH, `${JSON.stringify(payload, null, 2)}\n`, 'utf-8')
  console.log(`Sucesso! ${blocks.length} blocos gravados em ${OUT_PATH} (fonte: ${usedUrl})`)
}

main().catch((err) => {
  console.error('Erro ao gerar lei-12764-2012.json:', err)
  process.exit(1)
})
