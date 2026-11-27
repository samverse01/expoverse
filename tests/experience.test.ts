import * as THREE from 'three'
import { DIMS, approachPoint, autoPlace, fixedObjects, halfExtents, keepOut, moveWithCollision, nextNumber, obstacles, overlap, rectOf, slotProblem, spawnPoint, walkable, type Layout, type Slot } from '../src/experience/layout'
import { buildScene, type BoothView } from '../src/experience/scene'

let pass = 0, fail = 0
const ok = (n: string, c: boolean, extra = '') => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + extra)) }
const L: Layout = { exhibition_id: 'x', hall_width: 60, hall_depth: 40, entrance_x: 0, has_stage: true, has_meeting_area: true }
const slot = (o: Partial<Slot>): Slot => ({ id: o.id ?? 's', number: '1', x: 0, z: 0, rotation: 0, size: 'medium', zone_id: null, exhibitor_org_id: 'o', ...o })

// geometry
ok('footprint swaps at 90 degrees', halfExtents({ size: 'medium', rotation: 90 }).join() === '2,3' && halfExtents({ size: 'medium', rotation: 0 }).join() === '3,2')
ok('out of bounds rejected', slotProblem(L, slot({ x: 29 }), []) !== '')
ok('overlap rejected', slotProblem(L, slot({ id: 'a', x: -10, z: -2 }), [slot({ id: 'b', x: -7, z: -2 })]) !== '')
ok('0.5 m gap enforced, 0.6 m accepted', slotProblem(L, slot({ id: 'a', x: -10, z: -2 }), [slot({ id: 'b', x: -3.4, z: -2 })]) === '' && slotProblem(L, slot({ id: 'a', x: -10, z: -2 }), [slot({ id: 'b', x: -3.9, z: -2 })]) !== '')
ok('entrance area is keep-out', slotProblem(L, slot({ x: 0, z: 14 }), []) !== '')
ok('stage area is keep-out', slotProblem(L, slot({ x: 0, z: -14 }), []) !== '')

// auto placement
const placed = autoPlace(L, [], 60)

const ps = placed.map((p, i) => slot({ id: 'p' + i, x: p.x, z: p.z }))
console.log('capacity of a 60x40 hall with stage and meeting area:', placed.length, 'medium booths')
ok('autoPlace fills the hall with many booths', placed.length >= 12, String(placed.length))
ok('autoPlace: every booth passes the same validation as manual placement', ps.every((s) => slotProblem(L, s, ps) === ''))
const zs = [...new Set(ps.map((s) => s.z))].sort((a, b) => a - b)
ok('autoPlace: aisles between rows are at least 4.5 m', zs.every((z, i) => i === 0 || z - zs[i - 1] - 2 * halfExtents({ size: 'medium', rotation: 0 })[1] >= 4.49))
ok('autoPlace respects existing slots', autoPlace(L, ps.slice(0, 5), 3).every((p) => !ps.slice(0, 5).some((s) => overlap(rectOf(s), { x: p.x, z: p.z, hx: 3, hz: 2 }, 0.5))))
ok('nextNumber skips used numbers', nextNumber([slot({ number: '2' }), slot({ number: '1', id: 'q' })]) === '3')
const tiny: Layout = { ...L, hall_width: 30, hall_depth: 24 }
ok('autoPlace reports no room instead of overlapping', autoPlace(tiny, [], 100).length < 100)

