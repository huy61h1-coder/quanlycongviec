import { canManage } from './domain.js?v=0720d842eb11'
import { avatar, button, datetime, dayKey, esc, fromInput, icon, isLate, isOpen, normalize, options, roles } from './ui.js?v=0720d842eb11'
import { automationPage, getPerson, metrics, overview, pageHeading, pages, reportsPage, taskPage, teamPage } from './views.js?v=0720d842eb11'
import { departmentEditor, detail, noteEditor, personEditor, taskEditor, templateEditor } from './forms.js?v=0720d842eb11'
import { suggestChecklist, weeklyPanel } from './weekly.js?v=0720d842eb11'

const root = document.querySelector('#app')
const feedback = document.querySelector('#feedback')
const browserOnly = document.body.dataset.storage === 'browser'
const demoModule = browserOnly ? import('./browser-demo.js?v=0720d842eb11') : null
const validPages = Object.keys(pages)
const parsePage = () => validPages.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview'
const initialFilters = () => ({status:'all',department:'all',priority:'all'})
let session
let state
let page = parsePage()
let filters = initialFilters()
let tab = page === 'calendar' ? 'calendar' : 'list'
let month = dayKey(new Date()).slice(0,7)
let period = 7
let selected = null
let form = null
let popup = null
let navOpen = false
let processing = false
let returnFocus = null
let currentNotices = []

const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(`nhipviec:${key}`)) ?? fallback } catch { return fallback } },
  set(key,value) { try { localStorage.setItem(`nhipviec:${key}`,JSON.stringify(value)) } catch { /* Browser storage is optional. */ } },
}

async function api(path, {method='GET',payload,files} = {}) {
  if (browserOnly) return (await demoModule).demoApi(path,{method,payload,files})
  const response = await fetch(`/api/${path}`,{method,headers:payload ? {'Content-Type':'application/json'} : undefined,body:files || (payload ? JSON.stringify(payload) : undefined),cache:'no-store'})
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw Object.assign(new Error(result.error || 'Không thể kết nối đến ứng dụng.'),{status:response.status})
  return result
}

function accept(data) { state = {...data,mode:session.mode,browserOnly} }

function toast(message, error = false) {
  const element = document.createElement('div')
  element.className = `toast ${error ? 'error' : ''}`
  element.innerHTML = `${icon(error ? 'alert' : 'checkCircle',20)}<span>${esc(message)}</span>`
  feedback.append(element)
  setTimeout(() => element.remove(),4500)
}

function go(next, keepFilters = false) {
  if (!validPages.includes(next)) return
  if (!keepFilters && page !== next) filters = initialFilters()
  if (page !== next) {
    tab = next === 'calendar' ? 'calendar' : 'list'
    window.scrollTo({top:0})
  }
  page = next
  if (location.hash !== `#${page}`) history.pushState(null,'',`#${page}`)
  navOpen = false
  popup = null
  selected = null
  form = null
  render()
}

function taskFilter(task) {
  if (filters.department !== 'all' && task.departmentId !== filters.department) return false
  if (filters.priority !== 'all' && task.priority !== filters.priority) return false
  if (filters.status === 'overdue') return isLate(task)
  if (filters.status === 'mine') return task.assigneeId === state.actor.id
  return filters.status === 'all' || task.status === filters.status
}

function brand() {
  return `<button type="button" class="brand" data-page="overview"><span class="brand-mark"><img src="./icon.svg?v=0720d842eb11" width="38" height="38" alt=""></span><span><strong>Nhịp Việc</strong><small>QUẢN LÝ CÔNG VIỆC</small></span></button>`
}

function navigation() {
  const groups = [['KHÔNG GIAN LÀM VIỆC',['overview','tasks','calendar']],['QUẢN TRỊ',['team','reports','automation']],['HỆ THỐNG',['settings']]]
  return groups.map(([label,ids]) => `<div class="nav-group"><div class="nav-label">${label}</div>${ids.map(id => `<button type="button" class="nav-link ${page === id ? 'active' : ''}" ${page === id ? 'aria-current="page"' : ''} data-page="${id}">${icon(pages[id][1],18)}<span>${pages[id][0]}</span>${id === 'tasks' ? `<small class="nav-count">${state.tasks.filter(isOpen).length}</small>` : ''}</button>`).join('')}</div>`).join('')
}

