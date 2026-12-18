/**
 * Utilitários globais para normalização, deduplicação e ordenação de tamanhos e
 * versões/sabores de bebidas (e produtos com variantes) em todo o sistema.
 */

export function stripAccentsLower(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function parseVolumeMl(label: string): number {
  const m = String(label || '')
    .toLowerCase()
    .replace(',', '.')
    .match(/([\d.]+)\s*(ml|l|litro|litros)\b/)
  if (!m) return Number.MAX_SAFE_INTEGER
  const num = parseFloat(m[1])
  if (Number.isNaN(num)) return Number.MAX_SAFE_INTEGER
  return m[2].startsWith('l') ? num * 1000 : num
}

export function sortAndDedupeSizeVariants<T extends { label: string }>(variants: T[]): T[] {
  const seen = new Set<string>()
  const unique: T[] = []
  for (const v of variants) {
    const cleanLabel = String(v.label || '').trim()
    if (!cleanLabel) continue
    const key = stripAccentsLower(cleanLabel).replace(/\s+/g, '')
    if (seen.has(key)) continue
    seen.add(key)
    unique.push({ ...v, label: cleanLabel })
  }
  return unique.sort((a, b) => parseVolumeMl(a.label) - parseVolumeMl(b.label))
}

/**
 * Normaliza uma versão/sabor de bebida removendo prefixos redundantes do nome do produto
 * (ex: "pepsi zero" em "pepsi" -> "Zero", "guaraná zero" em "guarana" -> "Zero")
 * e padronizando sinônimos comuns ("sem açucar" -> "Sem Açúcar", "com açucar" -> "Normal").
 */
export function normalizeDrinkFlavor(raw: string, productName?: string): string {
  let clean = String(raw || '').trim().replace(/\s+/g, ' ')
  if (!clean) return ''

  // Remove prefixo redundante com o nome do produto (ex: "pepsi zero" -> "zero")
  if (productName) {
    const cleanProd = productName.trim()
    const normProd = stripAccentsLower(cleanProd)
    const normRaw = stripAccentsLower(clean)
    if (normProd.length >= 3 && normRaw.startsWith(normProd + ' ')) {
      const stripped = clean.slice(cleanProd.length).trim().replace(/^[-·:]\s*/, '')
      if (stripped) clean = stripped
    }
  }

  const norm = stripAccentsLower(clean)
  if (
    norm === 'sem acucar' ||
    norm === 'zero acucar' ||
    norm === 'sem-acucar' ||
    norm === 'zero-acucar'
  ) {
    return 'Sem Açúcar'
  }
  if (
    norm === 'com acucar' ||
    norm === 'com-acucar' ||
    norm === 'normal' ||
    norm === 'normal (com acucar)'
  ) {
    return 'Normal'
  }
  if (norm === 'zero') {
    return 'Zero'
  }

  // Capitaliza primeira letra se tudo estiver em minúsculas
  if (clean === clean.toLowerCase()) {
    return clean.charAt(0).toUpperCase() + clean.slice(1)
  }
  return clean
}

/**
 * Normaliza e remove duplicatas (sem diferenciar maiúsculas/acentos) de single_options.
 * Para bebidas (`isDrink = true`), também limpa prefixos redundantes e sinônimos.
 */
export function normalizeSingleOptions(
  rawList: unknown[],
  productName?: string,
  isDrink = true,
): string[] {
  if (!Array.isArray(rawList)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of rawList) {
    const rawStr = String(item ?? '').trim()
    if (!rawStr) continue
    const val = isDrink ? normalizeDrinkFlavor(rawStr, productName) : rawStr
    if (!val) continue
    const key = stripAccentsLower(val)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(val)
  }
  return out
}
