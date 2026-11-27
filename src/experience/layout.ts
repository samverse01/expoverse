// Pure geometry shared by the 3D scene, the visitor map, the organizer editor and the tests.
// Coordinates: metres, origin at hall centre, +x east, +z south. The entrance is in the south wall at x = entrance_x.
export type Size = 'small' | 'medium' | 'large'
export interface Layout { exhibition_id: string; hall_width: number; hall_depth: number; entrance_x: number; has_stage: boolean; has_meeting_area: boolean }
export interface Zone { id: string; name: string; color: string }
export interface Slot { id: string; number: string; x: number; z: number; rotation: number; size: Size; zone_id: string | null; exhibitor_org_id: string | null }
export interface Rect { x: number; z: number; hx: number; hz: number }

export const DIMS: Record<Size, [number, number]> = { small: [4, 3], medium: [6, 4], large: [8, 5] }
export const HALL_H = 8, DOOR_W = 6, APRON = 8, EYE = 1.65

export const halfExtents = (s: Pick<Slot, 'size' | 'rotation'>): [number, number] => { const [w, d] = DIMS[s.size]; return s.rotation % 180 === 0 ? [w / 2, d / 2] : [d / 2, w / 2] }
export const rectOf = (s: Slot): Rect => { const [hx, hz] = halfExtents(s); return { x: s.x, z: s.z, hx, hz } }
export const overlap = (a: Rect, b: Rect, gap = 0) => Math.abs(a.x - b.x) < a.hx + b.hx + gap && Math.abs(a.z - b.z) < a.hz + b.hz + gap
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

export function fixedObjects(l: Layout) {
  const W = l.hall_width, D = l.hall_depth
  const side = l.entrance_x > 0 ? -1 : 1
  return {
    reception: { x: clamp(l.entrance_x + side * 7, -W / 2 + 3, W / 2 - 3), z: D / 2 - 4, hx: 2, hz: 0.8 } as Rect,
    stage: l.has_stage ? ({ x: 0, z: -D / 2 + 3.5, hx: 6, hz: 3 } as Rect) : null,
    meeting: l.has_meeting_area ? ({ x: W / 2 - 5, z: 0, hx: 4, hz: 5 } as Rect) : null,
    entranceClear: { x: l.entrance_x, z: D / 2 - 5, hx: 5, hz: 5 } as Rect,
  }
}
export function keepOut(l: Layout): Rect[] {
  const f = fixedObjects(l)
  // the main aisle runs from the entrance to the back wall and must stay free of booths
  const out: Rect[] = [{ ...f.reception, hx: f.reception.hx + 1, hz: f.reception.hz + 1 }, f.entranceClear, { x: l.entrance_x, z: 0, hx: 2.5, hz: l.hall_depth / 2 }]
  if (f.stage) out.push({ ...f.stage, hz: f.stage.hz + 3 })
  if (f.meeting) out.push(f.meeting)
  return out
}

// Mirrors the database trigger (bounds + overlap) and adds the keep-out areas the database does not know about.
export function slotProblem(l: Layout, s: Slot, others: Slot[]): string {
  const [hx, hz] = halfExtents(s)
  if (Math.abs(s.x) + hx > l.hall_width / 2 - 1 || Math.abs(s.z) + hz > l.hall_depth / 2 - 1) return 'الجناح خارج حدود القاعة.'
  const r = rectOf(s)
  if (others.some((o) => o.id !== s.id && overlap(r, rectOf(o), 0.5))) return 'الجناح يتداخل مع جناح آخر.'
  if (keepOut(l).some((k) => overlap(r, k, 0.5))) return 'الموضع محجوز للمدخل أو الاستقبال أو المنصة أو منطقة الاجتماعات.'
  return ''
}

// First free positions in rows facing the entrance, with 4.5 m aisles between rows.
export function autoPlace(l: Layout, existing: Slot[], count: number, size: Size = 'medium'): { x: number; z: number }[] {
  const [hx, hz] = halfExtents({ size, rotation: 0 })
  const W = l.hall_width, D = l.hall_depth
  const zStart = -D / 2 + (l.has_stage ? 11 : 5) + hz, zEnd = D / 2 - 9
  const taken = existing.map(rectOf), ko = keepOut(l), found: { x: number; z: number }[] = []
  for (let z = zStart; z <= zEnd && found.length < count; z += 2 * hz + 4.5) {
    for (let x = -W / 2 + 3 + hx; x <= W / 2 - 3 - hx && found.length < count; x += 2 * hx + 1) {
      const r = { x, z, hx, hz }
      if (taken.some((t) => overlap(r, t, 0.5)) || ko.some((k) => overlap(r, k, 0.5))) continue
      found.push({ x, z }); taken.push(r)
    }
  }
  return found
}
export function nextNumber(slots: Slot[]): string {
  const used = new Set(slots.map((s) => s.number))
  let n = slots.length + 1
  while (used.has(String(n))) n++
  return String(n)
}

export const frontOf = (s: Slot): [number, number] => { const t = (s.rotation * Math.PI) / 180; return [Math.round(Math.sin(t)), Math.round(Math.cos(t))] }
export function approachPoint(s: Slot) {
  const [fx, fz] = frontOf(s); const [hx, hz] = halfExtents(s)
  const reach = (fx !== 0 ? hx : hz) + 2.6
  return { x: s.x + fx * reach, z: s.z + fz * reach, yaw: (s.rotation * Math.PI) / 180 }
}
export const spawnPoint = (l: Layout) => ({ x: l.entrance_x, z: l.hall_depth / 2 + 5, yaw: 0 })

export function obstacles(l: Layout, slots: Slot[]): Rect[] {
  const f = fixedObjects(l)
  return [...slots.filter((s) => s.exhibitor_org_id).map(rectOf), f.reception, ...(f.stage ? [f.stage] : []), ...(f.meeting ? [f.meeting] : [])]
}
export function walkable(l: Layout, obs: Rect[], x: number, z: number, r = 0.4): boolean {
  if (z > l.hall_depth / 2 + APRON - 1) return false
  if (z > l.hall_depth / 2 - r) { if (Math.abs(x - l.entrance_x) > DOOR_W / 2 - r) return false }
  else if (Math.abs(x) > l.hall_width / 2 - r - 0.2 || z < -l.hall_depth / 2 + r + 0.2) return false
  return !obs.some((o) => Math.abs(x - o.x) < o.hx + r && Math.abs(z - o.z) < o.hz + r)
}
export function moveWithCollision(p: { x: number; z: number }, dx: number, dz: number, l: Layout, obs: Rect[], r = 0.4) {
  let { x, z } = p
  if (walkable(l, obs, x + dx, z, r)) x += dx
  if (walkable(l, obs, x, z + dz, r)) z += dz
  return { x, z }
}
