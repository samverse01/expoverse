import * as THREE from 'three'
import { DIMS, DOOR_W, APRON, HALL_H, fixedObjects, obstacles, spawnPoint, type Layout, type Rect, type Slot, type Zone } from './layout'
import { safeUrl } from '../lib/util'

export interface BoothView { slot: Slot; zone: Zone | null; name: string; sector: string | null; logo: string | null; published: boolean; productImages: string[]; productCount: number }
export interface BuildInput { title: string; layout: Layout; booths: BoothView[]; makeCanvas?: () => HTMLCanvasElement }
export interface Built { scene: THREE.Scene; hits: THREE.Object3D[]; spawn: { x: number; z: number; yaw: number }; obstacles: Rect[]; dispose: () => void }

const hue = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h / 360 }
const FONT = 'Cairo, Tahoma, "Segoe UI", Arial, sans-serif'

export function buildScene({ title, layout: L, booths, makeCanvas }: BuildInput): Built {
  const mk = makeCanvas ?? (() => document.createElement('canvas'))
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xdbe3f0)
  const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = [], texs: THREE.Texture[] = []
  const W = L.hall_width, D = L.hall_depth, ex = L.entrance_x
  const f = fixedObjects(L)

  const mat = (color: THREE.ColorRepresentation, o: THREE.MeshLambertMaterialParameters = {}) => { const m = new THREE.MeshLambertMaterial({ color, ...o }); mats.push(m); return m }
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene) => {
    const g = new THREE.BoxGeometry(w, h, d); geos.push(g)
    const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); parent.add(mesh); return mesh
  }
  const plane = (w: number, h: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene, rotY = 0) => {
    const g = new THREE.PlaneGeometry(w, h); geos.push(g)
    const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.rotation.y = rotY; parent.add(mesh); return mesh
  }
  const text = (t: string, w: number, h: number, o: { bg?: string; fg?: string } = {}) => {
    const c = mk(); c.width = w; c.height = h
    const g = c.getContext('2d')!
    if (o.bg) { g.fillStyle = o.bg; g.fillRect(0, 0, w, h) }
    g.fillStyle = o.fg ?? '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'
    let size = h * 0.52; g.font = `700 ${size}px ${FONT}`
    const mw = g.measureText(t).width
    if (mw > w * 0.9) { size *= (w * 0.9) / mw; g.font = `700 ${size}px ${FONT}` }
    g.fillText(t, w / 2, h / 2)
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; texs.push(tex); return tex
  }
  const sign = (t: string, w: number, h: number, bg: string, x: number, y: number, z: number, rotY = 0, parent: THREE.Object3D = scene) => {
    const m = new THREE.MeshBasicMaterial({ map: text(t, 512, Math.round((512 * h) / w), { bg }) }); mats.push(m)
    return plane(w, h, m, x, y, z, parent, rotY)
  }
  const loader = new THREE.TextureLoader(); loader.setCrossOrigin('anonymous')
  const loadInto = (url: string | null | undefined, m: THREE.MeshBasicMaterial) => {
    const u = safeUrl(url); if (!u || typeof document === 'undefined') return
    loader.load(u, (t) => { t.colorSpace = THREE.SRGBColorSpace; texs.push(t); m.map = t; m.color.set(0xffffff); m.needsUpdate = true }, undefined, () => {})
  }

  // Lighting
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8e98b4, 1.55))
  const sun = new THREE.DirectionalLight(0xffffff, 0.7); sun.position.set(W / 3, HALL_H * 2, D / 3); scene.add(sun)

  // Floor, main aisle, apron
  const fc = mk(); fc.width = fc.height = 128
  const fg = fc.getContext('2d')!; fg.fillStyle = '#c9cfdc'; fg.fillRect(0, 0, 128, 128); fg.fillStyle = '#bfc6d6'; fg.fillRect(0, 0, 64, 64); fg.fillRect(64, 64, 64, 64)
  const floorTex = new THREE.CanvasTexture(fc); floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(W / 4, D / 4); floorTex.colorSpace = THREE.SRGBColorSpace; texs.push(floorTex)
  const floor = plane(W, D, mat(0xffffff, { map: floorTex }), 0, 0, 0); floor.rotation.x = -Math.PI / 2
  const aisle = plane(4, D, mat(0xe9ecf4), ex, 0.012, 0); aisle.rotation.x = -Math.PI / 2
  const apron = plane(W * 0.6, APRON + 4, mat(0xe3e7ef), ex, 0.005, D / 2 + (APRON + 4) / 2); apron.rotation.x = -Math.PI / 2

  // Walls (south wall leaves the doorway open), ceiling and light strips
  const wall = mat(0xeef1f7), trim = mat(0x1d2547)
  box(W, HALL_H, 0.4, wall, 0, HALL_H / 2, -D / 2)
  box(0.4, HALL_H, D, wall, -W / 2, HALL_H / 2, 0); box(0.4, HALL_H, D, wall, W / 2, HALL_H / 2, 0)
  const lw = ex - DOOR_W / 2 + W / 2, rw = W / 2 - (ex + DOOR_W / 2)
  if (lw > 0.1) box(lw, HALL_H, 0.4, wall, -W / 2 + lw / 2, HALL_H / 2, D / 2)
  if (rw > 0.1) box(rw, HALL_H, 0.4, wall, W / 2 - rw / 2, HALL_H / 2, D / 2)
  box(W, 0.3, D, trim, 0, HALL_H + 0.15, 0)
  const strip = mat(0xffffff, { emissive: 0xffffff })
  for (let x = -W / 2 + 6; x < W / 2 - 3; x += 12) for (let z = -D / 2 + 6; z < D / 2 - 3; z += 12) box(5, 0.08, 0.5, strip, x, HALL_H - 0.05, z)

  // Entrance arch with the exhibition identity (outside face) and a welcome plate (inside face)
  const arch = mat(0x1d2547)
  box(0.7, HALL_H * 0.72, 0.7, arch, ex - DOOR_W / 2 - 0.35, HALL_H * 0.36, D / 2); box(0.7, HALL_H * 0.72, 0.7, arch, ex + DOOR_W / 2 + 0.35, HALL_H * 0.36, D / 2)
  box(DOOR_W + 1.8, 1.8, 0.7, arch, ex, HALL_H * 0.72 + 0.9, D / 2)
  sign(title, DOOR_W + 1.4, 1.5, '#1d2547', ex, HALL_H * 0.72 + 0.9, D / 2 + 0.37)
  sign('أهلاً بكم', DOOR_W + 1.4, 1.2, '#1d2547', ex, HALL_H * 0.72 + 0.9, D / 2 - 0.37, Math.PI)

  // Reception and information desk
  box(f.reception.hx * 2, 1.1, f.reception.hz * 2, mat(0x2b3a7a), f.reception.x, 0.55, f.reception.z)
  box(f.reception.hx * 2 + 0.2, 0.1, f.reception.hz * 2 + 0.2, mat(0xf2f4fa), f.reception.x, 1.15, f.reception.z)
  sign('الاستقبال والمعلومات', 4.2, 0.9, '#2b3a7a', f.reception.x, 3.4, f.reception.z)
  box(0.08, 2.1, 0.08, trim, f.reception.x, 2.2, f.reception.z)

  // Stage
  if (f.stage) {
    const s = f.stage
    box(s.hx * 2, 0.5, s.hz * 2, mat(0x30365a), s.x, 0.25, s.z)
    box(s.hx * 2, 4.2, 0.3, mat(0x1d2547), s.x, 2.6, s.z - s.hz + 0.3)
    sign(title, s.hx * 2 - 1, 2, '#1d2547', s.x, 3, s.z - s.hz + 0.5)
    sign('المنصة الرئيسية', 5, 0.9, '#7a3aa8', s.x, 6.2, s.z + s.hz + 2)
  }
  // Meeting area
  if (f.meeting) {
    const m = f.meeting
    plane(m.hx * 2, m.hz * 2, mat(0x3f6b61), m.x, 0.015, m.z).rotation.x = -Math.PI / 2
    for (const [dx, dz] of [[-1.8, -2.4], [1.8, -2.4], [-1.8, 2.4], [1.8, 2.4]]) {
      const g = new THREE.CylinderGeometry(0.7, 0.7, 0.75, 16); geos.push(g)
      const t = new THREE.Mesh(g, mat(0xf2f4fa)); t.position.set(m.x + dx, 0.38, m.z + dz); scene.add(t)
    }
    sign('منطقة الاجتماعات', 4.4, 0.9, '#3f6b61', m.x, 4.2, m.z, -Math.PI / 2)
  }

  // Zone signs hang above the centre of each zone's booths
  const byZone = new Map<string, BoothView[]>()
  booths.forEach((b) => { if (b.zone) byZone.set(b.zone.id, [...(byZone.get(b.zone.id) ?? []), b]) })
  byZone.forEach((bs) => {
    const cx = bs.reduce((s, b) => s + b.slot.x, 0) / bs.length, cz = bs.reduce((s, b) => s + b.slot.z, 0) / bs.length
    sign(bs[0].zone!.name, 5.5, 1, bs[0].zone!.color, cx, HALL_H - 1.6, cz)
    box(0.05, 1.2, 0.05, trim, cx, HALL_H - 0.6, cz)
  })

  // Booths: back wall, side panels, fascia with logo and name, number plate, counter, screen, pedestals
  const hits: THREE.Object3D[] = []
  const hitMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); mats.push(hitMat)
  for (const b of booths) {
    const [w, d] = DIMS[b.slot.size]
    const g = new THREE.Group(); g.position.set(b.slot.x, 0, b.slot.z); g.rotation.y = (b.slot.rotation * Math.PI) / 180; scene.add(g)
    const brand = new THREE.Color().setHSL(hue(b.name), 0.55, 0.42), light = brand.clone().offsetHSL(0, -0.1, 0.38)
    const carpet = b.zone ? new THREE.Color(b.zone.color).multiplyScalar(0.8) : brand.clone().multiplyScalar(0.7)
    plane(w, d, mat(carpet), 0, 0.02, 0, g).rotation.x = -Math.PI / 2
    box(w, 3.2, 0.14, mat(light), 0, 1.6, -d / 2 + 0.07, g)
    box(0.12, 2.6, d * 0.7, mat(light), -w / 2 + 0.06, 1.3, -d / 2 + d * 0.35, g); box(0.12, 2.6, d * 0.7, mat(light), w / 2 - 0.06, 1.3, -d / 2 + d * 0.35, g)
    box(w, 0.7, 0.18, mat(brand), 0, 3.35, d / 2 - 0.3, g)
    for (const sx of [-1, 1]) box(0.12, 3.0, 0.12, mat(0xdfe3ee), sx * (w / 2 - 0.1), 1.5, d / 2 - 0.3, g)
    const fasciaMat = new THREE.MeshBasicMaterial({ map: text(b.name, 640, 96, { bg: '#' + brand.getHexString() }) }); mats.push(fasciaMat)
    plane(w - 0.2, 0.6, fasciaMat, 0, 3.35, d / 2 - 0.2, g)
    if (b.logo) { const lm = new THREE.MeshBasicMaterial({ color: 0xffffff }); mats.push(lm); plane(0.6, 0.6, lm, -(w / 2 - 0.5), 3.35, d / 2 - 0.19, g); loadInto(b.logo, lm) }
    sign(b.slot.number, 1.1, 0.55, '#1d2547', 0, 4.15, d / 2 - 0.3, 0, g)
    box(Math.min(2.2, w * 0.4), 1, 0.6, mat(brand), 0, 0.5, d / 2 - 1.3, g)
    // screen: first product image when there is one, otherwise the company name and sector
    const screen = new THREE.MeshBasicMaterial({ map: text(b.published ? [b.name, b.sector].filter(Boolean).join(' · ') : 'الجناح قيد الإعداد', 512, 192, { bg: '#161b36' }) }); mats.push(screen)
    plane(w * 0.6, 1.5, screen, 0, 1.9, -d / 2 + 0.16, g)
    if (b.published && b.productImages[0]) { const sm = new THREE.MeshBasicMaterial({ color: 0x777777 }); mats.push(sm); plane(w * 0.6, 1.5, sm, 0, 1.9, -d / 2 + 0.17, g); loadInto(b.productImages[0], sm) }
    if (b.published) {
      const n = Math.min(3, b.productCount)
      for (let i = 0; i < n; i++) {
        const px = (i - (n - 1) / 2) * Math.min(1.6, (w - 1.2) / 2)
        const cg = new THREE.CylinderGeometry(0.34, 0.4, 0.9, 16); geos.push(cg)
        const ped = new THREE.Mesh(cg, mat(0xf2f4fa)); ped.position.set(px, 0.45, -d / 2 + 1.3); g.add(ped)
        const im = new THREE.MeshBasicMaterial({ color: brand }); mats.push(im); plane(0.55, 0.55, im, px, 1.3, -d / 2 + 1.3, g); loadInto(b.productImages[i], im)
      }
    }
    const hg = new THREE.BoxGeometry(w + 0.4, 3.6, d + 0.4); geos.push(hg)
    const hit = new THREE.Mesh(hg, hitMat); hit.position.set(0, 1.8, 0); hit.userData.slotId = b.slot.id; g.add(hit); hits.push(hit)
  }

  const slots = booths.map((b) => b.slot)
  return {
    scene, hits, spawn: spawnPoint(L), obstacles: obstacles(L, slots),
    dispose: () => { geos.forEach((x) => x.dispose()); mats.forEach((x) => x.dispose()); texs.forEach((x) => x.dispose()) },
  }
}
