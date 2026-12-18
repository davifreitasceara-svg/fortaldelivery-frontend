import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Gift, Loader2, Plus, Star, Trash2 } from 'lucide-react'
import { apiFetch, StorefrontGift } from '../lib/api'
import { formatBRL } from '../lib/format'

interface AdminReviewsResponse {
  average: number
  total: number
  distribution: Record<'5' | '4' | '3' | '2' | '1', number>
  reviews: Array<{
    id: number
    pedido_sequencial: number
    customer_name: string
    rating: number
    tags: string[]
    comment: string
    created_at: string
  }>
}

function parseReaisToCents(raw: string): number {
  const clean = raw.replace(/[^\d.,]/g, '').replace(',', '.')
  const n = parseFloat(clean)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0
}

export function GiftsManagerPanel() {
  const qc = useQueryClient()
  const { data: gifts = [], isLoading } = useQuery<StorefrontGift[]>({
    queryKey: ['admin-brindes'],
    queryFn: () => apiFetch<StorefrontGift[]>('/api/admin/brindes'),
  })

  const [nome, setNome] = useState('')
  const [descricao, setDescricao] = useState('')
  const [valorMin, setValorMin] = useState('50,00')
  const [toast, setToast] = useState('')

  const notify = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 3000)
  }

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/admin/brindes', {
        method: 'POST',
        body: JSON.stringify({
          nome: nome.trim(),
          descricao: descricao.trim(),
          valor_minimo_cents: parseReaisToCents(valorMin),
          ativo: true,
        }),
      }),
    onSuccess: () => {
      setNome('')
      setDescricao('')
      setValorMin('50,00')
      qc.invalidateQueries({ queryKey: ['admin-brindes'] })
      notify('Brinde promocional criado! Já aparece automaticamente no cardápio.')
    },
  })

  const toggleMut = useMutation({
    mutationFn: (g: StorefrontGift) =>
      apiFetch(`/api/admin/brindes/${g.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          nome: g.nome,
          descricao: g.descricao,
          valor_minimo_cents: g.valor_minimo_cents,
          ativo: !g.ativo,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-brindes'] })
    },
  })

  const deleteMut = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/api/admin/brindes/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-brindes'] })
      notify('Brinde removido.')
    },
  })

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-pink-500 to-rose-600 text-white flex items-center justify-center shadow-md shrink-0">
              <Gift className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                Brindes Promocionais (Aumente o Ticket Médio)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Configure brindes grátis acima de um valor mínimo. O cardápio mostra uma barra de progresso incentivando o cliente a completar o valor — e o brinde já vai anexado automaticamente no pedido!
              </p>
            </div>
          </div>
        </div>

        {toast && (
          <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-600" />
            {toast}
          </div>
        )}

        {/* Formulário de novo brinde */}
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
            Cadastrar novo brinde
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label className="block text-[11px] font-bold text-slate-600">
                Nome do brinde *
              </label>
              <input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex: 1 Refrigerante Lata 350ml ou 1 Sobremesa"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-rose-400"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-slate-600">
                Pedidos acima de (R$) *
              </label>
              <input
                value={valorMin}
                onChange={(e) => setValorMin(e.target.value)}
                placeholder="50,00"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-extrabold text-emerald-700 font-mono outline-none focus:border-rose-400"
              />
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Descrição opcional (ex: Coca-Cola ou Guaraná lata geladinho)"
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs outline-none focus:border-rose-400"
            />
            <button
              type="button"
              disabled={!nome.trim() || createMut.isPending}
              onClick={() => createMut.mutate()}
              className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              {createMut.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              Adicionar Brinde
            </button>
          </div>
        </div>

        {/* Lista de brindes cadastrados */}
        <div className="space-y-2.5">
          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Brindes cadastrados ({gifts.length})
          </div>
          {isLoading ? (
            <div className="py-6 text-center text-xs text-slate-400">Carregando brindes...</div>
          ) : gifts.length === 0 ? (
            <div className="p-6 rounded-2xl border border-dashed border-slate-200 text-center space-y-1">
              <div className="text-sm font-extrabold text-slate-700">Nenhum brinde cadastrado ainda</div>
              <p className="text-xs text-slate-500">
                Cadastre um brinde acima (ex: Refrigerante grátis acima de R$ 50,00) para incentivar pedidos maiores no cardápio!
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {gifts.map((g) => (
                <div
                  key={g.id}
                  className={`p-4 rounded-2xl border flex items-center justify-between gap-3 transition ${
                    g.ativo
                      ? 'bg-gradient-to-r from-pink-50/50 to-white border-pink-200/80'
                      : 'bg-slate-50 border-slate-200 opacity-60'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-extrabold text-slate-900">
                        🎁 {g.nome}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-extrabold tabular-nums">
                        {g.valor_minimo_cents > 0
                          ? `Acima de ${formatBRL(g.valor_minimo_cents)}`
                          : 'Em qualquer pedido'}
                      </span>
                    </div>
                    {g.descricao && (
                      <p className="text-xs text-slate-500">{g.descricao}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleMut.mutate(g)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border cursor-pointer transition ${
                        g.ativo
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {g.ativo ? 'Ativo' : 'Pausado'}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteMut.mutate(g.id)}
                      title="Excluir brinde"
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function ReviewsManagerPanel() {
  const { data, isLoading } = useQuery<AdminReviewsResponse>({
    queryKey: ['admin-reviews'],
    queryFn: () => apiFetch<AdminReviewsResponse>('/api/admin/reviews'),
  })

  const avg = data?.average ?? 0
  const total = data?.total ?? 0
  const reviews = data?.reviews ?? []

  return (
    <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shadow-md shrink-0">
            <Star className="w-5 h-5 fill-white" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              Avaliações dos Clientes
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Sempre que um pedido chega em Entregue/Finalizado, a tela de avaliação sobe automaticamente pro cliente!
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 bg-amber-50 border border-amber-200/80 rounded-2xl px-4 py-2.5">
          <div className="text-3xl font-black text-amber-600 tabular-nums">
            {total > 0 ? avg.toFixed(1).replace('.', ',') : '—'}
          </div>
          <div>
            <div className="flex items-center gap-0.5">
              {[1, 2, 3, 4, 5].map((s) => (
                <Star
                  key={s}
                  className={`w-3.5 h-3.5 ${
                    s <= Math.round(avg)
                      ? 'text-amber-500 fill-amber-400'
                      : 'text-slate-300'
                  }`}
                />
              ))}
            </div>
            <div className="text-[11px] font-bold text-amber-900/80 mt-0.5">
              {total} {total === 1 ? 'avaliação' : 'avaliações'}
            </div>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="py-8 text-center text-xs text-slate-400">Carregando avaliações...</div>
      ) : reviews.length === 0 ? (
        <div className="p-8 rounded-2xl border border-dashed border-slate-200 text-center space-y-1.5">
          <div className="text-sm font-extrabold text-slate-700">
            Nenhuma avaliação recebida ainda
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Assim que você finalizar um pedido no painel, o cliente verá automaticamente a tela de avaliação (1 a 5 estrelas) na página de acompanhamento!
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {reviews.map((r) => (
            <div
              key={r.id}
              className="p-4 rounded-2xl border border-slate-200/80 bg-slate-50/60 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-extrabold text-slate-900">
                    {r.customer_name}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-bold text-slate-500">
                    Pedido #{r.pedido_sequencial}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-slate-400">{r.created_at}</span>
              </div>

              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    className={`w-4 h-4 ${
                      s <= r.rating ? 'text-amber-500 fill-amber-400' : 'text-slate-200'
                    }`}
                  />
                ))}
              </div>

              {r.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {r.tags.map((t) => (
                    <span
                      key={t}
                      className="px-2.5 py-0.5 rounded-full bg-white border border-amber-200 text-amber-800 text-[11px] font-bold"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              )}

              {r.comment && (
                <p className="text-xs text-slate-700 leading-relaxed bg-white p-3 rounded-xl border border-slate-100">
                  “{r.comment}”
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
