import { avatar, badge, button, date, dayKey, empty, esc, icon, isLate, isOnTime, isOpen, labelBar, longDate, options, priorities, progress, roles, statuses } from './ui.js?v=0720d842eb11'

const day = 86_400_000
const palette = ['blue', 'purple', 'green', 'orange', 'red']
export const pages = {
  overview: ['Tổng quan', 'grid'], tasks: ['Công việc', 'tasks'], calendar: ['Lịch biểu', 'calendar'],
  team: ['Phòng ban & Nhân sự', 'people'], reports: ['Báo cáo', 'chart'], automation: ['Tự động hóa', 'bolt'], settings: ['Cài đặt', 'settings'],
}

export function departmentName(state, id) { return state.departments.find(item => item.id === id)?.name || 'Chưa phân phòng' }
export function getPerson(state, id) { return state.people.find(item => item.id === id) }

export function taskTable(tasks, state) {
  if (!tasks.length) return empty('Không có công việc', 'Hãy chọn bộ lọc khác hoặc tạo công việc mới.')
  return `<div class="table-wrap"><table class="task-table"><thead><tr><th>Công việc</th><th>Người thực hiện</th><th>Hạn chót</th><th>Ưu tiên</th><th>Trạng thái</th></tr></thead><tbody>${tasks.map(task => {
    const person = getPerson(state, task.assigneeId)
    return `<tr data-task="${esc(task.id)}"><td><button class="task-link" type="button" data-task="${esc(task.id)}"><span class="task-row-icon">${icon('tasks', 17)}</span><span><strong class="task-title">${esc(task.title)}</strong><small class="task-meta">${esc(departmentName(state, task.departmentId))}${task.tags?.length ? ` · ${esc(task.tags[0])}` : ''}</small></span></button></td><td><span class="person-inline">${avatar(person)}${esc(person?.name || 'Chưa giao')}</span></td><td><span class="due-date ${isLate(task) ? 'late' : ''}">${icon('calendar', 15)} ${date(task.dueAt)}</span></td><td>${badge(task.priority, priorities, true)}</td><td>${badge(task.status, statuses, true)}</td></tr>`
  }).join('')}</tbody></table></div>`
}

export function statCard({ tone, glyph, number, label, hint, filter }) {
  const attributes = filter ? `type="button" data-filter-link="${filter}"` : ''
  const tag = filter ? 'button' : 'article'
  return `<${tag} class="stat-card ${tone}" ${attributes}><span class="stat-icon">${icon(glyph, 21)}</span><span class="stat-label">${label}</span><strong class="stat-value">${number}</strong><small class="stat-description">${hint}</small></${tag}>`
}

function activityChart(tasks, period) {
  const lookback = period === 7 ? 7 : 6
  const step = period === 7 ? 1 : period / 6
  const today = new Date()
  const groupFormatter = new Intl.DateTimeFormat('vi-VN', {timeZone:'Asia/Ho_Chi_Minh',weekday:'short'})
  const groups = Array.from({ length: lookback }, (_, index) => {
    const ending = new Date(today.getTime() - (lookback - index - 1) * step * day)
    const lower = dayKey(new Date(ending.getTime() - (step - 1) * day))
    const upper = dayKey(ending)
    const inRange = value => value && dayKey(value) >= lower && dayKey(value) <= upper
    return { created: tasks.filter(task => inRange(task.createdAt)).length, completed: tasks.filter(task => inRange(task.completedAt)).length, label: period === 7 ? groupFormatter.format(ending) : date(ending.toISOString()) }
  })
  const max = 4 * Math.max(1, Math.ceil(Math.max(...groups.flatMap(group => [group.created, group.completed])) / 4))
  return `<div class="activity-chart" aria-label="Biểu đồ công việc mới và hoàn thành"><div class="chart-axis">${Array.from({length:5}, (_,index) => `<span>${max - index * max / 4}</span>`).join('')}</div><div class="chart-plot">${groups.map(group => `<div class="chart-column" title="${esc(group.label)} · ${group.created} mới, ${group.completed} hoàn thành"><div class="chart-bars"><span class="bar bar-created" style="--height:${group.created / max * 100}%"></span><span class="bar bar-done" style="--height:${group.completed / max * 100}%"></span></div><span class="chart-day">${esc(group.label)}</span></div>`).join('')}</div></div><div class="chart-legend"><span><i class="bar-created"></i>Công việc mới</span><span><i class="bar-done"></i>Hoàn thành</span></div>`
}

