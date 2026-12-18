import { useEffect, useRef } from 'react'
import L from 'leaflet'
import { Check, MapPin } from 'lucide-react'

interface LocationConfirmMapProps {
  coords: { lat: number; lng: number } | null
  fallbackLat?: number
  fallbackLng?: number
  accent: string
  confirmed: boolean
  onSelectCoords: (pt: { lat: number; lng: number }) => void
  onConfirm: () => void
}

function createDeliveryPinIcon(accentColor: string, confirmed: boolean) {
  const bg = confirmed ? '#10b981' : accentColor
  return L.divIcon({
    className: 'fortal-checkout-pin',
    html: `<div style="position:relative;display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
      <div style="width:34px;height:34px;border-radius:9999px;background:${bg};border:3px solid #ffffff;box-shadow:0 6px 16px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
      </div>
      <div style="width:8px;height:8px;border-radius:9999px;background:rgba(15,23,42,0.35);margin-top:2px;"></div>
    </div>`,
    iconSize: [34, 44],
    iconAnchor: [0, 0],
  })
}

export function LocationConfirmMap({
  coords,
  fallbackLat = -3.7319,
  fallbackLng = -38.5267,
  accent,
  confirmed,
  onSelectCoords,
  onConfirm,
}: LocationConfirmMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markerRef = useRef<L.Marker | null>(null)
  const onSelectRef = useRef(onSelectCoords)
  onSelectRef.current = onSelectCoords

  useEffect(() => {
    if (!containerRef.current) return

    if (mapRef.current && mapRef.current.getContainer() !== containerRef.current) {
      mapRef.current.remove()
      mapRef.current = null
      markerRef.current = null
    }

    const pt = coords || { lat: fallbackLat, lng: fallbackLng }
    const zoom = coords ? 16 : 13

    if (!mapRef.current) {
      const map = L.map(containerRef.current, {
        center: [pt.lat, pt.lng],
        zoom,
        zoomControl: true,
        attributionControl: false,
      })
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(map)
      map.on('click', (ev: L.LeafletMouseEvent) => {
        onSelectRef.current({
          lat: Number(ev.latlng.lat.toFixed(6)),
          lng: Number(ev.latlng.lng.toFixed(6)),
        })
      })
      mapRef.current = map
      setTimeout(() => map.invalidateSize(), 150)
    } else {
      mapRef.current.setView([pt.lat, pt.lng], zoom)
      setTimeout(() => mapRef.current?.invalidateSize(), 80)
    }

    const map = mapRef.current
    if (markerRef.current) {
      markerRef.current.remove()
      markerRef.current = null
    }

    if (coords) {
      const marker = L.marker([coords.lat, coords.lng], {
        icon: createDeliveryPinIcon(accent, confirmed),
        draggable: true,
      }).addTo(map)
      marker.on('dragend', () => {
        const p = marker.getLatLng()
        onSelectRef.current({
          lat: Number(p.lat.toFixed(6)),
          lng: Number(p.lng.toFixed(6)),
        })
      })
      markerRef.current = marker
    }
  }, [coords, fallbackLat, fallbackLng, accent, confirmed])

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove()
        mapRef.current = null
        markerRef.current = null
      }
    }
  }, [])

  return (
    <div className="space-y-2">
      <div className="relative h-44 w-full rounded-2xl overflow-hidden border border-slate-200 shadow-2xs bg-slate-100">
        <div ref={containerRef} className="w-full h-full z-0" />
        <div className="pointer-events-none absolute top-2 left-2 right-2 z-[400] flex justify-center">
          <span className="px-2.5 py-1 rounded-full bg-slate-900/80 text-white text-[10.5px] font-bold backdrop-blur-xs shadow-sm">
            {coords
              ? 'Arraste o pino ou toque no mapa para ajustar o local exato'
              : 'Toque no mapa ou use o GPS para marcar o endereço'}
          </span>
        </div>
      </div>

      {coords && (
        <div className="flex items-center justify-between gap-2">
          {confirmed ? (
            <div className="w-full px-3 py-2 rounded-xl bg-emerald-100/80 border border-emerald-300 text-emerald-800 text-xs font-extrabold flex items-center justify-center gap-1.5">
              <Check className="w-4 h-4 stroke-[3]" />
              Localização confirmada no mapa!
            </div>
          ) : (
            <button
              type="button"
              onClick={onConfirm}
              style={{ backgroundColor: accent }}
              className="w-full py-2.5 px-3 rounded-xl text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer hover:brightness-110 active:scale-[0.99] transition shadow-xs"
            >
              <MapPin className="w-3.5 h-3.5" />
              Confirmar este local no mapa
            </button>
          )}
        </div>
      )}
    </div>
  )
}
