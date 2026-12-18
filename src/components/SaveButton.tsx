import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, Loader2 } from 'lucide-react'

interface SaveButtonProps {
  onClick?: () => void
  type?: 'button' | 'submit'
  loading?: boolean
  disabled?: boolean
  label: string
  loadingLabel?: string
  savedLabel?: string
  hint?: string
  align?: 'left' | 'right' | 'between'
  className?: string
}

export function SaveButton({
  onClick,
  type = 'button',
  loading = false,
  disabled = false,
  label,
  loadingLabel = 'Aplicando...',
  savedLabel = 'Salvo na loja',
  hint,
  align = 'between',
  className = '',
}: SaveButtonProps) {
  const [justSaved, setJustSaved] = useState(false)
  const prevLoading = useRef(false)

  useEffect(() => {
    if (prevLoading.current && !loading) {
      setJustSaved(true)
      const t = setTimeout(() => setJustSaved(false), 2200)
      return () => clearTimeout(t)
    }
    prevLoading.current = loading
  }, [loading])

  const buttonEl = (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className={`group relative inline-flex items-center justify-center gap-2.5 pl-2.5 pr-4 py-2 rounded-full text-xs font-extrabold tracking-tight transition-all duration-200 active:scale-[0.97] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
        justSaved
          ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/25'
          : 'bg-slate-900 hover:bg-slate-800 text-white shadow-md shadow-slate-900/15 hover:shadow-lg hover:shadow-slate-900/20 ring-1 ring-white/10'
      } ${className}`}
    >
      <span
        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors ${
          justSaved
            ? 'bg-white/20 text-white'
            : loading
              ? 'bg-white/10 text-amber-300'
              : 'bg-gradient-to-br from-[#bd1826] to-[#ef6824] text-white shadow-xs'
        }`}
      >
        {loading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Check className="w-3.5 h-3.5 stroke-[2.75]" />
        )}
      </span>

      <span>{loading ? loadingLabel : justSaved ? savedLabel : label}</span>

      {!loading && !justSaved && (
        <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-white group-hover:translate-x-0.5 transition-all" />
      )}
    </button>
  )

  if (!hint) {
    return buttonEl
  }

  return (
    <div
      className={`pt-3 mt-1 border-t border-slate-100 flex flex-wrap items-center gap-3 ${
        align === 'right'
          ? 'justify-end'
          : align === 'left'
            ? 'justify-start'
            : 'justify-between'
      }`}
    >
      <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
        <span
          className={`w-1.5 h-1.5 rounded-full ${
            justSaved ? 'bg-emerald-500' : 'bg-slate-300'
          }`}
        />
        {justSaved ? 'Alterações sincronizadas com sucesso.' : hint}
      </span>
      {buttonEl}
    </div>
  )
}