export function activityPanel(tasks, period) {
  return `<section class="panel activity-panel"><header class="panel-heading"><div><h2>Hoạt động công việc</h2><p>Công việc mới và hoàn thành theo thời gian</p></div><select class="compact-select" aria-label="Khoảng thời gian" data-period>${options([['7','7 ngày qua'],['30','30 ngày qua'],['90','90 ngày qua']], String(period))}</select></header><div class="panel-body">${activityChart(tasks,period)}</div></section>`
}

function performancePanel(state) {
  const active = state.departments.map(department => ({ ...department, tasks: state.tasks.filter(task => task.departmentId === department.id) })).filter(department => department.tasks.length).sort((left, right) => right.tasks.length-left.tasks.length).slice(0,4)
  return `<section class="panel performance-panel"><header class="panel-heading"><div><h2>Tiến độ phòng ban</h2><p>Tỷ lệ công việc hoàn thành</p></div><button type="button" class="icon-button panel-link" aria-label="Xem phòng ban" data-page="team">${icon('chevron',19)}</button></header><div class="panel-body performance-list">${active.length ? active.map((department,index) => {
    const percent = Math.round(department.tasks.filter(task => !isOpen(task)).length / department.tasks.length * 100)
    return `<div class="performance-row ${palette[index]}"><div class="performance-top"><span><i></i>${esc(department.name)}</span><strong>${percent}%</strong></div>${labelBar(percent)}</div>`
  }).join('') : empty('Chưa có dữ liệu')}</div></section>`
}

export function pageHeading(eyebrow, title, subtitle, action = '') {
  return `<section class="page-heading"><div><div class="eyebrow">${esc(eyebrow)}</div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div><div class="page-actions">${action}</div></section>`
}

export function overview(state, period) {
  const tasks = state.tasks
  const done = tasks.filter(task => !isOpen(task))
  const late = tasks.filter(isLate)
  const doing = tasks.filter(task => task.status === 'doing')
  const review = tasks.filter(task => task.status === 'review')
  const doneWithDue = done.filter(task => task.dueAt && task.completedAt)
  const onTime = doneWithDue.length ? `${Math.round(doneWithDue.filter(isOnTime).length / doneWithDue.length * 100)}%` : '—'
  const next = tasks.filter(task => isOpen(task) && task.dueAt).sort((left,right) => Date.parse(left.dueAt)-Date.parse(right.dueAt)).slice(0,5)
  const firstName = state.actor.name.trim().split(/\s+/).slice(-2).join(' ')
  return `${pageHeading('KHÔNG GIAN VẬN HÀNH', 'Tổng quan công việc', `Chào ${firstName}, đây là tình hình công việc của bạn hôm nay.`, `<span class="date-chip">${icon('calendar',17)} ${esc(longDate(new Date()))}</span>`)}
  <section class="hero"><div class="hero-copy"><span class="hero-label">${icon('bolt',15)} CẦN CHÚ Ý</span><h2>${late.length ? `${late.length} công việc đang quá hạn` : 'Không có công việc quá hạn'}</h2><p>${review.length ? `${review.length} công việc đang chờ nghiệm thu. Theo dõi tiến độ và xử lý các việc cần ưu tiên.` : 'Theo dõi tiến độ và cập nhật những công việc cần ưu tiên.'}</p><div class="hero-actions">${button(late.length ? 'Xem việc quá hạn' : 'Xem công việc', '', `data-filter-link="${late.length ? 'overdue' : 'all'}"`, 'hero-button')}${review.length ? button('Việc chờ duyệt','', 'data-filter-link="review"','hero-ghost') : ''}</div></div><div class="hero-art" aria-hidden="true"><div class="hero-tile hero-tile-main">${icon('tasks',43)}</div><div class="hero-tile hero-tile-check">${icon('check',24)}</div><div class="hero-tile hero-tile-clock">${icon('clock',25)}</div><div class="hero-spark">${icon('spark',20)}</div></div></section>
  <div class="stats-grid">${[
    {tone:'blue',glyph:'layers',number:tasks.length,label:'Tổng công việc',hint:`${tasks.length-done.length} việc chưa đóng`,filter:'all'},
    {tone:'purple',glyph:'clock',number:doing.length,label:'Đang thực hiện',hint:`${review.length} việc chờ nghiệm thu`,filter:'doing'},
    {tone:'green',glyph:'checkCircle',number:done.length,label:'Đã hoàn thành',hint:`${onTime} hoàn thành đúng hạn`,filter:'done'},
    {tone:'red',glyph:'alert',number:late.length,label:'Quá hạn',hint:late.length ? 'Cần ưu tiên xử lý' : 'Công việc trong tầm kiểm soát',filter:'overdue'},
  ].map(statCard).join('')}</div>
  <div class="dashboard-grid">${activityPanel(tasks,period)}${performancePanel(state)}</div>
  <section class="panel upcoming-panel"><header class="panel-heading"><div><h2>Công việc cần theo dõi</h2><p>Các việc đang mở có hạn chót gần nhất</p></div>${button('Xem tất cả','', 'data-filter-link="all"','secondary small')}</header>${taskTable(next,state)}</section>`
}