function sidebar() {
  return `<aside class="sidebar">${brand()}<nav class="navigation" aria-label="Điều hướng chính">${navigation()}</nav><div class="sidebar-footer">${session.mode === 'demo' ? `<button type="button" class="workspace-card" data-toggle="profile"><span class="workspace-icon">${icon('layers',17)}</span><span><strong>Không gian mẫu</strong><small>${browserOnly ? 'Dữ liệu lưu trong trình duyệt' : 'Đổi vai trò để trải nghiệm'}</small></span></button>` : ''}<button type="button" class="profile" data-toggle="profile" aria-expanded="${popup === 'profile'}">${avatar(state.actor)}<span><strong>${esc(state.actor.name)}</strong><small>${esc(roles[state.actor.role])}</small></span>${icon('down',15)}</button></div>${popup === 'profile' ? profilePopup() : ''}</aside>`
}

function profilePopup() {
  const personas = session.personas || []
  return `<div class="profile-popup floating-panel"><strong>${session.mode === 'demo' ? 'Thử vai trò khác' : esc(state.actor.name)}</strong>${personas.length ? personas.map(person => `<button type="button" data-persona="${esc(person.id)}" class="profile-option ${person.id === state.actor.id ? 'active' : ''}">${avatar(person)}<span>${esc(person.name)}<small>${esc(roles[person.role])}</small></span></button>`).join('') : `<small>${esc(state.actor.email)}</small>${session.mode === 'local' ? button('Đăng xuất','logout','data-logout','secondary small') : '<a class="button secondary small" href="/signout-with-chatgpt?return_to=%2F" target="_top">Đăng xuất</a>'}`}</div>`
}

function header() {
  const unseen = currentNotices.filter(notice => !store.get(`read:${state.actor.id}`,[]).includes(notice.id)).length
  const workspace = state.settings.workspaceName === 'Nhịp Việc' ? 'Không gian làm việc' : state.settings.workspaceName
  return `<header class="topbar"><div class="breadcrumbs"><button type="button" class="icon-button mobile-menu" data-menu aria-label="Mở điều hướng" aria-expanded="${navOpen}">${icon('menu')}</button><span class="breadcrumb-root">${esc(workspace)}</span><span class="breadcrumb-divider">${icon('chevron',14)}</span><strong>${pages[page][0]}</strong></div><div class="top-actions"><div class="search" role="search">${icon('search',18)}<input id="global-search" type="search" placeholder="Tìm công việc..." aria-label="Tìm công việc" autocomplete="off"><kbd aria-hidden="true">Ctrl K</kbd><div id="search-results" class="floating-panel search-results" hidden></div></div><div class="notification-anchor"><button type="button" class="icon-button notification-toggle" data-toggle="notifications" aria-label="Thông báo${unseen ? `, ${unseen} chưa đọc` : ''}" aria-expanded="${popup === 'notifications'}">${icon('bell',21)}${unseen ? '<i class="notification-dot"></i>' : ''}</button>${popup === 'notifications' ? notificationsPanel() : ''}</div>${state.actor.role !== 'employee' ? button('Tạo công việc','plus','data-form="task"','primary create-task') : ''}</div></header>`
}

function notices() {
  const list = []
  const now = Date.now()
  const me = state.actor
  const mention = `@${normalize(me.name)}`
  const reminderHours = state.settings.reminders || [24,2]
  for (const task of state.tasks) {
    const involved = [task.assigneeId,...(task.collaborators || []),...(task.watchers || [])].includes(me.id)
    const managed = canManage(state,me,task)
    if (state.settings.notify && task.status !== 'done' && task.dueAt && (involved || managed)) {
      const hours = (Date.parse(task.dueAt)-now)/3_600_000
      const threshold = [...reminderHours].sort((left,right) => left-right).find(hoursBefore => hours <= hoursBefore)
      if (hours < 0 || threshold) list.push({id:`deadline:${task.id}:${task.dueAt}:${hours < 0 ? 'late' : threshold}`, task:task.id, title:task.title, text:hours < 0 ? 'Công việc đã quá hạn' : `Đến hạn trong vòng ${threshold} giờ`, icon:hours < 0 ? 'alert' : 'clock',time:task.dueAt,rank:hours < 0 ? 1 : 2})
    }
    if (task.status === 'review' && managed) list.push({id:`review:${task.id}:${task.history?.findLast(entry => entry.action === 'submitted')?.id || task.updatedAt}`,task:task.id,title:task.title,text:'Đang chờ nghiệm thu',icon:'checkCircle',time:task.updatedAt,rank:2})
    for (const comment of task.comments || []) {
      if (comment.authorId !== me.id && normalize(comment.text).includes(mention)) list.push({id:`mention:${comment.id}`,task:task.id,title:task.title,text:'Bạn được nhắc đến trong bình luận',icon:'message',time:comment.createdAt,rank:0})
    }
    const assigned = task.history?.findLast(entry => entry.action === 'assigned' || entry.action === 'created')
    if (task.assigneeId === me.id && assigned?.authorId !== me.id && assigned?.createdAt && now-Date.parse(assigned.createdAt) < 7*86_400_000) list.push({id:`assigned:${task.id}:${assigned.id}`,task:task.id,title:task.title,text:'Có công việc được giao cho bạn',icon:'tasks',time:assigned.createdAt,rank:2})
  }
  return list.sort((left,right) => left.rank-right.rank || Date.parse(right.time)-Date.parse(left.time)).slice(0,40)
}

