import {
  Coffee,
  Crown,
  Flame,
  Gift,
  Heart,
  Pizza,
  Sandwich,
  Sparkles,
  Star,
  Utensils,
} from 'lucide-react'

export const LOYALTY_CARD_PRESETS = [
  { label: 'Neon Verde', bg: '#070c0a', accent: '#22ff7a' },
  { label: 'Preto & Branco', bg: '#0d0d10', accent: '#f1f5f9' },
  { label: 'Creme Café', bg: '#f6efe4', accent: '#8b5a2b' },
  { label: 'Preto & Ouro', bg: '#0b0b0f', accent: '#fbbf24' },
  { label: 'Fogo & Brasa', bg: '#160909', accent: '#ff5e3a' },
  { label: 'Roxo Neon', bg: '#0e0717', accent: '#c084fc' },
] as const

export const LOYALTY_ICON_OPTIONS = [
  { id: 'star', label: 'Estrela' },
  { id: 'flame', label: 'Fogo' },
  { id: 'burger', label: 'Lanche' },
  { id: 'pizza', label: 'Pizza' },
  { id: 'coffee', label: 'Café' },
  { id: 'utensils', label: 'Refeição' },
  { id: 'crown', label: 'VIP' },
  { id: 'gift', label: 'Prêmio' },
  { id: 'heart', label: 'Amor' },
  { id: 'sparkles', label: 'Brilho' },
] as const

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace('#', '').trim()
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16),
    }
  }
  if (clean.length === 6) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    }
  }
  return null
}

export function isLightHex(hex: string): boolean {
  const rgb = hexToRgb(hex)
  if (!rgb) return false
  const lum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255
  return lum > 0.62
}

export function renderStampGlyph(
  icon: string | undefined,
  className = 'w-5 h-5',
  strokeWidth = 2.3,
) {
  switch ((icon || 'star').trim()) {
    case 'star':
    case '★':
      return <Star className={className} strokeWidth={strokeWidth} />
    case 'flame':
    case '🔥':
      return <Flame className={className} strokeWidth={strokeWidth} />
    case 'burger':
    case '🍔':
      return <Sandwich className={className} strokeWidth={strokeWidth} />
    case 'pizza':
    case '🍕':
      return <Pizza className={className} strokeWidth={strokeWidth} />
    case 'coffee':
    case '☕':
      return <Coffee className={className} strokeWidth={strokeWidth} />
    case 'utensils':
    case '🍣':
    case '🌮':
      return <Utensils className={className} strokeWidth={strokeWidth} />
    case 'crown':
    case '👑':
      return <Crown className={className} strokeWidth={strokeWidth} />
    case 'gift':
    case '🎁':
      return <Gift className={className} strokeWidth={strokeWidth} />
    case 'heart':
    case '❤️':
      return <Heart className={className} strokeWidth={strokeWidth} />
    case 'sparkles':
      return <Sparkles className={className} strokeWidth={strokeWidth} />
    default:
      return <span className="leading-none text-base">{icon}</span>
  }
}

export interface LoyaltyCardVisualProps {
  storeName: string
  storeLogo?: string | null
  customerName?: string | null
  title?: string
  subtitle?: string
  bgColor?: string
  accentColor?: string
  icon?: string
  mode: 'carimbos' | 'pontos'
  current: number
  goal: number
  rewardLabel: string
  brandFooter?: string
  rulesFooter?: string[]
  compact?: boolean
}