function card(task, state) {
  const count = task.checklist?.length || 0
  const assignee = getPerson(state,task.assigneeId)
  return `<article class="kanban-card" draggable="true" data-drag-task="${esc(task.id)}"><div class="card-top">${badge(task.priority,priorities,true)}${task.repeat && task.repeat !== 'none' ? icon('repeat',15) : ''}</div><button type="button" class="task-title" data-task="${esc(task.id)}">${esc(task.title)}</button><span class="task-meta">${esc(departmentName(state,task.departmentId))}</span>${count ? `<div class="card-progress">${labelBar(progress(task))}<small>${task.checklist.filter(item => item.done).length}/${count}</small></div>` : ''}<footer>${avatar(assignee)}<span class="due-date ${isLate(task) ? 'late' : ''}">${icon('calendar',15)} ${date(task.dueAt)}</span></footer></article>`
}

export function kanban(tasks, state) {
  return `<div class="kanban">${Object.entries(statuses).map(([key,label]) => {
    const matches = tasks.filter(task => task.status === key)
    return `<section class="kanban-column ${key}" data-drop-status="${key}"><header><h2><i></i>${esc(label)}</h2><span class="kanban-count">${matches.length}</span></header><div class="kanban-stack">${matches.map(task => card(task,state)).join('') || '<p class="kanban-empty">Chưa có công việc</p>'}</div></section>`
  }).join('')}</div>`
}

function viewTabs(tab, choices) {
  return `<div class="tabs" aria-label="Góc nhìn">${choices.map(([id,label,glyph]) => `<button type="button" class="tab ${tab === id ? 'active' : ''}" aria-pressed="${tab === id}" data-tab="${id}">${icon(glyph,17)} ${label}</button>`).join('')}</div>`
}

function calendar(tasks, month) {
  const [year, number] = month.split('-').map(Number)
  const initial = new Date(Date.UTC(year, number-1, 1, 12))
  initial.setUTCDate(initial.getUTCDate() - (initial.getUTCDay()+6)%7)
  const today = dayKey(new Date())
  return `<section class="panel calendar"><header class="panel-heading"><div><h2>Tháng ${number}, ${year}</h2><p>Công việc theo ngày đến hạn</p></div><div class="calendar-controls"><button class="icon-button" data-month="-1" aria-label="Tháng trước">${icon('left',18)}</button>${button('Hôm nay','','data-month="0"','secondary small')}<button class="icon-button" data-month="1" aria-label="Tháng sau">${icon('chevron',18)}</button></div></header><div class="calendar-scroll"><div class="calendar-grid">${['Thứ 2','Thứ 3','Thứ 4','Thứ 5','Thứ 6','Thứ 7','CN'].map(name => `<div class="calendar-weekday">${name}</div>`).join('')}${Array.from({length:42},(_,index) => {
    const value = new Date(initial.getTime()+index*day)
    const key = dayKey(value)
    const matches = tasks.filter(task => dayKey(task.dueAt) === key)
    return `<div class="calendar-day ${key === today ? 'calendar-today' : ''} ${value.getUTCMonth() !== number-1 ? 'other-month' : ''}"><span>${value.getUTCDate()}</span>${matches.map(task => `<button class="calendar-task ${esc(task.status)} ${isLate(task) ? 'overdue' : ''}" data-task="${esc(task.id)}" title="${esc(task.title)}">${esc(task.title)}</button>`).join('')}</div>`
  }).join('')}</div></div></section>`
}

