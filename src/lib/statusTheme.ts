import { StorefrontTheme } from './api'

/** Escurece (amount < 0) ou clareia (amount > 0) uma cor hex #rrggbb */
export function shiftHex(hex: string, amount: number): string {
  const clean = (hex || '#bd1826').replace('#', '').trim()
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6)
  const num = parseInt(full, 16)
  if (Number.isNaN(num)) return '#1e293b'
  const r = Math.min(255, Math.max(0, ((num >> 16) & 0xff) + amount))
  const g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + amount))
  const b = Math.min(255, Math.max(0, (num & 0xff) + amount))
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`
}

export interface ResolvedStatusTheme {
  accent: string
  secondary: string
  isDark: boolean
  headerStyle: 'gradient' | 'solid' | 'minimal'
  showLogo: boolean
  greeting: string
  headerBg: string
  progressBg: string
}

export function resolveStatusTheme(
  theme?: Partial<StorefrontTheme>,
  fallbackPrimary = '#bd1826',
): ResolvedStatusTheme {
  const brandPrimary = theme?.primary_color || fallbackPrimary || '#bd1826'
  const accent =
    theme?.status_use_brand_color === false && theme?.status_accent_color
      ? theme.status_accent_color
      : brandPrimary
  const secondary =
    theme?.status_secondary_color && theme.status_secondary_color.trim().startsWith('#')
      ? theme.status_secondary_color.trim()
      : shiftHex(accent, -42)
  const isDark = theme?.status_surface_mode === 'dark'
  const headerStyle = theme?.status_header_style || 'gradient'
  const showLogo = theme?.status_show_logo !== false
  const greeting = theme?.status_greeting?.trim() || 'Olá, {nome}!'

  const headerBg =
    headerStyle === 'minimal'
      ? isDark
        ? '#0f172a'
        : '#ffffff'
      : headerStyle === 'solid'
        ? accent
        : `linear-gradient(125deg, ${shiftHex(accent, -24)} 0%, ${accent} 52%, ${secondary} 100%)`

  const progressBg =
    headerStyle === 'solid'
      ? accent
      : `linear-gradient(90deg, ${accent} 0%, ${secondary} 100%)`

  return {
    accent,
    secondary,
    isDark,
    headerStyle,
    showLogo,
    greeting,
    headerBg,
    progressBg,
  }
}

export interface StatusPreset {
  id: string
  name: string
  desc: string
  previewColors: [string, string]
  patch: Partial<StorefrontTheme>
}

export const STATUS_PRESETS: StatusPreset[] = [
  {
    id: 'brand',
    name: 'Cor da Loja',
    desc: 'Degradê harmônico da sua marca',
    previewColors: ['#bd1826', '#7f1d1d'],
    patch: {
      status_use_brand_color: true,
      status_secondary_color: '',
      status_surface_mode: 'light',
      status_header_style: 'gradient',
    },
  },
  {
    id: 'clean',
    name: 'Clean Minimal',
    desc: 'Topo branco leve e moderno',
    previewColors: ['#ffffff', '#0f172a'],
    patch: {
      status_use_brand_color: true,
      status_secondary_color: '',
      status_surface_mode: 'light',
      status_header_style: 'minimal',
    },
  },
  {
    id: 'obsidian',
    name: 'Black Premium',
    desc: 'Escuro elegante com destaque suave',
    previewColors: ['#09090b', '#27272a'],
    patch: {
      status_use_brand_color: false,
      status_accent_color: '#18181b',
      status_secondary_color: '#3f3f46',
      status_surface_mode: 'dark',
      status_header_style: 'gradient',
    },
  },
  {
    id: 'sushi-dark',
    name: 'Japonês Dark',
    desc: 'Carmim intenso no modo escuro',
    previewColors: ['#be123c', '#18181b'],
    patch: {
      status_use_brand_color: false,
      status_accent_color: '#be123c',
      status_secondary_color: '#4c0519',
      status_surface_mode: 'dark',
      status_header_style: 'gradient',
    },
  },
  {
    id: 'emerald',
    name: 'Verde Fresh',
    desc: 'Esmeralda limpo e vibrante',
    previewColors: ['#059669', '#064e3b'],
    patch: {
      status_use_brand_color: false,
      status_accent_color: '#059669',
      status_secondary_color: '#065f46',
      status_surface_mode: 'light',
      status_header_style: 'gradient',
    },
  },
  {
    id: 'acai',
    name: 'Roxo Açaí',
    desc: 'Roxo profundo com contraste suave',
    previewColors: ['#7c3aed', '#4c1d95'],
    patch: {
      status_use_brand_color: false,
      status_accent_color: '#7c3aed',
      status_secondary_color: '#4c1d95',
      status_surface_mode: 'light',
      status_header_style: 'gradient',
    },
  },
]
