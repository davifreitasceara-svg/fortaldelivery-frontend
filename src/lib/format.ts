export function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

export function parseReaisToCents(input: string): number {
  const cleaned = input.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')
  const num = Number.parseFloat(cleaned)
  if (Number.isNaN(num)) return 0
  return Math.round(num * 100)
}

export function statusColor(status: number): string {
  switch (status) {
    case 1:
      return 'bg-amber-100 text-amber-800 border-amber-200'
    case 2:
    case 8:
      return 'bg-sky-100 text-sky-800 border-sky-200'
    case 3:
    case 11:
      return 'bg-indigo-100 text-indigo-800 border-indigo-200'
    case 12:
      return 'bg-violet-100 text-violet-800 border-violet-200'
    case 4:
    case 6:
      return 'bg-emerald-100 text-emerald-800 border-emerald-200'
    case 5:
      return 'bg-rose-100 text-rose-800 border-rose-200'
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200'
  }
}
