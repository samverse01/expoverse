// Only http(s) links are ever rendered as hrefs (blocks javascript: URLs typed into forms).
export function safeUrl(u: string | null | undefined): string | null {
  if (!u) return null
  try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : null } catch { return null }
}
export const statusLabel: Record<string, string> = { pending: 'قيد المراجعة', approved: 'مقبول', rejected: 'مرفوض', new: 'جديد', answered: 'تم الرد', closed: 'مغلق' }
Object.assign(statusLabel, { contacted: 'تم التواصل', qualified: 'مؤهَّل', active: 'نشط', expired: 'منتهٍ', cancelled: 'ملغى' })
export const billingLabel: Record<string, string> = { monthly: 'شهرياً', yearly: 'سنوياً', per_event: 'لكل معرض' }
Object.assign(statusLabel, { draft: 'مسودة', published: 'منشور', archived: 'مؤرشف' })