function notificationsPanel() {
  const seen = store.get(`read:${state.actor.id}`,[])
  return `<section class="floating-panel notification-panel"><header><h2>Thông báo</h2>${button('Đánh dấu đã đọc','','data-mark-read','ghost small')}</header><div class="notification-list">${currentNotices.map(notice => `<button type="button" class="notice ${seen.includes(notice.id) ? '' : 'unread'}" data-task="${esc(notice.task)}" data-notice="${esc(notice.id)}"><span class="notice-icon">${icon(notice.icon,18)}</span><span><strong>${esc(notice.title)}</strong><small>${esc(notice.text)} · ${datetime(notice.time)}</small></span></button>`).join('') || '<p>Bạn chưa có thông báo.</p>'}</div></section>`
}

function renderSettings() {
  const admin = state.actor.role === 'admin'
  const notificationEnabled = typeof Notification !== 'undefined' && Notification.permission === 'granted'
  return `${pageHeading('HỆ THỐNG','Cài đặt','Quản lý thông tin không gian làm việc và nhắc hạn.')}<div class="settings-grid"><section class="panel"><header class="panel-heading"><div><h2>Không gian làm việc</h2><p>Quy tắc nhắc hạn dùng cho toàn đội</p></div></header><div class="panel-body"><form data-submit="settings"><div class="form-grid"><label class="field wide"><span>Tên không gian làm việc</span><input name="workspaceName" value="${esc(state.settings.workspaceName)}" maxlength="80" required ${admin ? '' : 'disabled'}></label><label class="field wide"><span>Nhắc trước hạn (giờ)</span><input name="reminders" value="${esc(state.settings.reminders?.join(', '))}" placeholder="24, 2" ${admin ? '' : 'disabled'}><small>Có thể khai báo nhiều mốc, cách nhau bằng dấu phẩy.</small></label><label class="check-row wide"><input type="checkbox" name="notify" ${state.settings.notify ? 'checked' : ''} ${admin ? '' : 'disabled'}> Hiện nhắc hạn trong ứng dụng</label></div>${admin ? '<button type="submit" class="button primary">Lưu cài đặt</button>' : ''}</form></div></section><section class="panel"><header class="panel-heading"><div><h2>Thông báo trình duyệt</h2><p>Nhắc việc trong lúc ứng dụng đang mở</p></div></header><div class="panel-body"><p>${notificationEnabled ? 'Trình duyệt đã cấp quyền thông báo.' : 'Bật quyền để trình duyệt hiện các nhắc hạn mới.'}</p>${button(notificationEnabled ? 'Đã cấp quyền' : 'Bật thông báo','bell','data-permission' + (notificationEnabled ? ' disabled' : ''))}</div></section></div>`
}

function renderPage() {
  if (page === 'overview') return overview(state,period)
  if (page === 'tasks' || page === 'calendar') return taskPage(state,state.tasks.filter(taskFilter),filters,tab,month,page === 'calendar')
  if (page === 'team') return teamPage(state)
  if (page === 'reports') return reportsPage(state,period) + weeklyPanel(state)
  if (page === 'automation') return automationPage(state)
  return renderSettings()
}

function activeTask() { return state.tasks.find(task => task.id === selected) }

function renderForm(task) {
  if (!form) return ''
  if (form.kind === 'task') return taskEditor(state,{},state.templates.find(template => template.id === form.id))
  if (form.kind === 'task-edit' && task) return taskEditor(state,task)
  if (form.kind === 'person') return personEditor(state,getPerson(state,form.id))
  if (form.kind === 'department') return departmentEditor(state,state.departments.find(item => item.id === form.id))
  if (form.kind === 'template') return templateEditor(state.templates.find(item => item.id === form.id))
  if (task && ['return','reopen'].includes(form.kind)) return noteEditor(form.kind,task)
  return ''
}

