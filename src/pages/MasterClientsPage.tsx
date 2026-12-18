import { FormEvent, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Power, ExternalLink } from 'lucide-react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../lib/api'

interface MasterClient {
  id: number
  nome: string
  sigla: string
  email: string | null
  whatsapp: string | null
  cidade: string | null
  estado: string | null
  ativo: number
  username: string | null
}

export function MasterClientsPage() {
  const qc = useQueryClient()
  const [nome, setNome] = useState('')
  const [sigla, setSigla] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')

  const { data: clients = [] } = useQuery({
    queryKey: ['master-clients'],
    queryFn: () => apiFetch<MasterClient[]>('/api/admin/master/clients'),
  })

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/admin/master/clients', {
        method: 'POST',
        body: JSON.stringify({ nome, sigla, whatsapp, username, password }),
      }),
    onSuccess: () => {
      setNome('')
      setSigla('')
      setWhatsapp('')
      setUsername('')
      setPassword('')
      setError('')
      qc.invalidateQueries({ queryKey: ['master-clients'] })
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Erro ao criar loja'),
  })

  const toggleMut = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/api/admin/master/clients/${id}/toggle`, { method: 'PATCH' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['master-clients'] }),
  })

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    createMut.mutate()
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Gestão de Clientes (Master)
        </h1>
        <p className="text-sm text-slate-500">
          Cadastre, ative ou bloqueie lojas da plataforma
        </p>
      </div>

      <form
        onSubmit={onSubmit}
        className="bg-white rounded-2xl border border-slate-200 p-5 grid grid-cols-1 md:grid-cols-6 gap-3 items-end"
      >
        <div className="md:col-span-2">
          <label className="block text-xs font-semibold text-slate-500 mb-1">
            Nome da Loja
          </label>
          <input
            required
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex: Pizzaria do Centro"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">
            Sigla (URL)
          </label>
          <input
            required
            value={sigla}
            onChange={(e) => setSigla(e.target.value)}
            placeholder="pizzaria"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">
            Usuário
          </label>
          <input
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="login"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">
            Senha
          </label>
          <input
            required
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </div>
        <button
          type="submit"
          className="py-2.5 px-4 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Nova Loja
        </button>
        {error && (
          <div className="md:col-span-6 text-xs text-rose-600 font-medium">{error}</div>
        )}
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Loja</th>
              <th className="px-4 py-3">Sigla</th>
              <th className="px-4 py-3">Usuário</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {clients.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-bold text-slate-900">{c.nome}</td>
                <td className="px-4 py-3">
                  <Link
                    to={`/pedir/${c.sigla}`}
                    target="_blank"
                    className="inline-flex items-center gap-1 text-orange-600 hover:underline font-medium"
                  >
                    /pedir/{c.sigla}
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                </td>
                <td className="px-4 py-3 text-slate-600">{c.username || '—'}</td>
                <td className="px-4 py-3">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                      c.ativo === 1
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {c.ativo === 1 ? 'Ativa' : 'Bloqueada'}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    onClick={() => toggleMut.mutate(c.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <Power className="w-3.5 h-3.5" />
                    {c.ativo === 1 ? 'Bloquear' : 'Ativar'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