function gantt(tasks, month) {
  const [year, number] = month.split('-').map(Number)
  const total = new Date(Date.UTC(year,number,0)).getUTCDate()
  const start = `${month}-01`
  const end = `${month}-${total}`
  const matches = tasks.filter(task => task.dueAt && dayKey(task.dueAt) >= start && dayKey(task.startAt || task.createdAt || task.dueAt) <= end)
  return `<section class="panel gantt"><header class="panel-heading"><div><h2>Tháng ${number}, ${year}</h2><p>Khoảng thời gian từ ngày bắt đầu đến hạn chót</p></div><div class="calendar-controls"><button class="icon-button" data-month="-1" aria-label="Tháng trước">${icon('left',18)}</button>${button('Hôm nay','','data-month="0"','secondary small')}<button class="icon-button" data-month="1" aria-label="Tháng sau">${icon('chevron',18)}</button></div></header>${matches.length ? `<div class="gantt-scroll"><div class="gantt-grid" style="--days:${total}"><div class="gantt-row"><strong>Công việc</strong>${Array.from({length:total},(_,index) => `<span class="gantt-date">${index+1}</span>`).join('')}</div>${matches.map(task => {
    const taskStart = dayKey(task.startAt || task.createdAt || task.dueAt)
    const taskEnd = dayKey(task.dueAt)
    const first = taskStart < start ? 1 : Number(taskStart.slice(-2))
    const last = taskEnd > end ? total : Number(taskEnd.slice(-2))
    return `<div class="gantt-row"><button class="gantt-title" data-task="${esc(task.id)}">${esc(task.title)}</button><button aria-label="${esc(task.title)}" data-task="${esc(task.id)}" class="gantt-bar ${esc(task.status)}" style="grid-column:${first+1}/${Math.max(first,last)+2}">${esc(task.title)}</button></div>`
  }).join('')}</div></div>` : empty('Không có công việc trong tháng')}</section>`
}

export function taskPage(state, tasks, filters, tab, month, calendarPage) {
  const choices = calendarPage ? [['calendar','Lịch tháng','calendar'],['gantt','Biểu đồ Gantt','gantt']] : [['list','Danh sách','list'],['kanban','Kanban','board'],['calendar','Lịch','calendar'],['gantt','Gantt','gantt']]
  const filterOptions = [['all','Tất cả trạng thái'], ...Object.entries(statuses), ['overdue','Quá hạn'], ['mine','Việc của tôi']]
  const heading = calendarPage ? ['Lịch biểu','Theo dõi hạn chót và thời gian thực hiện.'] : ['Công việc','Giao việc, cập nhật tiến độ và nghiệm thu trong cùng một nơi.']
  return `${pageHeading('QUẢN LÝ CÔNG VIỆC',...heading)}<div class="toolbar task-toolbar">${viewTabs(tab,choices)}<div class="toolbar-filters">${icon('filter',18)}<select aria-label="Lọc trạng thái" data-filter="status">${options(filterOptions,filters.status)}</select><select aria-label="Lọc phòng ban" data-filter="department">${options([['all','Tất cả phòng ban'],...state.departments.map(item => [item.id,item.name])],filters.department)}</select><select aria-label="Lọc độ ưu tiên" data-filter="priority">${options([['all','Mọi mức ưu tiên'],...Object.entries(priorities)],filters.priority)}</select></div></div>${tab === 'kanban' ? kanban(tasks,state) : tab === 'calendar' ? calendar(tasks,month) : tab === 'gantt' ? gantt(tasks,month) : `<section class="panel"><header class="panel-heading"><div><h2>Danh sách công việc</h2><p>${tasks.length} công việc</p></div></header>${taskTable(tasks,state)}</section>`}`
}

function orgNodes(state, parentId = null, depth = 0) {
  return state.departments.filter(item => (item.parentId || null) === parentId).map(department => {
    const staff = state.people.filter(person => person.departmentId === department.id).length
    return `<div class="org-branch" style="--depth:${depth}"><button type="button" class="org-node" data-department="${esc(department.id)}"><span class="org-icon">${icon(depth ? 'folder' : 'building',17)}</span><strong>${esc(department.name)}</strong><small>${staff} nhân sự</small></button>${orgNodes(state,department.id,depth+1)}</div>`
  }).join('')
}