// walking
const obs = obstacles(L, ps)
const sp = spawnPoint(L)
ok('spawn point is walkable and outside facing the entrance', walkable(L, obs, sp.x, sp.z) && sp.z > L.hall_depth / 2)
let p = { x: sp.x, z: sp.z }
for (let i = 0; i < 400; i++) p = moveWithCollision(p, 0, -0.1, L, obs)
ok('can walk in through the entrance and straight down the main aisle to the stage', p.z < -10, JSON.stringify(p))
p = { x: 20, z: 5 }; for (let i = 0; i < 100; i++) p = moveWithCollision(p, 0, 0.5, L, obs)
ok('cannot walk out through the south wall away from the door', p.z <= L.hall_depth / 2 - 0.3, JSON.stringify(p))
p = { x: 0, z: 0 }; for (let i = 0; i < 400; i++) p = moveWithCollision(p, 0.3, 0, L, obs)
ok('cannot leave the hall sideways', p.x <= L.hall_width / 2, JSON.stringify(p))
const b0 = ps[0]; const r0 = rectOf(b0)
ok('cannot walk into a booth', !walkable(L, obs, b0.x, b0.z) && !walkable(L, obs, r0.x + r0.hx + 0.1, r0.z))
const start = { x: r0.x + r0.hx + 1.5, z: r0.z }; let q = moveWithCollision(start, -3, 0, L, obs)
ok('collision stops movement at the booth edge', q.x >= r0.x + r0.hx + 0.39, JSON.stringify(q))
ok('every booth approach point is walkable (visitors can always reach every booth)', ps.every((s) => { const a = approachPoint(s); return walkable(L, obs, a.x, a.z) }))
for (const rot of [0, 90, 180, 270]) {
  const s = slot({ rotation: rot, x: -9, z: -2 }); const a = approachPoint(s), fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw)
  const dx = s.x - a.x, dz = s.z - a.z, len = Math.hypot(dx, dz)
  ok(`approach at rotation ${rot} faces the booth`, (fx * dx + fz * dz) / len > 0.999)
}

// scene
const fakeCanvas = () => ({ width: 0, height: 0, getContext: () => ({ fillRect() {}, clearRect() {}, fillText() {}, measureText: () => ({ width: 10 }) }) }) as unknown as HTMLCanvasElement
const views: BoothView[] = [0, 90, 180, 270].map((rot, i) => ({ slot: slot({ id: 'v' + i, number: String(i + 1), rotation: rot, x: -18 + i * 12, z: -4, size: (['small', 'medium', 'large', 'medium'] as const)[i] }), zone: null, name: 'شركة ' + i, sector: 'صناعة', logo: null, published: i !== 3, productImages: [], productCount: i }))
const built = buildScene({ title: 'معرض اختبار', layout: L, booths: views, makeCanvas: fakeCanvas })
ok('scene has one hit target per booth', built.hits.length === views.length)
ok('scene has substantial geometry (hall, arch, desk, stage, meeting, booths)', built.scene.children.length > 40)
built.scene.updateMatrixWorld(true)
const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 200), ray = new THREE.Raycaster()
for (const v of views) {
  const a = approachPoint(v.slot); cam.position.set(a.x, 1.65, a.z); cam.rotation.set(0, a.yaw, 0); cam.updateMatrixWorld(true)
  ray.setFromCamera(new THREE.Vector2(0, 0), cam)
  const hit = ray.intersectObjects(built.hits, false)[0]
  ok(`looking at booth rotation ${v.slot.rotation} selects the right booth`, hit?.object.userData.slotId === v.slot.id)
  const first = ray.intersectObjects(built.scene.children, true)[0]
  let o: THREE.Object3D | null = first?.object ?? null; while (o && o.parent !== built.scene) o = o.parent
  ok(`booth rotation ${v.slot.rotation} is the first thing in view (nothing blocks it)`, !!o && Math.abs(o.position.x - v.slot.x) < 1e-6 && Math.abs(o.position.z - v.slot.z) < 1e-6)
}
cam.position.set(sp.x, 1.65, sp.z); cam.rotation.set(0, 0, 0); cam.updateMatrixWorld(true); ray.setFromCamera(new THREE.Vector2(0, 0), cam)
const firstSpawn = ray.intersectObjects(built.scene.children, true)[0]
ok('from the spawn point the entrance is open and the hall is visible (ray reaches beyond the south wall line)', !!firstSpawn && firstSpawn.point.z < L.hall_depth / 2 - 1, JSON.stringify(firstSpawn?.point))
const box = new THREE.Box3().setFromObject(built.scene)
ok('nothing is built outside the hall plus entrance apron', box.max.z <= L.hall_depth / 2 + 14 && box.min.x >= -L.hall_width / 2 - 1 && box.max.x <= L.hall_width / 2 + 1, box.min.x + ' ' + box.max.x + ' ' + box.max.z)
built.dispose(); ok('dispose runs', true)
const L2: Layout = { ...L, has_stage: false, has_meeting_area: false, entrance_x: 12 }
const b2 = buildScene({ title: 'x', layout: L2, booths: [], makeCanvas: fakeCanvas }); ok('scene builds without stage, meeting area or booths, with a shifted entrance', b2.scene.children.length > 20 && fixedObjects(L2).stage === null && keepOut(L2).length === 3)
console.log(`\n${pass} passed, ${fail} failed`); if (fail) process.exit(1)
void DIMS
