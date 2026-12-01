import { deadline, priorities, progress, roles, statuses } from './domain.js?v=0720d842eb11'

export { deadline, priorities, progress, roles, statuses }

const paths = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  tasks: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M9 5V3h6v2M8 12l2 2 5-5m-7 9h8"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4m-5 3h18m-13 5h2m4 0h2m-8 3h2"/>',
  people: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4m-3-11a4 4 0 0 1 0 8"/><circle cx="9" cy="8" r="4"/>',
  chart: '<path d="M3 4v16h18M8 16v-4m5 4V8m5 8V5"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 10-12h-7z"/>',
  settings: '<path d="M10 3h4l.6 2.5 1.6.9 2.5-.8 2 3.5-1.9 1.8v2.2l1.9 1.8-2 3.5-2.5-.8-1.6.9L14 21h-4l-.6-2.5-1.6-.9-2.5.8-2-3.5 1.9-1.8v-2.2L3.3 9.1l2-3.5 2.5.8 1.6-.9L10 3Z"/><circle cx="12" cy="12" r="3"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8m-8 12a2 2 0 0 0 4 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  alert: '<path d="m10.2 4.3-7.5 13A2 2 0 0 0 4.4 20h15.2a2 2 0 0 0 1.7-2.7l-7.5-13a2 2 0 0 0-3.6 0ZM12 9v4m0 3h.01"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  board: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m6-16v16"/>',
  gantt: '<path d="M4 3v18h17M7 7h8m-4 5h8m-5 5h6"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  filter: '<path d="M4 6h16M7 12h10m-7 6h4"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
  file: '<path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10Zm0 0v7h7m-12 5h8m-8 3h6"/>',
  message: '<path d="M21 11.5a8.4 8.4 0 0 1-9 8.5 9 9 0 0 1-4-.9L3 21l1.9-5a9 9 0 0 1-.9-4A8.4 8.4 0 0 1 12.5 3h.5a8.4 8.4 0 0 1 8 8z"/>',
  repeat: '<path d="m17 2 4 4-4 4m4-4H7a3 3 0 0 0-3 3v1m3 12-4-4 4-4m-4 4h14a3 3 0 0 0 3-3v-1"/>',
  edit: '<path d="m14 6 4 4M4 20l4-1 12-12a2.8 2.8 0 0 0-4-4L4 15l-1 5Z"/>',
  paperclip: '<path d="m8 13 7-7a2 2 0 0 1 3 3l-9 9a4 4 0 0 1-6-6l10-10"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  logout: '<path d="M10 17l5-5-5-5m5 5H3m8-8h7a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-7"/>',
  building: '<path d="M3 21h18M6 21V5l12-2v18M10 8h1m3-1h1m-5 5h1m3 0h1m-5 4h1m3 0h1"/>',
  history: '<path d="M3 4v5h5M3.7 9a9 9 0 1 1 .4 8m7.9-10v5l3 2"/>',
  spark: '<path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5L12 2Z"/>',
}

export function icon(name, size = 20) {
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.tasks}</svg>`
}

export const esc = (value = '') => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))
export const timeZone = 'Asia/Ho_Chi_Minh'
const dateFormatter = new Intl.DateTimeFormat('vi-VN', { timeZone, day: '2-digit', month: '2-digit' })
const timeFormatter = new Intl.DateTimeFormat('vi-VN', { timeZone, dateStyle: 'short', timeStyle: 'short' })
const dateKeyFormatter = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
const fieldFormatter = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export const date = value => value && Number.isFinite(Date.parse(value)) ? dateFormatter.format(new Date(value)) : '—'
export const datetime = value => value && Number.isFinite(Date.parse(value)) ? timeFormatter.format(new Date(value)) : '—'
export const dayKey = value => value && Number.isFinite(new Date(value).getTime()) ? dateKeyFormatter.format(new Date(value)) : ''
export const dateInput = value => value && Number.isFinite(Date.parse(value)) ? fieldFormatter.format(new Date(value)).replace(' ', 'T') : ''
export const fromInput = value => value ? new Date(`${value}+07:00`).toISOString() : null
export const longDate = value => new Intl.DateTimeFormat('vi-VN', { timeZone, weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(value))
export const normalize = value => String(value ?? '').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd')
export const money = value => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value || 0)
export const isOpen = task => task.status !== 'done'
export const isLate = task => isOpen(task) && task.dueAt && Date.parse(task.dueAt) < Date.now()
export const isOnTime = task => task.dueAt && task.completedAt && Date.parse(task.completedAt) <= Date.parse(task.dueAt)

export function options(items, selected, placeholder) {
  return (placeholder === undefined ? '' : `<option value="">${esc(placeholder)}</option>`) + items.map(([value, label]) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`).join('')
}

export function avatar(person, extra = '') {
  if (!person) return '<span class="avatar avatar-neutral" title="Chưa giao">?</span>'
  const initial = person.name.trim().split(/\s+/).slice(-2).map(word => word[0]).join('').toUpperCase()
  const palette = {indigo:'#465add',blue:'#245eca',violet:'#7346c8',green:'#128559',teal:'#087b79',amber:'#a55512',rose:'#bd3c65'}
  const color = /^(#[0-9a-f]{3,8})$/i.test(person.color || '') ? person.color : palette[person.color] || '#255bed'
  return `<span class="avatar ${extra}" style="--avatar:${esc(color)}" title="${esc(person.name)}">${esc(initial)}</span>`
}

export function badge(key, labels, withDot = false) {
  return `<span class="badge ${esc(key)}">${withDot ? '<i></i>' : ''}${esc(labels[key] || key)}</span>`
}

export function labelBar(value) {
  const amount = Math.min(100, Math.max(0, Number(value) || 0))
  return `<span class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${amount}"><i style="--progress:${amount}%"></i></span>`
}

export function empty(title, detail = '', action = '') {
  return `<div class="empty-state"><span class="empty-icon">${icon('tasks', 24)}</span><strong>${esc(title)}</strong>${detail ? `<p>${esc(detail)}</p>` : ''}${action}</div>`
}

export function button(label, glyph, attributes, style = 'secondary') {
  return `<button type="button" class="button ${style}" ${attributes}>${glyph ? icon(glyph, 17) : ''}<span>${label}</span></button>`
}