function render() {
  if (!state) return renderEntry()
  currentNotices = notices()
  const task = activeTask()
  const lastScroll = document.querySelector('.drawer-body')?.scrollTop || 0
  root.innerHTML = `<div class="app-shell ${navOpen ? 'nav-open' : ''}">${navOpen ? '<button type="button" class="sidebar-overlay" data-menu aria-label="Đóng điều hướng"></button>' : ''}${sidebar()}<div class="workspace" ${task || form ? 'inert' : ''}>${header()}<main class="content" id="main-content">${renderPage()}</main></div></div>${task ? detail(task,state) : ''}${renderForm(task)}`
  if (lastScroll && document.querySelector('.drawer-body')) document.querySelector('.drawer-body').scrollTop = lastScroll
  if (task || form) {
    root.querySelector('.sidebar').inert = true
    if (form && task) root.querySelector('.drawer').inert = true
  }
  document.body.classList.toggle('has-modal',Boolean(task || form))
  root.removeAttribute('aria-busy')
}

function renderEntry(error = '') {
  document.body.classList.remove('has-modal')
  const setup = session?.needsSetup
  const local = session?.mode === 'local'
  const setupCode = session?.setupCodeRequired
  const title = error ? 'Không thể mở ứng dụng' : setup ? 'Thiết lập không gian làm việc' : local ? 'Đăng nhập Nhịp Việc' : 'Mở không gian làm việc'
  const content = error ? `<p>${esc(error)}</p>${button('Thử lại','','data-reload','primary')}` : local ? `<p>${setup ? 'Tạo tài khoản quản trị đầu tiên để bắt đầu.' : 'Dùng email và mật khẩu của bạn. Nếu được mời lần đầu, hãy nhập mã kích hoạt.'}</p><form class="entry-form" data-submit="login">${setup ? '<label class="field"><span>Họ và tên</span><input name="name" autocomplete="name" required maxlength="100"></label>' : ''}<label class="field"><span>Email</span><input name="email" type="email" autocomplete="email" required></label><label class="field"><span>Mật khẩu</span><input name="password" type="password" autocomplete="${setup ? 'new-password' : 'current-password'}" minlength="${setup ? '10' : '1'}" required></label>${!setup || setupCode ? `<label class="field"><span>${setup ? 'Mã khởi tạo' : 'Mã kích hoạt (lần đầu)'}</span><input name="code" ${setupCode ? 'required' : ''} autocomplete="off"></label>` : ''}<p class="form-error" role="alert" hidden></p><button class="button primary" type="submit">${setup ? 'Tạo tài khoản quản trị' : 'Đăng nhập'}</button></form>` : session?.inviteRequired ? '<p>Email ChatGPT của bạn chưa được thêm vào Nhịp Việc. Hãy liên hệ quản trị viên để được thêm vào danh sách nhân sự.</p>' : '<a class="button primary" href="/signin-with-chatgpt?return_to=%2F" target="_top">Đăng nhập bằng ChatGPT</a>'
  root.innerHTML = `<main class="entry-screen"><div class="entry-card panel">${brand()}<h1>${title}</h1>${content}</div></main>`
  root.removeAttribute('aria-busy')
}

function focusPanel(type) {
  requestAnimationFrame(() => root.querySelector(type === 'form' ? '.form-dialog input:not([type="hidden"]), .form-dialog textarea, .form-dialog [data-close]' : '.task-drawer [data-close]')?.focus())
}

function openForm(kind,id) {
  returnFocus = document.activeElement
  form = {kind,id}
  popup = null
  render()
  updateAssignmentWarning()
  focusPanel('form')
}

function openTask(id) {
  if (!state.tasks.some(task => task.id === id)) return
  returnFocus = document.activeElement
  popup = null
  form = null
  selected = id
  render()
  focusPanel('task')
}

function closeLayer(layer) {
  if (layer === 'form') form = null
  if (layer === 'task') selected = null
  render()
  if (layer === 'form' && selected) return focusPanel('task')
  if (returnFocus?.isConnected) returnFocus.focus()
  else if (layer === 'task') root.querySelector('.breadcrumbs button:not([hidden]), #global-search')?.focus()
}

async function mutate(command,message) {
  const data = await api('command',{method:'POST',payload:command})
  accept(data)
  if (message) toast(message)
}

async function upload(id,file) {
  const files = new FormData()
  files.append('file',file)
  accept(await api(`tasks/${encodeURIComponent(id)}/attachments`,{method:'POST',files}))
  toast('Đã đính kèm tệp.')
}

async function perform(action) {
  if (processing) return
  processing = true
  try { await action() } catch (error) { toast(error.message,true) } finally { processing = false }
}