export function teamPage(state) {
  const canEdit = state.actor.role !== 'employee'
  const people = state.people.filter(person => person.id === state.actor.id || person.email)
  return `${pageHeading('TỔ CHỨC', 'Phòng ban & Nhân sự', 'Xem cơ cấu tổ chức, hồ sơ năng lực và tải công việc.', canEdit ? button('Thêm nhân sự','plus','data-form="person"','primary') : '')}<div class="team-grid"><section class="panel org-panel"><header class="panel-heading"><div><h2>Cơ cấu tổ chức</h2><p>${state.departments.length} đơn vị</p></div>${state.actor.role === 'admin' ? `<button type="button" class="icon-button" data-form="department" aria-label="Thêm phòng ban">${icon('plus',20)}</button>` : ''}</header><div class="panel-body org-tree">${orgNodes(state) || state.departments.map(item => `<button class="org-node" data-department="${esc(item.id)}">${esc(item.name)}</button>`).join('') || empty('Chưa có phòng ban')}</div></section><section class="panel"><header class="panel-heading"><div><h2>Nhân sự</h2><p>${people.length} thành viên trong phạm vi của bạn</p></div></header><div class="table-wrap"><table class="task-table"><thead><tr><th>Thành viên</th><th>Vai trò</th><th>Tải công việc</th><th>Lịch nghỉ</th></tr></thead><tbody>${people.map(person => {
    const total = state.tasks.filter(task => task.assigneeId === person.id && isOpen(task)).length
    const capacity = person.capacity || 8
    const away = person.leaveFrom && person.leaveTo && dayKey(new Date()) >= String(person.leaveFrom).slice(0,10) && dayKey(new Date()) <= String(person.leaveTo).slice(0,10)
    return `<tr><td><button class="task-link" data-person="${esc(person.id)}">${avatar(person)}<span><strong class="task-title">${esc(person.name)}</strong><small class="task-meta">${esc(departmentName(state,person.departmentId))}</small></span></button></td><td>${esc(roles[person.role] || person.role)}</td><td><span class="workload ${total > capacity ? 'late' : ''}">${labelBar(total/capacity*100)}<strong>${total}/${capacity}</strong></span></td><td>${away ? '<span class="badge overdue">Đang nghỉ</span>' : person.leaveFrom ? `${date(person.leaveFrom)} – ${date(person.leaveTo)}` : '—'}</td></tr>`
  }).join('')}</tbody></table></div></section></div>`
}

export function metrics(state, period) {
  const from = Date.now()-(period-1)*day
  const completed = state.tasks.filter(task => task.completedAt && dayKey(task.completedAt) >= dayKey(from))
  const measured = completed.filter(task => task.dueAt)
  const onTime = measured.filter(isOnTime)
  const percent = count => measured.length ? `${Math.round(count/measured.length*100)}%` : '—'
  const scoped = state.tasks.filter(task => !task.completedAt || dayKey(task.completedAt) >= dayKey(from))
  const staff = state.people.filter(person => person.id === state.actor.id || person.email).map(person => {
    const assigned = scoped.filter(task => task.assigneeId === person.id)
    const done = assigned.filter(task => task.completedAt)
    const timed = done.filter(task => task.createdAt)
    const average = timed.length ? (timed.reduce((sum,task) => sum + Date.parse(task.completedAt)-Date.parse(task.createdAt),0) / timed.length / 3_600_000).toLocaleString('vi-VN',{maximumFractionDigits:1}) : '—'
    const returns = assigned.reduce((sum,task) => sum + (task.history || []).filter(entry => entry.action === 'returned' && dayKey(entry.createdAt) >= dayKey(from)).length,0)
    return {person,done:done.length,open:assigned.filter(isOpen).length,average,returns}
  })
  const departments = state.departments.map(department => {
    const assigned = scoped.filter(task => task.departmentId === department.id)
    const done = assigned.filter(task => task.completedAt)
    return {department,done:done.length,late:assigned.filter(isLate).length,open:assigned.filter(isOpen).length}
  })
  return {completed, scoped, onTime:percent(onTime.length), late:percent(measured.length-onTime.length), staff, departments}
}

