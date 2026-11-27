import * as THREE from 'three'
import { EYE, moveWithCollision, type Layout, type Rect } from './layout'

// First-person walker: keyboard, pointer lock (drag fallback), touch look + virtual joystick, collision, eased "go to".
export class Walker {
  x: number; z: number; yaw: number; pitch = 0
  joy = { x: 0, y: 0 }
  private v = { x: 0, z: 0 }
  private keys = new Set<string>()
  private anim: { from: [number, number, number]; to: [number, number, number]; t: number } | null = null
  private touch: { id: number; x: number; y: number; moved: boolean } | null = null
  private drag = false
  private off: (() => void)[] = []

  constructor(private dom: HTMLElement, private camera: THREE.PerspectiveCamera, private layout: Layout, private obs: Rect[], start: { x: number; z: number; yaw: number }, private onTap: (cx: number, cy: number) => void) {
    this.x = start.x; this.z = start.z; this.yaw = start.yaw
    camera.rotation.order = 'YXZ'
    const on = <K extends keyof WindowEventMap>(t: EventTarget, e: string, fn: (ev: any) => void, o?: AddEventListenerOptions) => { t.addEventListener(e, fn, o); this.off.push(() => t.removeEventListener(e, fn)) } // eslint-disable-line
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)
    on(window, 'keydown', (e: KeyboardEvent) => { if (!typing(e.target)) { this.keys.add(e.code); if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault() } })
    on(window, 'keyup', (e: KeyboardEvent) => this.keys.delete(e.code))
    on(window, 'blur', () => this.keys.clear())
    on(dom, 'mousedown', () => { this.drag = true })
    on(window, 'mouseup', () => { this.drag = false })
    on(window, 'mousemove', (e: MouseEvent) => { if (document.pointerLockElement === dom || this.drag) this.look(e.movementX, e.movementY, 0.0024) })
    on(dom, 'touchstart', (e: TouchEvent) => { const t = e.changedTouches[0]; if (!this.touch) this.touch = { id: t.identifier, x: t.clientX, y: t.clientY, moved: false } }, { passive: true })
    on(dom, 'touchmove', (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) if (this.touch && t.identifier === this.touch.id) {
        const dx = t.clientX - this.touch.x, dy = t.clientY - this.touch.y
        if (Math.abs(dx) + Math.abs(dy) > 6) this.touch.moved = true
        this.look(dx, dy, 0.005); this.touch.x = t.clientX; this.touch.y = t.clientY
      }
    }, { passive: true })
    on(dom, 'touchend', (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) if (this.touch && t.identifier === this.touch.id) { if (!this.touch.moved) this.onTap(t.clientX, t.clientY); this.touch = null }
    }, { passive: true })
    this.apply()
  }
  private look(dx: number, dy: number, k: number) { this.yaw -= dx * k; this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch - dy * k)) }
  goTo(x: number, z: number, yaw: number) {
    // shortest turn
    let dy = yaw - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy))
    this.anim = { from: [this.x, this.z, this.yaw], to: [x, z, this.yaw + dy], t: 0 }; this.pitch = 0
  }
  update(dt: number) {
    if (this.anim) {
      this.anim.t = Math.min(1, this.anim.t + dt / 1.2)
      const e = this.anim.t < 0.5 ? 2 * this.anim.t ** 2 : 1 - (-2 * this.anim.t + 2) ** 2 / 2
      const [fx, fz, fy] = this.anim.from, [tx, tz, ty] = this.anim.to
      this.x = fx + (tx - fx) * e; this.z = fz + (tz - fz) * e; this.yaw = fy + (ty - fy) * e
      if (this.anim.t >= 1) this.anim = null
    } else {
      const k = this.keys
      const fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - this.joy.y
      const str = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + this.joy.x
      const speed = k.has('ShiftLeft') || k.has('ShiftRight') ? 6.5 : 3.8
      const len = Math.hypot(fwd, str) || 1, s = Math.sin(this.yaw), c = Math.cos(this.yaw)
      const tx = ((-s * fwd + c * str) / Math.max(1, len)) * speed, tz = ((-c * fwd - s * str) / Math.max(1, len)) * speed
      const a = Math.min(1, dt * 10)
      this.v.x += (tx - this.v.x) * a; this.v.z += (tz - this.v.z) * a
      const p = moveWithCollision(this, this.v.x * dt, this.v.z * dt, this.layout, this.obs)
      this.x = p.x; this.z = p.z
    }
    this.apply()
  }
  private apply() { this.camera.position.set(this.x, EYE, this.z); this.camera.rotation.set(this.pitch, this.yaw, 0) }
  detach() { this.off.forEach((f) => f()); this.off = [] }
}
