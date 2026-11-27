import type { ReactNode, PointerEventHandler, Ref } from 'react'
import { APRON, DOOR_W, fixedObjects, halfExtents, type Layout, type Slot, type Zone } from './layout'

export function HallBase({ layout: L, children, svgRef, onPointerMove, onPointerUp, onPointerDown }: { layout: Layout; children?: ReactNode; svgRef?: Ref<SVGSVGElement>; onPointerMove?: PointerEventHandler<SVGSVGElement>; onPointerUp?: PointerEventHandler<SVGSVGElement>; onPointerDown?: PointerEventHandler<SVGSVGElement> }) {
  const W = L.hall_width, D = L.hall_depth, f = fixedObjects(L)
  const r = (o: { x: number; z: number; hx: number; hz: number }) => ({ x: o.x - o.hx, y: o.z - o.hz, width: o.hx * 2, height: o.hz * 2 })
  return (
    <svg ref={svgRef} className="hall-svg" viewBox={`${-W / 2 - 2} ${-D / 2 - 2} ${W + 4} ${D + APRON + 4}`} role="img" aria-label="مخطط القاعة" onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerDown={onPointerDown}>
      <rect x={-W / 2} y={-D / 2} width={W} height={D} fill="#f5f6fa" stroke="#1d2547" strokeWidth={0.4} />
      <line x1={L.entrance_x - DOOR_W / 2} x2={L.entrance_x + DOOR_W / 2} y1={D / 2} y2={D / 2} stroke="#12b76a" strokeWidth={0.9} />
      <text x={L.entrance_x} y={D / 2 + 3.2} textAnchor="middle" fontSize={1.5} fill="#05603a" fontWeight={700}>المدخل الرئيسي</text>
      <path d={`M ${L.entrance_x} ${D / 2 + 1} L ${L.entrance_x} ${-D / 2 + 2}`} stroke="#98a2b3" strokeWidth={0.25} strokeDasharray="1 1" />
      <rect {...r(f.reception)} fill="#cfd6ee" stroke="#2b3a7a" strokeWidth={0.15} /><text x={f.reception.x} y={f.reception.z + 0.4} textAnchor="middle" fontSize={0.9} fill="#2b3a7a">استقبال</text>
      {f.stage && <><rect {...r(f.stage)} fill="#e7d4f5" stroke="#7a3aa8" strokeWidth={0.15} /><text x={f.stage.x} y={f.stage.z + 0.4} textAnchor="middle" fontSize={1} fill="#5b2a80">المنصة</text></>}
      {f.meeting && <><rect {...r(f.meeting)} fill="#d3ebe5" stroke="#3f6b61" strokeWidth={0.15} /><text x={f.meeting.x} y={f.meeting.z} textAnchor="middle" fontSize={0.9} fill="#2c4c45">منطقة الاجتماعات</text></>}
      {children}
    </svg>
  )
}

export interface MapSlot extends Slot { name: string | null; color: string }
export function MapView({ layout, slots, zones, selectedId, onSelect, player }: { layout: Layout; slots: MapSlot[]; zones: Zone[]; selectedId?: string | null; onSelect: (s: MapSlot) => void; player?: { x: number; z: number; yaw: number } | null }) {
  return (
    <div className="map-wrap">
      <HallBase layout={layout}>
        {slots.map((s) => { const [hx, hz] = halfExtents(s); return (
          <g key={s.id} className="map-booth" onClick={() => onSelect(s)} role="button" tabIndex={0} aria-label={`جناح ${s.number} ${s.name ?? ''}`} onKeyDown={(e) => { if (e.key === 'Enter') onSelect(s) }}>
            <rect x={s.x - hx} y={s.z - hz} width={hx * 2} height={hz * 2} fill={s.color} fillOpacity={0.85} stroke={selectedId === s.id ? '#000' : '#fff'} strokeWidth={selectedId === s.id ? 0.35 : 0.15} />
            <text x={s.x} y={s.z + 0.45} textAnchor="middle" fontSize={1.3} fill="#fff" fontWeight={700}>{s.number}</text>
          </g>) })}
        {player && <g transform={`translate(${player.x} ${player.z}) rotate(${(-player.yaw * 180) / Math.PI})`}><circle r={0.9} fill="#d92d20" stroke="#fff" strokeWidth={0.25} /><path d="M 0 -2.2 L 0.9 -0.9 L -0.9 -0.9 Z" fill="#d92d20" /></g>}
      </HallBase>
      {zones.length > 0 && <ul className="legend">{zones.map((z) => <li key={z.id}><i style={{ background: z.color }} />{z.name}</li>)}</ul>}
    </div>
  )
}