export function reportsPage(state, period) {
  const values = metrics(state,period)
  const exportButtons = `<select aria-label="Khoảng báo cáo" data-period>${options([['7','7 ngày qua'],['30','30 ngày qua'],['90','90 ngày qua']],String(period))}</select>${button('Xuất CSV','download','data-export="csv"')}${button('Lưu PDF','file','data-export="pdf"')}`
  return `${pageHeading('HIỆU SUẤT', 'Báo cáo công việc', 'Theo dõi tỷ lệ đúng hạn, công việc tồn đọng và hiệu suất cá nhân.', exportButtons)}<div class="stats-grid">${[
    {tone:'green',glyph:'checkCircle',number:values.completed.length,label:'Hoàn thành trong kỳ',hint:`${period} ngày qua`},
    {tone:'blue',glyph:'clock',number:values.onTime,label:'Hoàn thành đúng hạn',hint:'Trên số việc đóng có hạn chót'},
    {tone:'red',glyph:'alert',number:values.late,label:'Hoàn thành trễ hạn',hint:'Trên số việc đóng có hạn chót'},
    {tone:'purple',glyph:'layers',number:values.scoped.filter(isOpen).length,label:'Tồn đọng hiện tại',hint:'Tất cả công việc đang mở'},
  ].map(statCard).join('')}</div><div class="dashboard-grid">${activityPanel(state.tasks,period)}${performancePanel(state)}</div><section class="panel report-panel"><header class="panel-heading"><div><h2>Hiệu suất cá nhân</h2><p>Thời gian xử lý tính từ lúc tạo đến khi nghiệm thu</p></div></header><div class="table-wrap"><table class="task-table"><thead><tr><th>Nhân sự</th><th>Hoàn thành</th><th>Đang mở</th><th>Giờ xử lý trung bình</th><th>Số lần trả lại</th></tr></thead><tbody>${values.staff.map(row => `<tr><td><span class="person-inline">${avatar(row.person)} ${esc(row.person.name)}</span></td><td>${row.done}</td><td>${row.open}</td><td>${row.average}</td><td>${row.returns}</td></tr>`).join('')}</tbody></table></div></section><section class="panel report-panel"><header class="panel-heading"><div><h2>Tồn đọng theo phòng ban</h2><p>Công việc đang mở và quá hạn hiện tại</p></div></header><div class="table-wrap"><table class="task-table"><thead><tr><th>Phòng ban</th><th>Hoàn thành trong kỳ</th><th>Tồn đọng</th><th>Quá hạn</th></tr></thead><tbody>${values.departments.map(row => `<tr><td>${esc(row.department.name)}</td><td>${row.done}</td><td>${row.open}</td><td>${row.late}</td></tr>`).join('')}</tbody></table></div></section>`
}

export function automationPage(state) {
  const manager = state.actor.role !== 'employee'
  const recurring = state.tasks.filter(task => task.repeat && task.repeat !== 'none')
  return `${pageHeading('QUY TRÌNH', 'Tự động hóa', 'Dùng lại checklist chuẩn và lên lịch cho công việc định kỳ.', manager ? button('Tạo mẫu','plus','data-form="template"','primary') : '')}<section class="panel"><header class="panel-heading"><div><h2>Mẫu công việc</h2><p>${state.templates.length} mẫu</p></div></header><div class="panel-body template-grid">${state.templates.length ? state.templates.map(template => `<article class="template-card"><div class="template-icon">${icon('layers',21)}</div><h3>${esc(template.name)}</h3><p>${esc(template.description)}</p><small>${template.checklist.length} bước</small>${manager ? `<div class="template-actions">${button('Dùng mẫu','plus',`data-template-use="${esc(template.id)}"`,'secondary small')}<button class="icon-button" type="button" aria-label="Sửa mẫu" data-template-edit="${esc(template.id)}">${icon('edit',17)}</button></div>` : ''}</article>`).join('') : empty('Chưa có mẫu công việc')}</div></section><section class="panel report-panel"><header class="panel-heading"><div><h2>Công việc lặp lại</h2><p>Chu kỳ được tính theo hạn chót đầu tiên</p></div></header>${taskTable(recurring,state)}</section>`
}
