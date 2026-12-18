import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Bike,
  CheckCircle2,
  Clock,
  DollarSign,
  Filter,
  CheckCheck,
  MessageCircle,
  Wallet,
  Gift,
  RefreshCw,
  Printer,
  RotateCcw,
  X,
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  UserCheck,
  UserX,
  Coffee,
  Sparkles,
} from 'lucide-react'
import { apiFetch, Driver } from '../lib/api'
import { formatBRL, parseReaisToCents } from '../lib/format'
import {
  buildA4ReportHtml,
  getPrintStoreBrand,
  openBrandedPrintWindow,
} from '../lib/printTemplates'

type ScheduleStatus = 'TRABALHOU' | 'HORA_EXTRA' | 'ESCALADO' | 'FOLGA' | 'FALTA'

interface LogisticsScheduleData {
  drivers: Array<{
    id: number
    nome: string
    veiculo: string | null
    placa: string | null
    status: string
  }>
  entries: Array<{
    entregador_id: number
    data_escala: string
    status: ScheduleStatus
    diaria_cents: number
    hora_extra_cents: number
    obs: string | null
  }>
  ride_days: Array<{
    entregador_id: number
    dia: string
    rides_count: number
    total_corridas_cents: number
  }>
}

function getMonday(base: Date): Date {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate())
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  d.setDate(d.getDate() + diff)
  return d
}

function addDays(base: Date, days: number): Date {
  const d = new Date(base)
  d.setDate(d.getDate() + days)
  return d
}

function localIsoDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const WEEKDAY_SHORT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']

const SCHEDULE_META: Record<
  ScheduleStatus,
  { label: string; short: string; pill: string; card: string }
> = {
  TRABALHOU: {
    label: 'Trabalhou',
    short: 'Trabalhou',
    pill: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    card: 'border-emerald-500 bg-emerald-50 text-emerald-900',
  },
  HORA_EXTRA: {
    label: 'Hora Extra',
    short: 'Hora Extra',
    pill: 'bg-amber-100 text-amber-900 border-amber-300',
    card: 'border-amber-500 bg-amber-50 text-amber-950',
  },
  ESCALADO: {
    label: 'Escalado',
    short: 'Escalado',
    pill: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    card: 'border-indigo-500 bg-indigo-50 text-indigo-900',
  },
  FOLGA: {
    label: 'Folga',
    short: 'Folga',
    pill: 'bg-slate-100 text-slate-600 border-slate-200',
    card: 'border-slate-500 bg-slate-100 text-slate-900',
  },
  FALTA: {
    label: 'Não veio (Falta)',
    short: 'Não veio',
    pill: 'bg-rose-100 text-rose-700 border-rose-200',
    card: 'border-rose-500 bg-rose-50 text-rose-900',
  },
}

interface LogisticsData {
  by_driver: Array<{
    entregador_id: number
    driver_name: string
    rides_count: number
    total_corridas_cents: number
    pendente_cents: number
  }>
  rides: Array<{
    pedido_num: number
    pedido_sequencial: number
    data_pedido: string
    driver_name: string
    customer_name: string
    valor_corrida_cents: number
    pago_entregador: boolean
    status_descr: string
  }>
}

function isoDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('')
}