function updateAssignmentWarning() {
  const assignee = root.querySelector('[data-assignee]')
  const warning = root.querySelector('#assignment-warning')
  if (!assignee || !warning) return ''
  const person = getPerson(state,assignee.value)
  if (!person) return warning.textContent = ''
  const today = dayKey(new Date())
  const ends = root.querySelector('[data-due-input]')?.value.slice(0,10) || today
  const starts = assignee.form.elements.startAt.value.slice(0,10) || today
  const text = []
  if (person.leaveFrom && person.leaveTo && starts <= dayKey(person.leaveTo) && ends >= dayKey(person.leaveFrom)) text.push(`${person.name} có lịch nghỉ trùng thời gian thực hiện.`)
  const open = state.tasks.filter(task => task.id !== selected && task.assigneeId === person.id && isOpen(task)).length
  if (person.capacity && open >= person.capacity) text.push(`Tải công việc đã đạt ${open}/${person.capacity} việc đang mở.`)
  warning.textContent = text.join(' ')
  return warning.textContent
}

function formValues(element) { return Object.fromEntries(new FormData(element)) }
const lines = value => String(value || '').split(/\r?\n/).map(item => item.trim()).filter(Boolean)
const numbers = value => String(value || '').split(',').map(item => item.trim()).filter(Boolean).map(Number)

async function saveForm(element) {
  const kind = element.dataset.submit
  const id = element.dataset.item || undefined
  const values = formValues(element)
  if (kind === 'login') {
    session = await api('login',{method:'POST',payload:values})
    accept(await api('state'))
  } else if (kind === 'task') {
    const before = new Set(state.tasks.map(task => task.id))
    const existing = activeTask()
    const used = new Set()
    const checklist = lines(values.checklist).map(title => {
      const previous = existing?.checklist?.find(item => item.title === title && !used.has(item.id))
      if (previous) used.add(previous.id)
      return previous || {title,done:false}
    })
    const formData = new FormData(element)
    const task = {id,title:values.title,description:values.description,departmentId:values.departmentId || null,assigneeId:values.assigneeId || null,startAt:fromInput(values.startAt),dueAt:fromInput(values.dueAt),priority:values.priority,repeat:values.repeat,collaborators:formData.getAll('collaborators'),watchers:formData.getAll('watchers'),tags:String(values.tags || '').split(',').map(tag => tag.trim()).filter(Boolean),checklist,estimateMinutes:Number(values.estimateMinutes || 0),budget:Number(values.budget || 0),cost:Number(values.cost || 0)}
    await mutate({type:'task.save',task},id ? 'Đã cập nhật công việc.' : 'Đã tạo công việc.')
    const created = id || state.tasks.filter(item => !before.has(item.id) && item.authorId === state.actor.id && item.title === task.title.trim()).sort((left,right) => Date.parse(right.createdAt)-Date.parse(left.createdAt))[0]?.id
    if (!id && created) selected = created
    if (!id && created && values.file?.size) {
      try { await upload(created,values.file) } catch (error) { toast(`Đã tạo việc. ${error.message}`,true) }
    }
  } else if (kind === 'person') {
    await mutate({type:'person.save',person:{...values,id,departmentId:values.departmentId || null,capacity:Number(values.capacity),leaveFrom:values.leaveFrom || null,leaveTo:values.leaveTo || null}},'Đã lưu hồ sơ nhân sự.')
  } else if (kind === 'department') {
    await mutate({type:'department.save',department:{...values,id,parentId:values.parentId || null}},'Đã lưu phòng ban.')
  } else if (kind === 'template') {
    await mutate({type:'template.save',template:{...values,id,checklist:lines(values.checklist)}},'Đã lưu mẫu công việc.')
  } else if (kind === 'settings') {
    await mutate({type:'settings.save',settings:{workspaceName:values.workspaceName,notify:Boolean(values.notify),reminders:numbers(values.reminders)}},'Đã lưu cài đặt.')
  } else if (kind === 'comment') {
    await mutate({type:'task.comment',id:selected,text:values.text},'Đã gửi bình luận.')
  } else if (kind === 'time') {
    await mutate({type:'task.time',id:selected,mode:'add',minutes:Number(values.minutes)},'Đã ghi thời gian.')
  } else if (kind === 'return' || kind === 'reopen') {
    await mutate({type:'task.status',id,status:'doing',note:values.note},kind === 'return' ? 'Đã trả lại công việc.' : 'Đã mở lại công việc.')
  }
  form = null
  render()
  if (selected && !['comment','time'].includes(kind)) focusPanel('task')
}