export function LoyaltyCardVisual({
  storeName,
  storeLogo,
  customerName,
  title,
  subtitle,
  bgColor = '#070c0a',
  accentColor = '#22ff7a',
  icon = 'star',
  mode,
  current,
  goal,
  rewardLabel,
  brandFooter,
  rulesFooter,
  compact = false,
}: LoyaltyCardVisualProps) {
  const safeBg = bgColor || '#070c0a'
  const safeAccent = accentColor || '#22ff7a'
  const lightBg = isLightHex(safeBg)
  const lightAccent = isLightHex(safeAccent)

  const textPrimary = lightBg ? '#1c1917' : '#ffffff'
  const textMuted = lightBg ? 'rgba(28, 25, 23, 0.58)' : 'rgba(255, 255, 255, 0.62)'
  const badgeTextColor = lightAccent ? '#09090b' : '#ffffff'
  const borderCol = lightBg ? `${safeAccent}55` : `${safeAccent}88`
  const outerGlow = lightBg
    ? '0 16px 34px -10px rgba(0,0,0,0.16)'
    : `0 0 24px -4px ${safeAccent}45, 0 18px 38px -10px rgba(0,0,0,0.55)`

  const safeGoal = Math.max(1, goal)
  const slots = Math.min(12, safeGoal)
  const filledCount = Math.min(slots, Math.max(0, current))
  const colsClass = slots <= 4 ? 'grid-cols-4' : slots <= 5 ? 'grid-cols-5' : slots <= 8 ? 'grid-cols-4' : slots <= 10 ? 'grid-cols-5' : 'grid-cols-6'
  const pct = Math.min(100, Math.round((Math.max(0, current) / safeGoal) * 100))

  const topKicker = (subtitle?.trim() || (customerName ? `MEMBRO • ${customerName}` : 'CARTÃO FIDELIDADE')).toUpperCase()
  const mainTitle = title?.trim() || storeName || 'Cartão Fidelidade'
  const initialLetter = (storeName || mainTitle || 'F').trim().charAt(0).toUpperCase()

  return (
    <div
      className={`relative rounded-[24px] overflow-hidden select-none transition-all duration-300 ${
        compact ? 'p-4 space-y-3.5' : 'p-5 space-y-5'
      }`}
      style={{
        background: lightBg
          ? `linear-gradient(145deg, ${safeBg} 0%, ${safeBg} 100%)`
          : `radial-gradient(circle at 92% 8%, ${safeAccent}22 0%, transparent 45%), linear-gradient(160deg, ${safeBg} 0%, #050706 100%)`,
        border: `1.5px solid ${borderCol}`,
        boxShadow: outerGlow,
        color: textPrimary,
      }}
    >
      {/* Marca d'água oficial do símbolo FortalDelivery (Fortaleza) no canto inferior direito */}
      <div
        className="pointer-events-none absolute -bottom-5 -right-4 opacity-[0.09] -rotate-12"
        style={{ color: lightBg ? safeAccent : '#ffffff' }}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 120 96"
          className="w-36 h-28"
          fill="none"
          stroke="currentColor"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/* Base / muralha */}
          <path d="M12 82 H108" />
          {/* Torre esquerda */}
          <path d="M18 82 V42 H26 V49 H33 V42 H41 V52" />
          {/* Torre central mais alta (Fortaleza) */}
          <path d="M41 52 V24 H49 V31 H56 V24 H64 V31 H71 V24 H79 V52" />
          {/* Torre direita */}
          <path d="M79 52 V42 H87 V49 H94 V42 H102 V82" />
          {/* Portão em arco central */}
          <path d="M51 82 V64 C51 58.5 55 55 60 55 C65 55 69 58.5 69 64 V82" />
          {/* Janelas das torres */}
          <rect x="27" y="59" width="6" height="9" rx="1.5" fill="currentColor" stroke="none" />
          <rect x="87" y="59" width="6" height="9" rx="1.5" fill="currentColor" stroke="none" />
          <rect x="57" y="38" width="6" height="8" rx="1.5" fill="currentColor" stroke="none" />
        </svg>
      </div>

      {/* Cabeçalho: Avatar / Logo + Kicker + Título + Pill Contador */}
      <div className="relative z-10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {storeLogo ? (
            <div
              className="w-10 h-10 rounded-full overflow-hidden shrink-0 flex items-center justify-center p-0.5 shadow-sm"
              style={{ background: safeAccent }}
            >
              <img
                src={storeLogo}
                alt={storeName}
                className="w-full h-full rounded-full object-cover bg-white"
              />
            </div>
          ) : (
            <div
              className="w-10 h-10 rounded-full shrink-0 flex items-center justify-center text-base font-black shadow-sm"
              style={{
                background: safeAccent,
                color: badgeTextColor,
                boxShadow: lightBg ? 'none' : `0 0 14px ${safeAccent}66`,
              }}
            >
              {initialLetter}
            </div>
          )}

          <div className="min-w-0">
            <div
              className="text-[10px] font-bold tracking-[0.2em] uppercase truncate"
              style={{ color: textMuted }}
            >
              {topKicker}
            </div>
            <div className="text-base sm:text-lg font-black tracking-tight leading-tight truncate">
              {mainTitle}
            </div>
          </div>
        </div>

        {/* Pill Contador (ex: 9/12) */}
        <div
          className="shrink-0 px-3 py-1 rounded-full text-xs font-extrabold tabular-nums border"
          style={{
            background: lightBg ? 'rgba(28, 25, 23, 0.08)' : 'rgba(255, 255, 255, 0.06)',
            borderColor: lightBg ? 'rgba(28, 25, 23, 0.16)' : `${safeAccent}55`,
            color: textPrimary,
          }}
        >
          {current}/{safeGoal}
        </div>
      </div>

      {/* Centro: Grade de Carimbos Circulares Luminosos ou Barra Neon de Pontos */}
      <div className="relative z-10">
        {mode === 'carimbos' ? (
          <div className={`grid ${colsClass} gap-2.5 sm:gap-3`}>
            {Array.from({ length: slots }).map((_, idx) => {
              const filled = idx < filledCount
              return (
                <div
                  key={idx}
                  className="aspect-square rounded-full flex items-center justify-center transition-all duration-300"
                  style={
                    filled
                      ? {
                          background: safeAccent,
                          color: badgeTextColor,
                          boxShadow: lightBg
                            ? `0 4px 10px ${safeAccent}44`
                            : `0 0 18px ${safeAccent}88, inset 0 1px 2px rgba(255,255,255,0.35)`,
                        }
                      : {
                          background: lightBg
                            ? 'rgba(28, 25, 23, 0.03)'
                            : 'rgba(255, 255, 255, 0.03)',
                          border: `1.5px dashed ${
                            lightBg ? 'rgba(28, 25, 23, 0.22)' : 'rgba(255, 255, 255, 0.22)'
                          }`,
                          color: lightBg
                            ? 'rgba(28, 25, 23, 0.22)'
                            : 'rgba(255, 255, 255, 0.22)',
                        }
                  }
                >
                  {renderStampGlyph(icon, compact ? 'w-4 h-4' : 'w-5 h-5', 2.3)}
                </div>
              )
            })}
          </div>
        ) : (
          <div className="space-y-3 py-1">
            {/* 6 marcadores visuais de progresso + barra neon */}
            <div className="grid grid-cols-6 gap-2.5">
              {Array.from({ length: 6 }).map((_, idx) => {
                const threshold = ((idx + 1) / 6) * 100
                const filled = pct >= threshold - 0.1
                return (
                  <div
                    key={idx}
                    className="aspect-square rounded-full flex items-center justify-center transition-all duration-300"
                    style={
                      filled
                        ? {
                            background: safeAccent,
                            color: badgeTextColor,
                            boxShadow: lightBg
                              ? `0 4px 10px ${safeAccent}44`
                              : `0 0 16px ${safeAccent}88`,
                          }
                        : {
                            background: lightBg
                              ? 'rgba(28, 25, 23, 0.03)'
                              : 'rgba(255, 255, 255, 0.03)',
                            border: `1.5px dashed ${
                              lightBg ? 'rgba(28, 25, 23, 0.22)' : 'rgba(255, 255, 255, 0.22)'
                            }`,
                            color: lightBg
                              ? 'rgba(28, 25, 23, 0.22)'
                              : 'rgba(255, 255, 255, 0.22)',
                          }
                    }
                  >
                    {renderStampGlyph(icon, 'w-4 h-4', 2.3)}
                  </div>
                )
              })}
            </div>
            <div
              className="h-2 rounded-full overflow-hidden"
              style={{
                background: lightBg ? 'rgba(28, 25, 23, 0.12)' : 'rgba(255, 255, 255, 0.12)',
              }}
            >
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${Math.max(4, pct)}%`,
                  background: safeAccent,
                  boxShadow: lightBg ? 'none' : `0 0 12px ${safeAccent}`,
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Rodapé: Recompensa à esquerda + Selo da marca à direita */}
      <div className="relative z-10 space-y-1.5 pt-1">
        <div className="flex items-end justify-between gap-3">
          <div className="text-xs leading-snug">
            <span style={{ color: textMuted }}>Recompensa: </span>
            <strong className="font-extrabold">{rewardLabel}</strong>
          </div>
          {brandFooter ? (
            <div
              className="text-[11px] font-bold tracking-tight shrink-0"
              style={{ color: textMuted }}
            >
              {brandFooter}
            </div>
          ) : null}
        </div>
        {rulesFooter && rulesFooter.length > 0 && (
          <div
            className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold pt-1.5 border-t"
            style={{
              color: textMuted,
              borderColor: lightBg ? 'rgba(28, 25, 23, 0.1)' : 'rgba(255, 255, 255, 0.1)',
            }}
          >
            {rulesFooter.map((r, i) => (
              <span key={i}>{r}</span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