export function LogisticsPage() {
  const qc = useQueryClient()
  const [activeTab, setActiveTab] = useState<'acertos' | 'escala'>('acertos')
  const [weekStart, setWeekStart] = useState<Date>(() => getMonday(new Date()))
  const [scheduleCell, setScheduleCell] = useState<{
    driverId: number
    driverName: string
    dateIso: string
    dateLabel: string
    status: ScheduleStatus
    diaria: string
    horaExtra: string
    obs: string
    hasSavedEntry: boolean
  } | null>(null)
  const [preset, setPreset] = useState<'all' | 'today' | '7d' | 'month'>('today')
  const [inicio, setInicio] = useState(() => isoDate(new Date()))
  const [fim, setFim] = useState(() => isoDate(new Date()))
  const [selectedDriver, setSelectedDriver] = useState<string>('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDENTE' | 'PAGO'>('ALL')

  // Virada automática de dia quando o filtro está em "Hoje"
  useEffect(() => {
    if (preset !== 'today') return
    const timer = setInterval(() => {
      const todayStr = isoDate(new Date())
      setInicio((prev) => (prev !== todayStr ? todayStr : prev))
      setFim((prev) => (prev !== todayStr ? todayStr : prev))
    }, 60_000)
    return () => clearInterval(timer)
  }, [preset])
  const [confirmDriver, setConfirmDriver] = useState<{
    name: string
    pendenteCents: number
    count: number
  } | null>(null)
  const [toast, setToast] = useState('')

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2800)
  }

  const applyPreset = (p: 'all' | 'today' | '7d' | 'month') => {
    setPreset(p)
    const now = new Date()
    if (p === 'all') {
      setInicio('')
      setFim('')
    } else if (p === 'today') {
      const s = isoDate(now)
      setInicio(s)
      setFim(s)
    } else if (p === '7d') {
      const start = new Date(now)
      start.setDate(now.getDate() - 6)
      setInicio(isoDate(start))
      setFim(isoDate(now))
    } else if (p === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1)
      setInicio(isoDate(start))
      setFim(isoDate(now))
    }
  }

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['admin-logistics', inicio, fim],
    queryFn: () =>
      apiFetch<LogisticsData>(`/api/admin/logistics?inicio=${inicio}&fim=${fim}`),
  })

  const { data: drivers = [] } = useQuery({
    queryKey: ['admin-drivers'],
    queryFn: () => apiFetch<Driver[]>('/api/admin/drivers'),
  })

  const weekDays = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = addDays(weekStart, i)
        return {
          iso: localIsoDate(d),
          shortDay: WEEKDAY_SHORT[i],
          dayNum: String(d.getDate()).padStart(2, '0'),
          monthNum: String(d.getMonth() + 1).padStart(2, '0'),
          isToday: localIsoDate(d) === localIsoDate(new Date()),
        }
      }),
    [weekStart],
  )

  const weekInicio = weekDays[0].iso
  const weekFim = weekDays[6].iso

  const {
    data: scheduleData,
    isLoading: scheduleLoading,
    refetch: refetchSchedule,
  } = useQuery({
    queryKey: ['admin-logistics-schedule', weekInicio, weekFim],
    queryFn: () =>
      apiFetch<LogisticsScheduleData>(
        `/api/admin/logistics/schedule?inicio=${weekInicio}&fim=${weekFim}`,
      ),
  })

  const saveScheduleMut = useMutation({
    mutationFn: (payload: {
      entregador_id: number
      data_escala: string
      status: string
      diaria_cents: number
      hora_extra_cents: number
      obs: string
    }) =>
      apiFetch('/api/admin/logistics/schedule', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    onSuccess: (_, vars) => {
      setScheduleCell(null)
      qc.invalidateQueries({ queryKey: ['admin-logistics-schedule'] })
      showToast(
        vars.status === 'LIMPAR'
          ? 'Marcação do dia removida.'
          : `Escala atualizada (${SCHEDULE_META[vars.status as ScheduleStatus]?.label ?? vars.status})!`,
      )
    },
  })

  const scheduleEntryMap = useMemo(() => {
    const map = new Map<string, LogisticsScheduleData['entries'][number]>()
    for (const e of scheduleData?.entries ?? []) {
      map.set(`${e.entregador_id}:${e.data_escala}`, e)
    }
    return map
  }, [scheduleData])

  const rideDayMap = useMemo(() => {
    const map = new Map<string, LogisticsScheduleData['ride_days'][number]>()
    for (const r of scheduleData?.ride_days ?? []) {
      map.set(`${r.entregador_id}:${r.dia}`, r)
    }
    return map
  }, [scheduleData])

  const scheduleWeekTotals = useMemo(() => {
    let trabalhou = 0
    let horaExtra = 0
    let folga = 0
    let falta = 0
    let diariasCents = 0
    let horaExtraCents = 0
    for (const d of scheduleData?.drivers ?? []) {
      for (const wd of weekDays) {
        const key = `${d.id}:${wd.iso}`
        const entry = scheduleEntryMap.get(key)
        const ride = rideDayMap.get(key)
        if (entry) {
          if (entry.status === 'TRABALHOU') trabalhou++
          else if (entry.status === 'HORA_EXTRA') {
            trabalhou++
            horaExtra++
          } else if (entry.status === 'FOLGA') folga++
          else if (entry.status === 'FALTA') falta++
          diariasCents += entry.diaria_cents || 0
          horaExtraCents += entry.hora_extra_cents || 0
        } else if (ride && ride.rides_count > 0) {
          trabalhou++
        }
      }
    }
    return { trabalhou, horaExtra, folga, falta, diariasCents, horaExtraCents }
  }, [scheduleData, weekDays, scheduleEntryMap, rideDayMap])

  const markPaid = useMutation({
    mutationFn: ({ pedido_num, pago }: { pedido_num: number; pago: boolean }) =>
      apiFetch(`/api/admin/orders/${pedido_num}/logistics-paid`, {
        method: 'PATCH',
        body: JSON.stringify({ pago }),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['admin-logistics'] })
      showToast(vars.pago ? 'Baixa registrada com sucesso!' : 'Corrida estornada para pendente.')
    },
  })

  const settleAllForDriver = useMutation({
    mutationFn: async (driverName: string) => {
      const pending = (data?.rides ?? []).filter(
        (r) => r.driver_name === driverName && !r.pago_entregador,
      )
      await Promise.all(
        pending.map((r) =>
          apiFetch(`/api/admin/orders/${r.pedido_num}/logistics-paid`, {
            method: 'PATCH',
            body: JSON.stringify({ pago: true }),
          }),
        ),
      )
    },
    onSuccess: (_, driverName) => {
      setConfirmDriver(null)
      qc.invalidateQueries({ queryKey: ['admin-logistics'] })
      showToast(`Todas as corridas pendentes de ${driverName} foram quitadas!`)
    },
  })

  const allRides = data?.rides ?? []
  const filteredRides = allRides.filter((r) => {
    if (selectedDriver && r.driver_name !== selectedDriver) return false
    if (statusFilter === 'PENDENTE' && r.pago_entregador) return false
    if (statusFilter === 'PAGO' && !r.pago_entregador) return false
    return true
  })

  const totalPendenteCents = filteredRides
    .filter((r) => !r.pago_entregador)
    .reduce((acc, r) => acc + r.valor_corrida_cents, 0)

  const totalPagoCents = filteredRides
    .filter((r) => r.pago_entregador)
    .reduce((acc, r) => acc + r.valor_corrida_cents, 0)

  const totalGeralCents = totalPendenteCents + totalPagoCents
  const paidPct =
    totalGeralCents > 0 ? Math.round((totalPagoCents / totalGeralCents) * 100) : 100

  const sendWhatsAppSettlement = (
    driverName: string,
    ridesCount: number,
    pendenteCents: number,
    totalCents: number,
  ) => {
    const drv = drivers.find((d) => d.nome === driverName)
    const phone = (drv?.celular || '').replace(/\D/g, '')
    const text = [
      `🏍️ *Extrato de Entregas — ${driverName}*`,
      `Corridas no período: *${ridesCount}*`,
      `Total em corridas: *${formatBRL(totalCents)}*`,
      `Saldo pendente: *${formatBRL(pendenteCents)}*`,
    ].join('\n')
    const url = phone
      ? `https://wa.me/55${phone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`
    window.open(url, '_blank')
  }

  const printStatement = async () => {
    const brand = await getPrintStoreBrand()
    const rowsHtml = filteredRides
      .map(
        (r) => `
      <tr>
        <td class="mono">${r.data_pedido}</td>
        <td><b>${r.driver_name}</b></td>
        <td class="mono">#${r.pedido_sequencial}</td>
        <td>${r.customer_name}</td>
        <td class="mono" style="text-align:right;">${
          r.valor_corrida_cents <= 0 ? 'Grátis' : formatBRL(r.valor_corrida_cents)
        }</td>
        <td style="text-align:center;">
          <span class="${r.pago_entregador ? 'pill-ok' : 'pill-warn'}">${
            r.pago_entregador ? 'PAGO' : 'PENDENTE'
          }</span>
        </td>
      </tr>`,
      )
      .join('')

    const periodText =
      inicio && fim
        ? inicio === fim
          ? `Dia ${inicio.split('-').reverse().join('/')}`
          : `${inicio.split('-').reverse().join('/')} a ${fim.split('-').reverse().join('/')}`
        : 'Todo o período'

    const html = buildA4ReportHtml({
      brand,
      docCategory: 'EXTRATO DE LOGÍSTICA',
      docTitle: 'Acerto de Entregas',
      docSubtitle: `Relatório oficial de corridas e repasses`,
      metaPairs: [
        { label: 'Entregador', value: selectedDriver || 'Todos os entregadores' },
        { label: 'Período', value: periodText },
        { label: 'Filtro de Status', value: statusFilter === 'ALL' ? 'Todos' : statusFilter },
        { label: 'Corridas Listadas', value: `${filteredRides.length} entrega(s)` },
      ],
      kpis: [
        { label: 'Corridas', value: String(filteredRides.length), accent: '#0f172a' },
        { label: 'Total Geral', value: formatBRL(totalGeralCents), accent: '#2563eb' },
        { label: 'Valor Pago', value: formatBRL(totalPagoCents), accent: '#15803d' },
        {
          label: 'Saldo Pendente',
          value: formatBRL(totalPendenteCents),
          accent: totalPendenteCents > 0 ? '#dc2626' : '#15803d',
        },
      ],
      tableHeadHtml:
        '<th>Data / Hora</th><th>Entregador</th><th>Pedido</th><th>Cliente</th><th style="text-align:right;">Valor Corrida</th><th style="text-align:center;">Situação</th>',
      tableBodyHtml: rowsHtml,
      tableFootHtml: `<td colspan="4">TOTAL CONSOLIDADO (${filteredRides.length} CORRIDA${filteredRides.length === 1 ? '' : 'S'})</td><td class="mono" style="text-align:right;">${formatBRL(totalGeralCents)}</td><td style="text-align:center;">${totalPendenteCents > 0 ? 'PENDENTE' : 'QUITADO'}</td>`,
      showSignature: true,
      signatureLabel: selectedDriver || 'Entregador',
    })
    openBrandedPrintWindow(html, 880, 760)
  }

  return (
    <div className="p-5 sm:p-6 max-w-[1600px] mx-auto space-y-5">
      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-2xl bg-slate-900 text-white text-xs font-bold shadow-xl flex items-center gap-2 border border-slate-700">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-md shadow-emerald-500/20">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Logística & Acertos
            </h1>
            <p className="text-xs text-slate-500">
              Acompanhe corridas, saldo pendente e quitação com sua equipe de entrega
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={printStatement}
            className="group inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 shadow-xs transition cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-slate-500 anim-print" />
            Imprimir Extrato
          </button>
          <button
            type="button"
            onClick={() => {
              refetch()
              refetchSchedule()
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-bold text-white shadow-xs transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </div>
      </div>

      {/* Main Navigation Tabs: Acertos & Corridas vs Escala & Dias Trabalhados */}
      <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-white border border-slate-200/80 shadow-2xs">
        <button
          type="button"
          onClick={() => setActiveTab('acertos')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            activeTab === 'acertos'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Wallet className="w-3.5 h-3.5" />
          Acertos & Corridas
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('escala')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            activeTab === 'escala'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <CalendarDays className="w-3.5 h-3.5" />
          Escala & Dias Trabalhados
        </button>
      </div>

      {activeTab === 'escala' ? (
        <div className="space-y-5">
          {/* Week Navigation & Legend */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setWeekStart((d) => addDays(d, -7))}
                className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 transition cursor-pointer"
                title="Semana anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-xs font-extrabold text-slate-800 flex items-center gap-2">
                <Calendar className="w-3.5 h-3.5 text-rose-600" />
                <span>
                  {weekDays[0].dayNum}/{weekDays[0].monthNum} — {weekDays[6].dayNum}/
                  {weekDays[6].monthNum}/{weekStart.getFullYear()}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setWeekStart((d) => addDays(d, 7))}
                className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 transition cursor-pointer"
                title="Próxima semana"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setWeekStart(getMonday(new Date()))}
                className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer"
              >
                Esta semana
              </button>
            </div>

            <div className="flex items-center gap-2 flex-wrap text-[11px] font-bold">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                <UserCheck className="w-3 h-3" /> Trabalhou ({scheduleWeekTotals.trabalhou})
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                <Sparkles className="w-3 h-3" /> Hora Extra ({scheduleWeekTotals.horaExtra})
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                <Coffee className="w-3 h-3" /> Folga ({scheduleWeekTotals.folga})
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                <UserX className="w-3 h-3" /> Não veio ({scheduleWeekTotals.falta})
              </span>
              {scheduleWeekTotals.horaExtraCents > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                  <Clock className="w-3 h-3" /> HE:{' '}
                  {formatBRL(scheduleWeekTotals.horaExtraCents)}
                </span>
              )}
              {scheduleWeekTotals.diariasCents > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                  <DollarSign className="w-3 h-3" /> Diárias:{' '}
                  {formatBRL(scheduleWeekTotals.diariasCents)}
                </span>
              )}
            </div>
          </div>

          {/* Weekly Matrix Grid */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Escala Automática dos Motoboys
                </h2>
                <p className="text-xs text-slate-500">
                  Quando o motoboy fica disponível ou sai para entrega, o dia já é marcado automaticamente como <b>Trabalhou</b>. Clique em um dia apenas se precisar lançar <b>Folga</b>, <b>Hora Extra</b>, <b>Não veio</b> ou <b>Observações</b>.
                </p>
              </div>
            </div>

            {scheduleLoading ? (
              <div className="py-16 text-center text-slate-400 text-sm">
                Carregando escala da equipe...
              </div>
            ) : (scheduleData?.drivers ?? []).length === 0 ? (
              <div className="py-16 text-center text-slate-400 text-sm">
                Nenhum entregador cadastrado ainda.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[900px]">
                  <thead>
                    <tr className="bg-slate-50/90 border-b border-slate-200/80 text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="px-4 py-3 font-extrabold w-52">Motoboy</th>
                      {weekDays.map((wd) => (
                        <th
                          key={wd.iso}
                          className={`px-2 py-3 text-center font-extrabold ${
                            wd.isToday ? 'bg-rose-50/80 text-rose-700' : ''
                          }`}
                        >
                          <div>{wd.shortDay}</div>
                          <div className="text-[11px] font-bold mt-0.5 tabular-nums">
                            {wd.dayNum}/{wd.monthNum}
                            {wd.isToday && (
                              <span className="ml-1 px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[9px]">
                                HOJE
                              </span>
                            )}
                          </div>
                        </th>
                      ))}
                      <th className="px-4 py-3 text-right font-extrabold w-44">Resumo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(scheduleData?.drivers ?? []).map((drv) => {
                      let workedDays = 0
                      let offDays = 0
                      let totalRides = 0
                      let totalDiarias = 0
                      let totalHoraExtra = 0

                      weekDays.forEach((wd) => {
                        const key = `${drv.id}:${wd.iso}`
                        const entry = scheduleEntryMap.get(key)
                        const ride = rideDayMap.get(key)
                        if (ride) totalRides += ride.rides_count
                        if (entry) {
                          if (entry.status === 'TRABALHOU' || entry.status === 'HORA_EXTRA') workedDays++
                          if (entry.status === 'FOLGA' || entry.status === 'FALTA') offDays++
                          totalDiarias += entry.diaria_cents || 0
                          totalHoraExtra += entry.hora_extra_cents || 0
                        } else if (ride && ride.rides_count > 0) {
                          workedDays++
                        }
                      })

                      return (
                        <tr key={drv.id} className="hover:bg-slate-50/50 transition">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-slate-800 to-slate-900 text-white font-extrabold text-xs flex items-center justify-center shrink-0">
                                {getInitials(drv.nome)}
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-extrabold text-slate-900 truncate">
                                  {drv.nome}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {drv.veiculo || 'Moto'} {drv.placa ? `· ${drv.placa}` : ''}
                                </div>
                              </div>
                            </div>
                          </td>

                          {weekDays.map((wd) => {
                            const key = `${drv.id}:${wd.iso}`
                            const entry = scheduleEntryMap.get(key)
                            const ride = rideDayMap.get(key)
                            const effectiveStatus: ScheduleStatus | null = entry
                              ? entry.status
                              : ride && ride.rides_count > 0
                                ? 'TRABALHOU'
                                : null

                            return (
                              <td
                                key={wd.iso}
                                className={`p-1.5 text-center align-top ${
                                  wd.isToday ? 'bg-rose-50/30' : ''
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    setScheduleCell({
                                      driverId: drv.id,
                                      driverName: drv.nome,
                                      dateIso: wd.iso,
                                      dateLabel: `${wd.shortDay}, ${wd.dayNum}/${wd.monthNum}`,
                                      status: entry?.status ?? (ride && ride.rides_count > 0 ? 'TRABALHOU' : 'FOLGA'),
                                      diaria:
                                        entry && entry.diaria_cents > 0
                                          ? (entry.diaria_cents / 100).toFixed(2).replace('.', ',')
                                          : '',
                                      horaExtra:
                                        entry && entry.hora_extra_cents > 0
                                          ? (entry.hora_extra_cents / 100).toFixed(2).replace('.', ',')
                                          : '',
                                      obs: entry?.obs ?? '',
                                      hasSavedEntry: Boolean(entry),
                                    })
                                  }
                                  title={entry?.obs || 'Clique para definir escala/frequência deste dia'}
                                  className={`group w-full min-h-[62px] rounded-xl border p-1.5 flex flex-col items-center justify-center gap-1 transition cursor-pointer ${
                                    effectiveStatus
                                      ? `${SCHEDULE_META[effectiveStatus].pill} hover:brightness-95`
                                      : 'border-dashed border-slate-200 bg-white hover:border-slate-400 hover:bg-slate-50 text-slate-400'
                                  }`}
                                >
                                  {effectiveStatus ? (
                                    <>
                                      <span className="text-[11px] font-extrabold leading-none">
                                        {SCHEDULE_META[effectiveStatus].short}
                                      </span>
                                      {!entry && ride && ride.rides_count > 0 && (
                                        <span className="text-[9px] font-semibold opacity-75">
                                          auto (corridas)
                                        </span>
                                      )}
                                      {ride && ride.rides_count > 0 && (
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-white/70 text-slate-800 text-[10px] font-bold">
                                          <Bike className="w-2.5 h-2.5" />
                                          {ride.rides_count}
                                        </span>
                                      )}
                                      {entry && entry.hora_extra_cents > 0 && (
                                        <span className="text-[10px] font-extrabold text-amber-900">
                                          +HE {formatBRL(entry.hora_extra_cents)}
                                        </span>
                                      )}
                                      {entry && entry.diaria_cents > 0 && (
                                        <span className="text-[10px] font-extrabold text-emerald-900">
                                          +{formatBRL(entry.diaria_cents)}
                                        </span>
                                      )}
                                      {entry?.obs && (
                                        <span className="text-[9px] max-w-[96px] truncate opacity-80">
                                          {entry.obs}
                                        </span>
                                      )}
                                    </>
                                  ) : (
                                    <span className="text-[11px] font-semibold opacity-50 group-hover:opacity-100">
                                      + Lançar
                                    </span>
                                  )}
                                </button>
                              </td>
                            )
                          })}

                          <td className="px-4 py-3 text-right">
                            <div className="text-xs font-extrabold text-slate-900">
                              {workedDays} dia(s) trab.
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {offDays > 0 ? `${offDays} folga/falta · ` : ''}
                              {totalRides} corr.
                            </div>
                            {totalHoraExtra > 0 && (
                              <div className="text-[11px] font-extrabold text-amber-700 mt-0.5">
                                Hora Extra: {formatBRL(totalHoraExtra)}
                              </div>
                            )}
                            {totalDiarias > 0 && (
                              <div className="text-[11px] font-extrabold text-emerald-700 mt-0.5">
                                Diárias: {formatBRL(totalDiarias)}
                              </div>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <>

      {/* KPI Cards + Progress Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Total Pendente
            </span>
            <span className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-extrabold text-rose-600 mt-2">
            {formatBRL(totalPendenteCents)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {filteredRides.filter((r) => !r.pago_entregador).length} corrida(s) em aberto
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Total Pago
            </span>
            <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-2">
            {formatBRL(totalPagoCents)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {filteredRides.filter((r) => r.pago_entregador).length} corrida(s) quitada(s)
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Volume de Corridas
            </span>
            <span className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">
            {formatBRL(totalGeralCents)}
          </div>
          <div className="mt-2">
            <div className="flex justify-between text-[11px] font-semibold text-slate-500 mb-1">
              <span>Progresso de quitação</span>
              <span className="text-emerald-600">{paidPct}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
                style={{ width: `${paidPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Equipe em Atividade
            </span>
            <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Bike className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">
            {data?.by_driver.length ?? 0}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {filteredRides.length} entrega(s) no recorte atual
          </div>
        </div>
      </div>

      {/* Filter Bar with Quick Date Presets */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            <Calendar className="w-4 h-4 text-slate-400 mr-1" />
            {[
              { id: 'today', label: 'Hoje' },
              { id: '7d', label: '7 dias' },
              { id: 'month', label: 'Este mês' },
              { id: 'all', label: 'Tudo' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id as typeof preset)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  preset === p.id
                    ? 'bg-orange-500 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={selectedDriver}
              onChange={(e) => setSelectedDriver(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700"
            >
              <option value="">Todos entregadores</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.nome}>
                  {d.nome}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700"
            >
              <option value="ALL">Qualquer status</option>
              <option value="PENDENTE">PENDENTE</option>
              <option value="PAGO">PAGO</option>
            </select>

            <input
              type="date"
              value={inicio}
              onChange={(e) => {
                setPreset('all')
                setInicio(e.target.value)
              }}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-700"
            />
            <span className="text-xs text-slate-400">até</span>
            <input
              type="date"
              value={fim}
              onChange={(e) => {
                setPreset('all')
                setFim(e.target.value)
              }}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-700"
            />

            {(selectedDriver || statusFilter !== 'ALL' || preset !== 'today') && (
              <button
                type="button"
                onClick={() => {
                  setSelectedDriver('')
                  setStatusFilter('ALL')
                  applyPreset('today')
                }}
                className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-xs font-bold text-rose-600 inline-flex items-center gap-1 cursor-pointer"
              >
                <Filter className="w-3.5 h-3.5" /> Limpar
              </button>
            )}
          </div>
        </div>
      </div>

      {isLoading || !data ? (
        <div className="py-16 text-center text-slate-400">Carregando logística...</div>
      ) : (
        <>
          {/* Driver Cards */}
          {data.by_driver.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.by_driver.map((d) => {
                const isSelected = selectedDriver === d.driver_name
                const driverPendingRides = allRides.filter(
                  (r) => r.driver_name === d.driver_name && !r.pago_entregador,
                )
                const hasPending = driverPendingRides.length > 0
                const driverPaid = Math.max(0, d.total_corridas_cents - d.pendente_cents)
                const driverPct =
                  d.total_corridas_cents > 0
                    ? Math.round((driverPaid / d.total_corridas_cents) * 100)
                    : hasPending
                      ? 0
                      : 100

                return (
                  <div
                    key={d.entregador_id}
                    className={`bg-white rounded-2xl border p-5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 ${
                      isSelected
                        ? 'border-orange-400 ring-2 ring-orange-500/20 shadow-md'
                        : 'border-slate-200/80 hover:shadow-md'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedDriver(isSelected ? '' : d.driver_name)
                        }
                        className="flex items-center gap-3 text-left cursor-pointer min-w-0"
                      >
                        <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white font-extrabold text-sm flex items-center justify-center shadow-sm shrink-0">
                          {getInitials(d.driver_name)}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate flex items-center gap-2">
                            {d.driver_name}
                          </div>
                          <div className="text-xs text-slate-500">
                            {d.rides_count} corrida(s) •{' '}
                            {hasPending ? (
                              <span className="text-amber-600 font-semibold">
                                {driverPendingRides.length} pendente(s)
                              </span>
                            ) : (
                              <span className="text-emerald-600 font-semibold">Em dia ✓</span>
                            )}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          sendWhatsAppSettlement(
                            d.driver_name,
                            d.rides_count,
                            d.pendente_cents,
                            d.total_corridas_cents,
                          )
                        }
                        title="Enviar extrato no WhatsApp"
                        className="group w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 hover:bg-emerald-500 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
                      >
                        <MessageCircle className="w-4 h-4 anim-pop" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-3 mt-4 pt-3 border-t border-slate-100">
                      <div>
                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          Total
                        </div>
                        <div className="text-base font-extrabold text-slate-900">
                          {formatBRL(d.total_corridas_cents)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          Pendente
                        </div>
                        <div
                          className={`text-base font-extrabold ${
                            d.pendente_cents > 0 ? 'text-rose-600' : 'text-emerald-600'
                          }`}
                        >
                          {formatBRL(d.pendente_cents)}
                        </div>
                      </div>
                    </div>

                    {/* Per-driver settlement bar */}
                    <div className="mt-3">
                      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                          style={{ width: `${driverPct}%` }}
                        />
                      </div>
                    </div>

                    {hasPending && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDriver({
                            name: d.driver_name,
                            pendenteCents: d.pendente_cents,
                            count: driverPendingRides.length,
                          })
                        }
                        className="group mt-3.5 w-full py-2.5 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 hover:border-emerald-600 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition active:scale-98 cursor-pointer"
                      >
                        <CheckCheck className="w-4 h-4 anim-pop" />
                        Quitar Pendentes ({driverPendingRides.length})
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {/* Detailed Payments Table */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="font-bold text-slate-900">
                Detalhamento de Corridas
                <span className="ml-2 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-extrabold">
                  {filteredRides.length}
                </span>
              </div>
              {selectedDriver && (
                <span className="text-xs font-semibold text-orange-600 bg-orange-50 px-3 py-1 rounded-full">
                  Filtrado: {selectedDriver}
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50/80 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-5 py-3.5">Data</th>
                    <th className="px-5 py-3.5">Entregador</th>
                    <th className="px-5 py-3.5">Pedido</th>
                    <th className="px-5 py-3.5">Cliente</th>
                    <th className="px-5 py-3.5">Valor</th>
                    <th className="px-5 py-3.5">Status</th>
                    <th className="px-5 py-3.5 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRides.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-12 text-center text-slate-400">
                        Nenhum registro encontrado para os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    filteredRides.map((r) => (
                      <tr key={r.pedido_num} className="hover:bg-slate-50/70 transition">
                        <td className="px-5 py-3.5 text-slate-600 whitespace-nowrap text-xs font-medium">
                          {r.data_pedido}
                        </td>
                        <td className="px-5 py-3.5 font-bold text-slate-900">
                          {r.driver_name}
                        </td>
                        <td className="px-5 py-3.5">
                          <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold text-xs">
                            #{r.pedido_sequencial}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-slate-600">{r.customer_name}</td>
                        <td className="px-5 py-3.5">
                          {r.valor_corrida_cents <= 0 ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
                              <Gift className="w-3 h-3" /> Grátis
                            </span>
                          ) : (
                            <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-800 font-bold text-xs">
                              {formatBRL(r.valor_corrida_cents)}
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold uppercase ${
                              r.pago_entregador
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {r.pago_entregador ? 'PAGO' : 'PENDENTE'}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {!r.pago_entregador ? (
                            <button
                              type="button"
                              onClick={() =>
                                markPaid.mutate({
                                  pedido_num: r.pedido_num,
                                  pago: true,
                                })
                              }
                              className="group inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 hover:border-emerald-600 text-xs font-extrabold transition-all hover:-translate-y-0.5 active:scale-95 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 anim-pop" />
                              DAR BAIXA
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                markPaid.mutate({
                                  pedido_num: r.pedido_num,
                                  pago: false,
                                })
                              }
                              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-rose-600 transition cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Estornar
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
        </>
      )}

      {/* Modal: Escala / Frequência do Dia */}
      {scheduleCell && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-slate-900">Escala do Dia</h3>
                <p className="text-xs text-slate-500">
                  {scheduleCell.driverName} · <b>{scheduleCell.dateLabel}</b>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScheduleCell(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Situação no dia
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'TRABALHOU', label: 'Trabalhou', desc: 'Automático ao rodar', icon: UserCheck },
                      { id: 'HORA_EXTRA', label: 'Hora Extra', desc: 'Trabalhou + adicional', icon: Sparkles },
                      { id: 'FOLGA', label: 'Folga', desc: 'Dia de folga', icon: Coffee },
                      { id: 'FALTA', label: 'Não veio (Falta)', desc: 'Não compareceu', icon: UserX },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon
                    const selected = scheduleCell.status === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setScheduleCell((prev) =>
                            prev ? { ...prev, status: opt.id } : prev,
                          )
                        }
                        className={`p-3 rounded-2xl border-2 text-left transition cursor-pointer ${
                          selected
                            ? SCHEDULE_META[opt.id].card
                            : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-2 font-extrabold text-xs">
                          <Icon className="w-4 h-4" />
                          {opt.label}
                        </div>
                        <div className="text-[11px] opacity-75 mt-0.5">{opt.desc}</div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {(scheduleCell.status === 'TRABALHOU' ||
                scheduleCell.status === 'HORA_EXTRA' ||
                scheduleCell.status === 'ESCALADO') && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Hora Extra (R$)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                        R$
                      </span>
                      <input
                        type="text"
                        value={scheduleCell.horaExtra}
                        onChange={(e) =>
                          setScheduleCell((prev) =>
                            prev ? { ...prev, horaExtra: e.target.value } : prev,
                          )
                        }
                        placeholder="0,00"
                        className="w-full pl-8 pr-3 py-2.5 rounded-xl border border-amber-200 bg-amber-50/40 focus:bg-white focus:outline-none focus:border-amber-400 text-sm font-bold text-slate-900"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Diária Fixa (opc.)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                        R$
                      </span>
                      <input
                        type="text"
                        value={scheduleCell.diaria}
                        onChange={(e) =>
                          setScheduleCell((prev) =>
                            prev ? { ...prev, diaria: e.target.value } : prev,
                          )
                        }
                        placeholder="0,00"
                        className="w-full pl-8 pr-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-slate-400 text-sm font-bold text-slate-900"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Observações
                </label>
                <input
                  type="text"
                  value={scheduleCell.obs}
                  onChange={(e) =>
                    setScheduleCell((prev) =>
                      prev ? { ...prev, obs: e.target.value } : prev,
                    )
                  }
                  placeholder="Ex: Ficou até 01h no pico, folga combinada, não veio..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-slate-400 text-xs font-medium text-slate-800"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                {scheduleCell.hasSavedEntry ? (
                  <button
                    type="button"
                    disabled={saveScheduleMut.isPending}
                    onClick={() =>
                      saveScheduleMut.mutate({
                        entregador_id: scheduleCell.driverId,
                        data_escala: scheduleCell.dateIso,
                        status: 'LIMPAR',
                        diaria_cents: 0,
                        hora_extra_cents: 0,
                        obs: '',
                      })
                    }
                    className="px-3 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                  >
                    Limpar dia
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setScheduleCell(null)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={saveScheduleMut.isPending}
                    onClick={() =>
                      saveScheduleMut.mutate({
                        entregador_id: scheduleCell.driverId,
                        data_escala: scheduleCell.dateIso,
                        status: scheduleCell.status,
                        diaria_cents:
                          scheduleCell.status === 'TRABALHOU' ||
                          scheduleCell.status === 'HORA_EXTRA' ||
                          scheduleCell.status === 'ESCALADO'
                            ? parseReaisToCents(scheduleCell.diaria)
                            : 0,
                        hora_extra_cents:
                          scheduleCell.status === 'TRABALHOU' ||
                          scheduleCell.status === 'HORA_EXTRA' ||
                          scheduleCell.status === 'ESCALADO'
                            ? parseReaisToCents(scheduleCell.horaExtra)
                            : 0,
                        obs: scheduleCell.obs,
                      })
                    }
                    className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {saveScheduleMut.isPending ? 'Salvando...' : 'Salvar'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Bulk Settlement */}
      {confirmDriver && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Confirmar Quitação</h3>
              <button
                onClick={() => setConfirmDriver(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-slate-600">
                Deseja dar baixa em <b>{confirmDriver.count} corrida(s)</b> pendentes de{' '}
                <b>{confirmDriver.name}</b> no total de{' '}
                <b className="text-emerald-600">
                  {formatBRL(confirmDriver.pendenteCents)}
                </b>
                ?
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDriver(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={settleAllForDriver.isPending}
                  onClick={() => settleAllForDriver.mutate(confirmDriver.name)}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  Sim, Quitar Tudo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