function setStatus(id,status) {
  const task = state.tasks.find(item => item.id === id)
  if (!task || task.status === status) return
  if (status === 'doing' && ['review','done'].includes(task.status) && canManage(state,state.actor,task)) {
    if (selected !== id) openTask(id)
    return openForm(task.status === 'review' ? 'return' : 'reopen')
  }
  return perform(async () => { await mutate({type:'task.status',id,status},'Đã cập nhật trạng thái.'); render() })
}

function exportReport(kind) {
  if (kind === 'pdf') return window.print()
  const report = metrics(state,period)
  const escapeCsv = value => {
    const raw = String(value ?? '')
    const protectedValue = /^[\s]*[=+\-@]/.test(raw) || /^[\t\r\n]/.test(raw) ? `'${raw}` : raw
    return `"${protectedValue.replace(/"/g,'""')}"`
  }
  const rows = [
    ['Báo cáo công việc',`${period} ngày`,dayKey(new Date())],['Tỷ lệ đúng hạn',report.onTime],['Tỷ lệ trễ hạn',report.late],[],
    ['Nhân sự','Hoàn thành','Đang mở','Giờ xử lý trung bình','Số lần trả lại'],...report.staff.map(row => [row.person.name,row.done,row.open,row.average,row.returns]),[],
    ['Phòng ban','Hoàn thành trong kỳ','Tồn đọng','Quá hạn'],...report.departments.map(row => [row.department.name,row.done,row.open,row.late]),
  ]
  const url = URL.createObjectURL(new Blob(['\ufeff'+rows.map(row => row.map(escapeCsv).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
  const download = document.createElement('a')
  download.href = url
  download.download = `nhip-viec-bao-cao-${dayKey(new Date())}.csv`
  download.click()
  setTimeout(() => URL.revokeObjectURL(url),5000)
}

function readNotices(ids) {
  const key = `read:${state.actor.id}`
  store.set(key,[...new Set([...store.get(key,[]),...ids])].slice(-300))
}

async function notificationWorker() {
  if (!('serviceWorker' in navigator)) return null
  try {
    const worker = await navigator.serviceWorker.register(new URL('./notify-sw.js',import.meta.url))
    return worker.active ? worker : null
  } catch { return null }
}

async function notifyBrowser() {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  const key = `pushed:${state.actor.id}`
  const sent = store.get(key,[])
  const fresh = currentNotices.filter(notice => !sent.includes(notice.id)).slice(0,3)
  if (!fresh.length) return
  const worker = await notificationWorker()
  for (const notice of fresh) {
    try {
      const display = {body:`${notice.text} · ${notice.title}`,icon:new URL('./icon.svg?v=0720d842eb11',import.meta.url).href,tag:notice.id,data:{task:notice.task}}
      if (worker) await worker.showNotification('Nhịp Việc',display)
      else {
        const alert = new Notification('Nhịp Việc',display)
        alert.onclick = () => { window.focus(); openTask(notice.task) }
      }
      sent.push(notice.id)
    } catch { break }
  }
  store.set(key,sent.slice(-300))
}

async function enableNotification() {
  if (typeof Notification === 'undefined') return toast('Trình duyệt này chưa hỗ trợ thông báo web.',true)
  const permission = await Notification.requestPermission()
  toast(permission === 'granted' ? 'Đã bật thông báo trình duyệt.' : 'Trình duyệt chưa cấp quyền thông báo.',permission !== 'granted')
  if (permission === 'granted') {
    store.set(`pushed:${state.actor.id}`,currentNotices.map(notice => notice.id))
    await notificationWorker()
  }
  render()
}

function displaySearch(input) {
  const results = root.querySelector('#search-results')
  const query = normalize(input.value.trim())
  results.hidden = !query
  if (!query) return
  const matches = state.tasks.filter(task => normalize([task.title,task.description,...task.tags || []].join(' ')).includes(query)).slice(0,8)
  results.innerHTML = matches.length ? matches.map(task => `<button type="button" data-task="${esc(task.id)}">${icon('tasks',16)}<span>${esc(task.title)}</span></button>`).join('') : '<p>Không tìm thấy công việc phù hợp.</p>'
}

function mentionOptions(input) {
  const completion = input.value.slice(0,input.selectionStart).match(/(?:^|\s)@([^@\n]*)$/u)
  const list = root.querySelector('[data-mentions]')
  const matches = completion ? state.people.filter(person => normalize(person.name).includes(normalize(completion[1]))).slice(0,6) : []
  list.hidden = !matches.length
  list.innerHTML = matches.map(person => `<button type="button" data-mention="${esc(person.name)}">${avatar(person)} ${esc(person.name)}</button>`).join('')
}

root.addEventListener('input',event => {
  if (event.target.id === 'global-search') displaySearch(event.target)
  if (event.target.matches('[data-comment]')) mentionOptions(event.target)
  if (event.target.matches('[data-due-input], [data-assignee], input[name="startAt"]')) updateAssignmentWarning()
})

root.addEventListener('change',event => {
  const { dataset } = event.target
  if (dataset.filter) { filters[dataset.filter]=event.target.value; render() }
  if ('period' in dataset) { period=Number(event.target.value); render() }
  if (dataset.check) perform(async () => {try { await mutate({type:'task.check',id:selected,checkId:dataset.check,done:event.target.checked}); render() } catch (error) { event.target.checked=!event.target.checked; throw error }})
  if ('upload' in dataset && event.target.files[0]) perform(async () => {await upload(selected,event.target.files[0]); render()})
})

root.addEventListener('submit',event => {
  const element = event.target.closest('[data-submit]')
  if (!element) return
  event.preventDefault()
  perform(async () => {
    const errorBox = element.querySelector('.form-error')
    if (errorBox) errorBox.hidden = true
    const save = element.querySelector('button[type="submit"]')
    if (save) save.disabled = true
    try { await saveForm(element) } catch (error) {
      if (!errorBox) throw error
      errorBox.textContent = error.message
      errorBox.hidden = false
      errorBox.scrollIntoView({block:'nearest'})
    } finally { if (save) save.disabled = false }
  })
})

root.addEventListener('click',event => {
  const attachmentLink = event.target.closest('[data-browser-download]')
  if (attachmentLink) {
    event.preventDefault()
    return perform(async () => {
      const task = activeTask()
      const attachment = task?.attachments.find(item => item.id === attachmentLink.dataset.browserDownload)
      if (!attachment) return
      const blob = await (await demoModule).demoAttachment(task.id,attachment.id)
      const href = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = href
      link.download = attachment.name
      link.click()
      setTimeout(() => URL.revokeObjectURL(href),5000)
    })
  }
  const target = event.target.closest('button, [data-task], [data-dismiss]')
  if (!target) return
  const d = target.dataset
  if (target.disabled) return
  if ('reload' in d) return initialize()
  if (d.dismiss && target === event.target) return closeLayer(d.dismiss)
  if (d.close) return closeLayer(d.close)
  if (!state) return
  if ('menu' in d) { navOpen=!navOpen; return render() }
  if (d.toggle) { popup=popup === d.toggle ? null : d.toggle; return render() }
  if (d.page) return go(d.page)
  if (d.filterLink) { filters={...initialFilters(),status:d.filterLink}; return go('tasks',true) }
  if (d.filterDepartment) { filters={...initialFilters(),department:d.filterDepartment}; return go('tasks',true) }
  if (d.tab) { tab=d.tab; return render() }
  if ('month' in d) {
    const [year,number]=month.split('-').map(Number)
    month=Number(d.month) ? new Date(Date.UTC(year,number-1+Number(d.month),1)).toISOString().slice(0,7) : dayKey(new Date()).slice(0,7)
    return render()
  }
  if (d.task) { if (d.notice) readNotices([d.notice]); return openTask(d.task) }
  if (d.form) return openForm(d.form)
  if (d.person) return openForm('person',d.person)
  if (d.department) return openForm('department',d.department)
  if (d.templateUse) return openForm('task',d.templateUse)
  if (d.templateEdit) return openForm('template',d.templateEdit)
  if ('suggest' in d) {
    const editor = target.form || target.closest('form')
    const checklist = editor.elements.checklist
    const existing = lines(checklist.value)
    const title = editor.elements.title.value.trim()
    const description = editor.elements.description.value.trim()
    if (!title && !description) {
      editor.elements.title.focus()
      return toast('Nhập tiêu đề hoặc mô tả để nhận gợi ý.')
    }
    const known = new Set(existing.map(normalize))
    checklist.value = [...existing,...suggestChecklist(title,description,state.templates).filter(step => !known.has(normalize(step)))].join('\n')
    return checklist.focus()
  }
  if (d.status) return setStatus(selected,d.status)
  if (d.attachment) return perform(async () => { accept(await api(`tasks/${encodeURIComponent(selected)}/attachments/${encodeURIComponent(d.attachment)}`,{method:'DELETE'})); toast('Đã gỡ tệp.'); render() })
  if (d.timer) return perform(async () => {await mutate({type:'task.time',id:selected,mode:d.timer},d.timer === 'start' ? 'Đã bắt đầu bấm giờ.' : 'Đã ghi thời gian bấm giờ.'); render()})
  if (d.export) return exportReport(d.export)
  if ('markRead' in d) {readNotices(currentNotices.map(item => item.id)); return render()}
  if ('permission' in d) return perform(enableNotification)
  if (d.mention) {
    const input=root.querySelector('[data-comment]')
    const left=input.value.slice(0,input.selectionStart).replace(/(^|\s)@([^@\n]*)$/u,(_,space) => `${space}@${d.mention} `)
    input.value=left+input.value.slice(input.selectionEnd)
    input.focus()
    input.setSelectionRange(left.length,left.length)
    root.querySelector('[data-mentions]').hidden=true
  }
  if (d.invite) return perform(async () => {
    const info=await api('invite',{method:'POST',payload:{id:d.invite}})
    root.querySelector('#invite-output').textContent=`${info.code} · Hết hạn ${datetime(info.expires)}`
  })
  if (d.persona) return perform(async () => {
    session=await api('persona',{method:'POST',payload:{id:d.persona}})
    accept(await api('state'))
    filters=initialFilters()
    go('overview')
  })
  if ('logout' in d) return perform(async () => {
    session=await api('logout',{method:'POST',payload:{}})
    state=null
    form=null
    selected=null
    popup=null
    render()
  })
})

document.addEventListener('pointerdown',event => {
  if (!event.target.closest('.search')) { const result=root.querySelector('#search-results'); if (result) result.hidden=true }
})

document.addEventListener('keydown',event => {
  if (event.key === 'Escape') {
    if (form) closeLayer('form')
    else if (selected) closeLayer('task')
    else if (popup || navOpen) { popup=null;navOpen=false;render() }
    else { const result=root.querySelector('#search-results'); if (result) result.hidden=true }
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !form && !selected) {
    event.preventDefault()
    root.querySelector('#global-search')?.focus()
  }
  if (event.key === 'Tab' && (form || selected)) {
    const layer=root.querySelector(form ? '.form-dialog' : '.task-drawer')
    if (!layer) return
    const focusable=[...layer.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')].filter(element => element.getClientRects().length)
    if (!focusable.length) return
    if (event.shiftKey && document.activeElement === focusable[0]) {event.preventDefault();focusable.at(-1).focus()}
    if (!event.shiftKey && document.activeElement === focusable.at(-1)) {event.preventDefault();focusable[0].focus()}
  }
})

root.addEventListener('dragstart',event => {
  const card=event.target.closest('[data-drag-task]')
  if (!card) return
  const task=state.tasks.find(item => item.id === card.dataset.dragTask)
  if (!canManage(state,state.actor,task) && task.assigneeId !== state.actor.id) return event.preventDefault()
  event.dataTransfer.setData('text/plain',card.dataset.dragTask)
  event.dataTransfer.effectAllowed='move'
})
root.addEventListener('dragover',event => {
  const column=event.target.closest('[data-drop-status]')
  if (!column) return
  event.preventDefault()
  column.classList.add('drop-active')
})
root.addEventListener('dragleave',event => {
  const column=event.target.closest('[data-drop-status]')
  if (column && !column.contains(event.relatedTarget)) column.classList.remove('drop-active')
})
root.addEventListener('drop',event => {
  const column=event.target.closest('[data-drop-status]')
  if (!column) return
  event.preventDefault()
  column.classList.remove('drop-active')
  setStatus(event.dataTransfer.getData('text/plain'),column.dataset.dropStatus)
})

window.addEventListener('popstate',() => { if (state) go(parsePage()) })

async function initialize() {
  root.setAttribute('aria-busy','true')
  try {
    session=await api('session')
    if (session.actor) accept(await api('state'))
    render()
    const requestedTask = new URLSearchParams(location.search).get('task')
    if (state && requestedTask) openTask(requestedTask)
  } catch (error) { renderEntry(error.message) }
}

setInterval(async () => {
  if (!state || processing || form || selected || popup || document.activeElement?.matches('input,textarea,select')) return
  try {
    const oldState = JSON.stringify(state)
    const oldNotices = currentNotices.map(item => item.id).join()
    const next = await api('state')
    if (processing || form || selected || popup || document.activeElement?.matches('input,textarea,select')) return
    accept(next)
    currentNotices = notices()
    if (oldState !== JSON.stringify(state) || oldNotices !== currentNotices.map(item => item.id).join()) render()
    notifyBrowser()
  } catch (error) {
    if (error.status === 401) { state=null; initialize() }
  }
},30_000)

initialize()
