import { FormEvent, useEffect, useRef, useState } from 'react'
import { ShieldAlert, Lock, X, Eye, EyeOff } from 'lucide-react'

export interface SecurityOperatorDto {
  id: number
  nome: string
  cargo: string
  pin: string
  can_add_table: boolean
  can_edit_table: boolean
  can_cancel_order: boolean
  can_close_table: boolean
  ativo: boolean
}

export interface SecurityConfigDto {
  has_vault_pin?: boolean
  has_pin: boolean
  has_pin_add_table: boolean
  has_pin_edit_table: boolean
  has_pin_cancel_order: boolean
  has_pin_close_table: boolean
  require_pin_cancel_order: boolean
  require_pin_edit_table_item: boolean
  require_pin_add_table_item: boolean
  require_pin_close_table: boolean
  operators_count?: number
  login_username?: string
  recent_logs: Array<{
    id: number
    action: string
    target_ref: string
    details: string | null
    created_at: string
  }>
}

interface SecurityPinModalProps {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  danger?: boolean
  loading?: boolean
  error?: string
  onCancel: () => void
  onConfirm: (pin: string) => void
}

export function SecurityPinModal({
  open,
  title,
  description,
  confirmLabel = 'Autorizar Ação',
  danger = false,
  loading = false,
  error = '',
  onCancel,
  onConfirm,
}: SecurityPinModalProps) {
  const [pin, setPin] = useState('')
  const [showPin, setShowPin] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setPin('')
      setShowPin(false)
      setTimeout(() => inputRef.current?.focus(), 60)
    }
  }, [open])

  if (!open) return null

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!pin.trim() || loading) return
    onConfirm(pin.trim())
  }

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onCancel}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
      >
        <div
          className={`px-5 py-4 border-b flex items-center justify-between ${
            danger
              ? 'bg-rose-50/70 border-rose-100'
              : 'bg-slate-50 border-slate-100'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                danger
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-900 text-white'
              }`}
            >
              {danger ? (
                <ShieldAlert className="w-4 h-4" />
              ) : (
                <Lock className="w-4 h-4" />
              )}
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">{title}</h3>
              <p className="text-[11px] font-semibold text-slate-500">
                Proteção antifraude ativa
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-200/70 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">{description}</p>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              PIN do Operador ou Senha do Cofre
            </label>
            <div className="relative">
              <input
                ref={inputRef}
                type={showPin ? 'text' : 'password'}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Digite a senha / PIN..."
                autoComplete="off"
                className="w-full pl-3.5 pr-10 py-3 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:border-slate-900 focus:ring-4 focus:ring-slate-900/10 text-sm font-bold tracking-widest outline-none transition"
              />
              <button
                type="button"
                onClick={() => setShowPin((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                tabIndex={-1}
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
              {error}
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!pin.trim() || loading}
              className={`flex-1 py-2.5 rounded-xl text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-50 ${
                danger
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-slate-900 hover:bg-slate-800'
              }`}
            >
              {loading ? 'Validando...' : confirmLabel}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
