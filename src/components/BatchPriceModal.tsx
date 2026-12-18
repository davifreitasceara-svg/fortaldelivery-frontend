import { FormEvent, useMemo, useState } from 'react'
import { ArrowRight, Percent, Sparkles, X } from 'lucide-react'
import { Product } from '../lib/api'
import { formatBRL, parseReaisToCents } from '../lib/format'

export function BatchPriceModal({
  selectedProducts,
  isPending,
  onClose,
  onConfirm,
}: {
  selectedProducts: Product[]
  isPending: boolean
  onClose: () => void
  onConfirm: (params: {
    percent: number
    delta_cents: number
    round_90: boolean
  }) => void
}) {
  const [mode, setMode] = useState<'percent' | 'fixed'>('percent')
  const [percentVal, setPercentVal] = useState('10')
  const [fixedVal, setFixedVal] = useState('2,00')
  const [direction, setDirection] = useState<1 | -1>(1)
  const [round90, setRound90] = useState(true)

  const calcNext = (cur: number) => {
    const pct = mode === 'percent' ? (Number(percentVal.replace(',', '.')) || 0) * direction : 0
    const delta = mode === 'fixed' ? parseReaisToCents(fixedVal) * direction : 0
    let next = Math.round(cur * (1 + pct / 100)) + delta
    if (next < 0) next = 0
    if (round90 && next > 0) {
      next = Math.floor(next / 100) * 100 + 90
    }
    return next
  }

  const previews = useMemo(
    () =>
      selectedProducts.slice(0, 6).map((p) => ({
        id: p.prd_id,
        name: p.prd_descr,
        before: p.prd_preco,
        after: calcNext(p.prd_preco),
      })),
    [selectedProducts, mode, percentVal, fixedVal, direction, round90],
  )

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    const pct = mode === 'percent' ? (Number(percentVal.replace(',', '.')) || 0) * direction : 0
    const delta = mode === 'fixed' ? parseReaisToCents(fixedVal) * direction : 0
    onConfirm({ percent: pct, delta_cents: delta, round_90: round90 })
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden animate-[fadeIn_0.15s_ease-out]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-r from-[#bd1826] to-[#e87238] px-6 py-4 flex items-center justify-between text-white">
          <div className="flex items-center gap-2.5">
            <Percent className="w-5 h-5" />
            <div>
              <h2 className="font-extrabold text-base leading-tight">
                Reajuste Inteligente de Preços
              </h2>
              <p className="text-xs text-white/80">
                Aplicando em {selectedProducts.length} produto
                {selectedProducts.length === 1 ? '' : 's'} selecionado
                {selectedProducts.length === 1 ? '' : 's'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Tipo e direção */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setDirection(1)}
              className={`py-2.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                direction === 1
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
              }`}
            >
              + Aumentar Preço
            </button>
            <button
              type="button"
              onClick={() => setDirection(-1)}
              className={`py-2.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                direction === -1
                  ? 'bg-rose-50 border-rose-300 text-[#bd1826]'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
              }`}
            >
              - Dar Desconto
            </button>
          </div>

          <div className="grid grid-cols-12 gap-3 items-end">
            <div className="col-span-5">
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                Tipo de Reajuste
              </label>
              <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setMode('percent')}
                  className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    mode === 'percent' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                  }`}
                >
                  % Porc.
                </button>
                <button
                  type="button"
                  onClick={() => setMode('fixed')}
                  className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    mode === 'fixed' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                  }`}
                >
                  R$ Fixo
                </button>
              </div>
            </div>

            <div className="col-span-7">
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                {mode === 'percent' ? 'Percentual (%)' : 'Valor (R$)'}
              </label>
              {mode === 'percent' ? (
                <input
                  value={percentVal}
                  onChange={(e) => setPercentVal(e.target.value)}
                  placeholder="10"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-bold outline-none focus:border-[#bd1826]"
                />
              ) : (
                <input
                  value={fixedVal}
                  onChange={(e) => setFixedVal(e.target.value)}
                  placeholder="2,00"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-bold outline-none focus:border-[#bd1826]"
                />
              )}
            </div>
          </div>

          {/* Arredondamento psicológico */}
          <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200/80 cursor-pointer">
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
              <div>
                <div className="text-xs font-extrabold text-slate-800">
                  Preço psicológico (,90)
                </div>
                <div className="text-[11px] text-slate-500">
                  Arredonda o final de todos os preços para ,90 (ex: R$ 24,90)
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={round90}
              onChange={(e) => setRound90(e.target.checked)}
              className="w-4 h-4 accent-[#bd1826]"
            />
          </label>

          {/* Prévia Antes -> Depois */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              Prévia da Alteração
            </div>
            <div className="space-y-1.5">
              {previews.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between text-xs gap-2"
                >
                  <span className="font-semibold text-slate-700 truncate">
                    {item.name}
                  </span>
                  <span className="inline-flex items-center gap-1.5 shrink-0 font-mono">
                    <span className="text-slate-400 line-through">
                      {formatBRL(item.before)}
                    </span>
                    <ArrowRight className="w-3 h-3 text-slate-400" />
                    <span className="font-extrabold text-emerald-600">
                      {formatBRL(item.after)}
                    </span>
                  </span>
                </div>
              ))}
              {selectedProducts.length > 6 && (
                <div className="text-[11px] text-slate-400 pt-1">
                  + {selectedProducts.length - 6} outro(s) produto(s)...
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#bd1826] to-[#e87238] text-white text-xs font-extrabold uppercase shadow-md shadow-rose-500/20 disabled:opacity-50 cursor-pointer"
            >
              {isPending ? 'Aplicando...' : 'Aplicar Reajuste'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
