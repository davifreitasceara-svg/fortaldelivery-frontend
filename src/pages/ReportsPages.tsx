import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { MessageCircle } from 'lucide-react'
import { apiFetch } from '../lib/api'
import { formatBRL, statusColor } from '../lib/format'

interface SalesReport {
  total_cents: number
  count: number
  items: Array<{
    pedido_num: number
    pedido_sequencial: number
    data_pedido: string
    customer_name: string
    meio_pagamento: string
    tipo_entrega: string
    total_cents: number
    frete_cents: number
    status: number
    status_descr: string
  }>
}

export function SalesReportPage() {
  const [inicio, setInicio] = useState('')
  const [fim, setFim] = useState('')

  const { data } = useQuery({
    queryKey: ['report-sales', inicio, fim],
    queryFn: () =>
      apiFetch<SalesReport>(`/api/admin/reports/sales?inicio=${inicio}&fim=${fim}`),
  })

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Relatório de Vendas por Período</h1>
          <p className="text-sm text-slate-500">
            Total válido: <b>{formatBRL(data?.total_cents ?? 0)}</b> ({data?.count ?? 0} pedidos)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="date"
            value={inicio}
            onChange={(e) => setInicio(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
          />
          <span className="text-xs text-slate-400">até</span>
          <input
            type="date"
            value={fim}
            onChange={(e) => setFim(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
          />
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Pedido</th>
                <th className="px-4 py-3">Data</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Pagamento</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.items ?? []).map((r) => (
                <tr key={r.pedido_num} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-bold">#{r.pedido_sequencial}</td>
                  <td className="px-4 py-3 text-slate-600">{r.data_pedido}</td>
                  <td className="px-4 py-3 font-medium">{r.customer_name}</td>
                  <td className="px-4 py-3 uppercase text-xs font-semibold text-slate-600">
                    {r.meio_pagamento}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusColor(
                        r.status,
                      )}`}
                    >
                      {r.status_descr}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-bold">
                    {formatBRL(r.total_cents)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

interface LastSale {
  id: number
  nome: string
  celular: string
  bairro: string
  ultima_compra: string
  total_pedidos: number
  total_gasto_cents: number
}

export function LastSalesReportPage() {
  const { data: rows = [] } = useQuery({
    queryKey: ['report-last-sales'],
    queryFn: () => apiFetch<LastSale[]>('/api/admin/reports/last-sales'),
  })

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Últimas Vendas por Cliente</h1>
        <p className="text-sm text-slate-500">
          Veja quando cada cliente comprou pela última vez e reative via WhatsApp
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Bairro</th>
                <th className="px-4 py-3">Última Compra</th>
                <th className="px-4 py-3">Pedidos</th>
                <th className="px-4 py-3">Total Gasto</th>
                <th className="px-4 py-3 text-right">Contato</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-bold text-slate-900">{r.nome}</td>
                  <td className="px-4 py-3 text-slate-600">{r.bairro || '—'}</td>
                  <td className="px-4 py-3 text-slate-600">{r.ultima_compra}</td>
                  <td className="px-4 py-3 font-semibold">{r.total_pedidos}</td>
                  <td className="px-4 py-3 font-bold text-emerald-700">
                    {formatBRL(r.total_gasto_cents)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {r.celular && (
                      <a
                        href={`https://wa.me/55${r.celular.replace(/\D/g, '')}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold"
                      >
                        <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

interface Customer {
  id: number
  nome: string
  celular: string
  bairro: string | null
  endereco: string | null
  numero: string | null
  cidade: string | null
}

export function CustomersReportPage() {
  const [search, setSearch] = useState('')
  const { data: rows = [] } = useQuery({
    queryKey: ['report-customers'],
    queryFn: () => apiFetch<Customer[]>('/api/admin/reports/customers'),
  })

  const filtered = rows.filter(
    (c) =>
      c.nome.toLowerCase().includes(search.toLowerCase()) ||
      c.celular.includes(search),
  )

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Meus Clientes</h1>
          <p className="text-sm text-slate-500">
            Base de clientes cadastrados ({filtered.length})
          </p>
        </div>

        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por nome ou telefone..."
          className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm w-full sm:w-64"
        />
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">Telefone</th>
                <th className="px-4 py-3">Bairro</th>
                <th className="px-4 py-3">Endereço</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-bold text-slate-900">{c.nome}</td>
                  <td className="px-4 py-3 text-slate-600">{c.celular}</td>
                  <td className="px-4 py-3 text-slate-600">{c.bairro || '—'}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {[c.endereco, c.numero, c.cidade].filter(Boolean).join(', ') || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
