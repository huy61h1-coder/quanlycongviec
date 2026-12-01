export const statuses = { todo: 'Cần làm', doing: 'Đang làm', review: 'Chờ duyệt', done: 'Hoàn thành' }
export const priorities = { urgent: 'Khẩn cấp', high: 'Cao', medium: 'Trung bình', low: 'Thấp' }
export const roles = { admin: 'Quản trị viên', manager: 'Trưởng phòng', employee: 'Nhân viên' }

const frequencies = ['none', 'daily', 'weekly', 'monthly']
const colors = ['indigo', 'blue', 'purple', 'green', 'orange', 'pink', 'teal', 'rose', 'amber', 'cyan', 'slate', 'violet', 'emerald', 'yellow', 'red', 'gray', 'mint', 'sky', 'lime', 'coral']
const defaults = { notify: true, reminders: [24, 2], workspaceName: 'Nhịp Việc' }
const HOUR = 3_600_000
const DAY = 24 * HOUR
const OFFSET = 7 * HOUR

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status })
}

function requireAccess(allowed) {
  if (!allowed) fail('Bạn không có quyền thực hiện thao tác này.', 403)
}

function newId() {
  return crypto.randomUUID()
}

function cleanString(value, maximum, required = '', fallback = '') {
  if (value == null) value = fallback
  if (typeof value !== 'string') fail('Văn bản không hợp lệ.')
  const result = value.trim()
  if (required && !result) fail(required)
  if (result.length > maximum) fail(`Văn bản chỉ được dài tối đa ${maximum} ký tự.`)
  return result
}

function cleanList(value, maximumCount, maximumLength, fallback = []) {
  if (value == null) value = fallback
  if (!Array.isArray(value) || value.length > maximumCount) fail(`Chỉ được nhập tối đa ${maximumCount} mục.`)
  return [...new Set(value.map(item => cleanString(item, maximumLength)).filter(Boolean))]
}

function cleanNumber(value, title, max, fallback = 0) {
  if (value === undefined) return fallback
  if (value === null || value === '') return 0
  const result = Number(value)
  if (!Number.isFinite(result) || result < 0 || result > max) fail(`${title} phải nằm trong khoảng 0–${max.toLocaleString('vi-VN')}.`)
  return result
}

function cleanDate(value, title, fallback = null, endOfDay = false) {
  if (value === undefined) return fallback
  if (value === null || value === '') return null
  if (typeof value !== 'string') fail(`${title} không hợp lệ.`)
  const hasDate = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/u.exec(value)
  if (!hasDate || new Date(Date.UTC(+hasDate[1], +hasDate[2] - 1, +hasDate[3])).toISOString().slice(0, 10) !== value.slice(0, 10)) fail(`${title} không hợp lệ.`)
  if (value.length === 10) value += endOfDay ? 'T23:59:59.999' : 'T00:00:00'
  if (!/(?:Z|[+-]\d{2}:\d{2})$/iu.test(value)) value += '+07:00'
  const stamp = new Date(value)
  if (Number.isNaN(stamp.getTime())) fail(`${title} không hợp lệ.`)
  return stamp.toISOString()
}

function colorFor(value, fallback = 'indigo') {
  return colors.includes(value) || /^#[\da-f]{6}$/iu.test(value ?? '') ? value : fallback
}

function descendants(departments, rootId) {
  if (!rootId) return new Set()
  const ids = new Set([rootId])
  let changed = true
  while (changed) {
    changed = false
    for (const department of departments) {
      if (ids.has(department.parentId) && !ids.has(department.id)) {
        ids.add(department.id)
        changed = true
      }
    }
  }
  return ids
}

function scopeOf(state, actor) {
  return descendants(state.departments, actor?.departmentId)
}

export function canManage(state, actor, taskOrDepartment) {
  if (!actor) return false
  if (actor.role === 'admin') return true
  const departmentId = typeof taskOrDepartment === 'string' ? taskOrDepartment : taskOrDepartment?.departmentId
  return actor.role === 'manager' && scopeOf(state, actor).has(departmentId)
}

export function canWork(state, actor, task) {
  return Boolean(actor && task && (canManage(state, actor, task) || task.assigneeId === actor.id || task.collaborators?.includes(actor.id)))
}

export function canSee(state, actor, task) {
  return Boolean(actor && task && (canWork(state, actor, task) || task.authorId === actor.id || task.watchers?.includes(actor.id)))
}

function publicPerson(person, actor, managed) {
  if (person.id === actor.id || managed) return person
  const { id, name, role, departmentId, color } = person
  return { id, name, role, departmentId, color }
}

export function view(state, actorId) {
  const actor = state.people.find(person => person.id === actorId)
  requireAccess(actor)
  const scope = scopeOf(state, actor)
  const managePeople = person => actor.role === 'admin' || (actor.role === 'manager' && scope.has(person.departmentId))
  const tasks = state.tasks.filter(task => canSee(state, actor, task))
  return {
    actor,
    departments: state.departments,
    people: state.people.map(person => publicPerson(person, actor, managePeople(person))),
    tasks,
    templates: state.templates,
    settings: state.settings
  }
}

export function progress(task) {
  if (task.checklist?.length) return Math.round(100 * task.checklist.filter(item => item.done).length / task.checklist.length)
  return task.status === 'done' ? 100 : 0
}

export function deadline(task, now = new Date()) {
  if (!task.dueAt || task.status === 'done') return 'normal'
  const dueAt = new Date(task.dueAt).getTime()
  const current = new Date(now).getTime()
  if (dueAt < current) return 'overdue'
  if (dueAt - current <= 2 * HOUR) return 'soon'
  if (Math.floor((dueAt + OFFSET) / DAY) === Math.floor((current + OFFSET) / DAY)) return 'today'
  return dueAt - current <= 24 * HOUR ? 'soon' : 'normal'
}

function replace(records, item) {
  return records.some(record => record.id === item.id) ? records.map(record => record.id === item.id ? item : record) : [...records, item]
}

function find(records, id, missingMessage) {
  const record = records.find(item => item.id === id)
  if (!record) fail(missingMessage, 404)
  return record
}

function addHistory(task, actor, text, now, action = 'updated') {
  return {
    ...task,
    updatedAt: now,
    history: [...(task.history ?? []), { id: newId(), authorId: actor.id, text, createdAt: now, action }]
  }
}

function cleanChecklist(items, previous = []) {
  if (items === undefined) return previous
  if (!Array.isArray(items) || items.length > 60) fail('Checklist có thể chứa tối đa 60 mục.')
  const used = new Set()
  return items.map(item => {
    if (typeof item === 'string') item = { title: item }
    const title = cleanString(item?.title, 200, 'Bước thực hiện cần có tên.')
    const existing = previous.find(step => step.id === item.id)
    const id = existing && !used.has(existing.id) ? existing.id : newId()
    used.add(id)
    return { id, title, done: item.done === undefined ? Boolean(existing?.done) : item.done === true }
  })
}

function cleanTask(state, actor, source, oldTask, now) {
  const departmentId = source.departmentId === undefined ? oldTask?.departmentId : source.departmentId
  if (departmentId) find(state.departments, departmentId, 'Chọn phòng ban của công việc.')
  if (!departmentId && state.departments.length && !oldTask) fail('Chọn phòng ban của công việc.')
  requireAccess(canManage(state, actor, departmentId))
  if (oldTask) requireAccess(canManage(state, actor, oldTask))
  const assigneeId = source.assigneeId === undefined ? oldTask?.assigneeId : source.assigneeId
  const assignee = assigneeId ? find(state.people, assigneeId, 'Không tìm thấy người thực hiện.') : null
  if (assignee && actor.role === 'manager') requireAccess(scopeOf(state, actor).has(assignee.departmentId))
  const collaborators = cleanList(source.collaborators, 40, 128, oldTask?.collaborators).filter(personId => personId !== assigneeId)
  const watchers = cleanList(source.watchers, 40, 128, oldTask?.watchers).filter(personId => personId !== assigneeId && !collaborators.includes(personId))
  for (const personId of [...collaborators, ...watchers]) find(state.people, personId, 'Không tìm thấy thành viên được chọn.')
  const startAt = cleanDate(source.startAt, 'Ngày bắt đầu', oldTask?.startAt)
  const dueAt = cleanDate(source.dueAt, 'Hạn chót', oldTask?.dueAt, true)
  if (startAt && dueAt && startAt > dueAt) fail('Hạn chót phải từ ngày bắt đầu trở đi.')
  const priority = source.priority ?? oldTask?.priority ?? 'medium'
  if (!Object.hasOwn(priorities, priority)) fail('Độ ưu tiên không hợp lệ.')
  const repeat = source.repeat ?? oldTask?.repeat ?? 'none'
  if (!frequencies.includes(repeat)) fail('Chu kỳ lặp không hợp lệ.')
  if (repeat !== 'none' && !dueAt) fail('Công việc lặp cần có hạn chót cho lần đầu tiên.')
  const estimateMinutes = Math.round(cleanNumber(source.estimateMinutes, 'Thời gian dự kiến', 525_600, oldTask?.estimateMinutes))
  const budget = cleanNumber(source.budget, 'Ngân sách', 9_000_000_000_000, oldTask?.budget)
  const cost = cleanNumber(source.cost, 'Chi phí', 9_000_000_000_000, oldTask?.cost)
  const sameSchedule = oldTask && oldTask.dueAt === dueAt && oldTask.startAt === startAt && oldTask.repeat === repeat

  return {
    ...oldTask,
    id: oldTask?.id ?? newId(),
    title: cleanString(source.title, 200, 'Nhập tiêu đề công việc.', oldTask?.title),
    description: cleanString(source.description, 12_000, '', oldTask?.description),
    departmentId: departmentId || null,
    authorId: oldTask?.authorId ?? actor.id,
    assigneeId: assigneeId || null,
    collaborators,
    watchers,
    status: oldTask?.status ?? 'todo',
    priority,
    tags: cleanList(source.tags, 20, 40, oldTask?.tags),
    startAt,
    dueAt,
    createdAt: oldTask?.createdAt ?? now,
    completedAt: oldTask?.completedAt ?? null,
    checklist: cleanChecklist(source.checklist, oldTask?.checklist),
    comments: oldTask?.comments ?? [],
    attachments: oldTask?.attachments ?? [],
    returns: oldTask?.returns ?? 0,
    repeat,
    repeatCursor: sameSchedule ? oldTask.repeatCursor ?? null : null,
    estimateMinutes,
    timeEntries: oldTask?.timeEntries ?? [],
    budget,
    cost
  }
}

function statusChange(state, actor, task, action, now) {
  const next = action.status
  if (!Object.hasOwn(statuses, next)) fail('Trạng thái công việc không hợp lệ.')
  if (task.status === next) return task
  const manager = canManage(state, actor, task)
  const assignee = task.assigneeId === actor.id
  requireAccess(manager || assignee)

  if (task.status === 'done') {
    requireAccess(manager)
    if (next !== 'doing') fail('Công việc đã đóng chỉ có thể được mở lại ở trạng thái Đang làm.')
    const note = cleanString(action.note, 2_000, 'Nhập ghi chú khi mở lại công việc.')
    return addHistory({ ...task, status: next, completedAt: null }, actor, `Mở lại công việc. ${note}`, now, 'reopened')
  }
  if (task.status === 'review') {
    requireAccess(manager)
    if (next === 'done') return addHistory({ ...task, status: next, completedAt: now, timeEntries: closeTimers(task.timeEntries, now) }, actor, 'Đã nghiệm thu và đóng công việc.', now, 'approved')
    if (next !== 'doing') fail('Công việc chờ duyệt có thể được nghiệm thu hoặc trả lại để làm tiếp.')
    const note = cleanString(action.note, 2_000, 'Nhập lý do trả lại công việc.')
    const comment = { id: newId(), authorId: actor.id, text: `Trả lại công việc: ${note}`, createdAt: now }
    return addHistory({ ...task, status: next, returns: (task.returns ?? 0) + 1, comments: [...task.comments, comment] }, actor, `Trả lại công việc. ${note}`, now, 'returned')
  }
  if (next === 'done') fail('Công việc cần được gửi duyệt trước khi nghiệm thu.')
  if (next === 'review') return addHistory({ ...task, status: next, timeEntries: closeTimers(task.timeEntries, now) }, actor, 'Đã gửi công việc để nghiệm thu.', now, 'submitted')
  return addHistory({ ...task, status: next }, actor, `Chuyển trạng thái sang ${statuses[next]}.`, now, 'status')
}

function closeTimers(entries, now) {
  return (entries ?? []).map(entry => entry.startAt && !entry.endAt ? finishTimer(entry, now) : entry)
}

function finishTimer(entry, now) {
  const elapsed = new Date(now) - new Date(entry.startAt)
  return { ...entry, endAt: now, minutes: Math.max(1, Math.round(elapsed / 60_000)) }
}

function trackTime(task, actor, action, now) {
  const entries = task.timeEntries ?? []
  const active = entries.find(entry => entry.authorId === actor.id && entry.startAt && !entry.endAt)
  if (action.mode === 'start') {
    if (active) fail('Bạn đã bấm giờ cho công việc này.', 409)
    return addHistory({ ...task, timeEntries: [...entries, { id: newId(), authorId: actor.id, startAt: now }] }, actor, 'Bắt đầu bấm giờ.', now, 'time-started')
  }
  if (action.mode === 'stop') {
    if (!active) fail('Công việc chưa có bộ đếm giờ đang chạy.', 409)
    const entry = finishTimer(active, now)
    return addHistory({ ...task, timeEntries: replace(entries, entry) }, actor, `Ghi nhận ${entry.minutes} phút thực hiện.`, now, 'time-logged')
  }
  if (action.mode !== 'add') fail('Chọn thao tác ghi thời gian hợp lệ.')
  const minutes = Math.round(cleanNumber(action.minutes, 'Thời gian', 525_600))
  if (!minutes) fail('Nhập số phút thực hiện.')
  const entry = { id: newId(), authorId: actor.id, minutes, endAt: now }
  return addHistory({ ...task, timeEntries: [...entries, entry] }, actor, `Ghi nhận thủ công ${minutes} phút thực hiện.`, now, 'time-logged')
}

function taskAction(state, actor, action, now) {
  const task = find(state.tasks, action.id, 'Không tìm thấy công việc.')
  requireAccess(canSee(state, actor, task))
  if (action.type === 'task.status') return statusChange(state, actor, task, action, now)
  if (action.type === 'task.comment') {
    const text = cleanString(action.text, 4_000, 'Nhập nội dung bình luận.')
    const comment = { id: newId(), authorId: actor.id, text, createdAt: now }
    return addHistory({ ...task, comments: [...task.comments, comment] }, actor, 'Đã thêm bình luận.', now, 'commented')
  }
  requireAccess(canWork(state, actor, task))
  const underReview = task.status === 'done' || task.status === 'review'
  if (action.type === 'task.attach') {
    if (underReview) requireAccess(canManage(state, actor, task))
    const item = action.attachment
    const id = cleanString(item?.id, 128, 'Tệp cần có mã nhận diện.')
    if (!/^[\w-]+$/u.test(id)) fail('Mã tệp không hợp lệ.')
    if (task.attachments.length >= 80) fail('Công việc có thể chứa tối đa 80 tệp đính kèm.')
    if (task.attachments.some(file => file.id === id)) fail('Tệp này đã được đính kèm.', 409)
    const name = cleanString(item?.name, 240, 'Tệp đính kèm cần có tên.')
    const type = cleanString(item?.type, 120, '', 'application/octet-stream') || 'application/octet-stream'
    const size = Math.round(cleanNumber(item?.size, 'Dung lượng tệp', 20_971_520))
    const attachment = { id, name, type, size, authorId: actor.id, createdAt: now }
    return addHistory({ ...task, attachments: [...task.attachments, attachment] }, actor, `Đính kèm tệp ${name}.`, now, 'attachment-added')
  }
  if (action.type === 'task.detach') {
    const item = find(task.attachments, action.attachmentId, 'Không tìm thấy tệp đính kèm.')
    requireAccess(canManage(state, actor, task) || (!underReview && item.authorId === actor.id))
    return addHistory({ ...task, attachments: task.attachments.filter(file => file.id !== item.id) }, actor, `Gỡ tệp ${item.name}.`, now, 'attachment-removed')
  }
  if (underReview) fail('Checklist và thời gian chỉ thay đổi khi công việc đang mở để thực hiện.', 409)
  if (action.type === 'task.time') return trackTime(task, actor, action, now)
  if (action.type === 'task.check') {
    const item = find(task.checklist, action.checkId, 'Không tìm thấy bước thực hiện.')
    const done = typeof action.done === 'boolean' ? action.done : !item.done
    if (done === item.done) return task
    const checklist = replace(task.checklist, { ...item, done })
    return addHistory({ ...task, checklist }, actor, `${done ? 'Hoàn thành' : 'Mở lại'} bước “${item.title}”.`, now, 'checklist')
  }
  fail('Thao tác không hợp lệ.')
}

function saveDepartment(state, actor, source) {
  requireAccess(actor.role === 'admin')
  const current = source.id ? find(state.departments, source.id, 'Không tìm thấy phòng ban.') : null
  const parentId = source.parentId === undefined ? current?.parentId ?? null : source.parentId || null
  if (parentId) {
    find(state.departments, parentId, 'Không tìm thấy phòng ban cấp trên.')
    if (current && descendants(state.departments, current.id).has(parentId)) fail('Phòng ban cấp trên không thể thuộc nhánh của chính phòng ban này.')
  }
  const name = cleanString(source.name, 120, 'Nhập tên phòng ban.', current?.name)
  if (state.departments.some(item => item.id !== current?.id && item.parentId === parentId && item.name.toLocaleLowerCase('vi') === name.toLocaleLowerCase('vi'))) fail('Tên phòng ban này đã được dùng trong cùng một nhánh.', 409)
  return { id: current?.id ?? newId(), name, parentId, color: colorFor(source.color, current?.color) }
}

function savePerson(state, actor, source) {
  requireAccess(actor.role === 'admin' || actor.role === 'manager')
  const current = source.id ? find(state.people, source.id, 'Không tìm thấy thành viên.') : null
  const role = source.role ?? current?.role ?? 'employee'
  const departmentId = source.departmentId === undefined ? current?.departmentId ?? null : source.departmentId || null
  if (!Object.hasOwn(roles, role)) fail('Vai trò không hợp lệ.')
  if (departmentId) find(state.departments, departmentId, 'Không tìm thấy phòng ban.')
  if (role === 'manager' && !departmentId) fail('Trưởng phòng cần được gắn với một phòng ban.')
  if (actor.role === 'manager') {
    const scope = scopeOf(state, actor)
    requireAccess(role === 'employee' && scope.has(departmentId) && (!current || (current.role === 'employee' && scope.has(current.departmentId))))
  }
  if (current?.role === 'admin' && role !== 'admin' && !state.people.some(person => person.id !== current.id && person.role === 'admin')) fail('Cần giữ ít nhất một quản trị viên trong ứng dụng.')

  const email = cleanString(source.email, 254, 'Nhập email thành viên.', current?.email).toLowerCase()
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/u.test(email)) fail('Địa chỉ email không hợp lệ.')
  if (state.people.some(person => person.id !== current?.id && person.email?.toLowerCase() === email)) fail('Địa chỉ email này đã được sử dụng.', 409)
  const leaveFrom = cleanDate(source.leaveFrom, 'Ngày bắt đầu nghỉ', current?.leaveFrom)
  const leaveTo = cleanDate(source.leaveTo, 'Ngày kết thúc nghỉ', current?.leaveTo, true)
  if ((leaveFrom && !leaveTo) || (!leaveFrom && leaveTo)) fail('Nhập cả ngày bắt đầu và ngày kết thúc nghỉ.')
  if (leaveFrom && leaveTo && leaveFrom > leaveTo) fail('Ngày kết thúc nghỉ phải từ ngày bắt đầu nghỉ trở đi.')

  return {
    id: current?.id ?? newId(),
    name: cleanString(source.name, 120, 'Nhập tên thành viên.', current?.name),
    email,
    role,
    departmentId,
    color: colorFor(source.color, current?.color),
    capacity: Math.round(cleanNumber(source.capacity, 'Số việc tối đa', 250, current?.capacity ?? 8)),
    skills: typeof source.skills === 'string' ? cleanList(source.skills.split(','), 32, 60) : cleanList(source.skills, 32, 60, current?.skills),
    leaveFrom,
    leaveTo
  }
}

function saveTemplate(state, actor, source) {
  requireAccess(actor.role === 'admin' || actor.role === 'manager')
  const current = source.id ? find(state.templates, source.id, 'Không tìm thấy mẫu quy trình.') : null
  const checklist = cleanList(source.checklist, 60, 200, current?.checklist)
  return {
    id: current?.id ?? newId(),
    name: cleanString(source.name, 120, 'Nhập tên mẫu quy trình.', current?.name),
    description: cleanString(source.description, 2_000, '', current?.description),
    checklist
  }
}

function saveSettings(state, actor, source) {
  requireAccess(actor.role === 'admin')
  const result = { ...state.settings }
  if (source.workspaceName !== undefined) result.workspaceName = cleanString(source.workspaceName, 80, 'Nhập tên không gian làm việc.')
  if (typeof source.notify === 'boolean') result.notify = source.notify
  if (source.reminders !== undefined) {
    if (!Array.isArray(source.reminders) || source.reminders.length > 12) fail('Có thể tạo tối đa 12 mốc nhắc hạn.')
    result.reminders = [...new Set(source.reminders.map(hours => cleanNumber(hours, 'Số giờ nhắc trước hạn', 720)))].filter(Boolean).sort((a, b) => b - a)
  }
  return result
}

export function apply(state, actorId, action, now = new Date()) {
  if (!action || typeof action.type !== 'string') fail('Thao tác không hợp lệ.')
  const actor = state.people.find(person => person.id === actorId)
  requireAccess(actor)
  if (action.type === 'department.save') return { ...state, departments: replace(state.departments, saveDepartment(state, actor, action.department ?? {})) }
  if (action.type === 'person.save') return { ...state, people: replace(state.people, savePerson(state, actor, action.person ?? {})) }
  if (action.type === 'template.save') return { ...state, templates: replace(state.templates, saveTemplate(state, actor, action.template ?? {})) }
  if (action.type === 'settings.save') return { ...state, settings: saveSettings(state, actor, action.settings ?? {}) }

  const timestamp = new Date(now).toISOString()
  if (action.type === 'task.save') {
    const source = action.task ?? {}
    const previous = source.id ? find(state.tasks, source.id, 'Không tìm thấy công việc.') : null
    const task = cleanTask(state, actor, source, previous, timestamp)
    let message = 'Đã tạo công việc.'
    if (previous) {
      const details = []
      if (previous.dueAt !== task.dueAt) {
        const asDate = value => value ? new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Bangkok' }) : 'chưa có hạn'
        details.push(`Hạn chót đổi từ ${asDate(previous.dueAt)} sang ${asDate(task.dueAt)}.`)
      }
      if (previous.assigneeId !== task.assigneeId) {
        const assignee = state.people.find(person => person.id === task.assigneeId)
        details.push(assignee ? `Giao cho ${assignee.name}.` : 'Đã bỏ người thực hiện.')
      }
      if (previous.repeat !== task.repeat) details.push('Đã cập nhật chu kỳ lặp.')
      message = ['Đã cập nhật công việc.', ...details].join(' ')
    }
    const change = !previous ? 'created' : previous.assigneeId !== task.assigneeId ? 'assigned' : 'updated'
    return { ...state, tasks: replace(state.tasks, addHistory(task, actor, message, timestamp, change)) }
  }
  if (!action.type.startsWith('task.')) fail('Thao tác không hợp lệ.')
  const task = taskAction(state, actor, action, timestamp)
  if (state.tasks.includes(task)) return state
  return { ...state, tasks: replace(state.tasks, task) }
}

function shiftedDate(anchor, index, frequency) {
  if (frequency === 'daily') return anchor + index * DAY
  if (frequency === 'weekly') return anchor + 7 * index * DAY
  const date = new Date(anchor + OFFSET)
  const day = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() + index)
  const maxDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  date.setUTCDate(Math.min(day, maxDay))
  return date.getTime() - OFFSET
}

export function tick(state, now = new Date()) {
  const current = new Date(now).getTime()
  const additions = []
  const occurrences = new Set(state.tasks.filter(task => task.recurrenceOf).map(task => `${task.recurrenceOf}:${task.occurrenceAt}`))
  const existing = state.tasks.map(task => {
    if (!task.dueAt || !task.repeat || task.repeat === 'none' || !frequencies.includes(task.repeat) || task.recurrenceOf) return task
    const due = new Date(task.dueAt).getTime()
    const start = task.startAt ? new Date(task.startAt).getTime() : Math.floor((due + OFFSET) / DAY) * DAY - OFFSET
    const duration = due - start
    let index = task.repeatCursor ?? 0
    for (let count = 0; count < 32; count += 1) {
      const nextDue = shiftedDate(due, index + 1, task.repeat)
      const scheduled = nextDue - duration
      if (scheduled > current || !Number.isFinite(scheduled)) break
      index += 1
      const occurrenceAt = new Date(scheduled).toISOString()
      const occurrenceKey = `${task.id}:${occurrenceAt}`
      if (occurrences.has(occurrenceKey)) continue
      occurrences.add(occurrenceKey)
      const id = newId()
      const createdAt = new Date(current).toISOString()
      additions.push({
        ...task,
        id,
        startAt: task.startAt ? occurrenceAt : null,
        dueAt: new Date(nextDue).toISOString(),
        status: 'todo',
        createdAt,
        updatedAt: createdAt,
        completedAt: null,
        checklist: task.checklist.map(item => ({ ...item, id: newId(), done: false })),
        comments: [],
        history: [{ id: newId(), authorId: null, text: 'Tự động tạo từ công việc lặp.', createdAt, action: 'created' }],
        attachments: [],
        returns: 0,
        repeat: 'none',
        repeatCursor: null,
        recurrenceOf: task.id,
        occurrenceAt,
        timeEntries: [],
        cost: 0
      })
    }
    return index === (task.repeatCursor ?? 0) ? task : { ...task, repeatCursor: index }
  })
  if (!additions.length && existing.every((task, index) => task === state.tasks[index])) return state
  return { ...state, tasks: [...existing, ...additions] }
}

function relative(now, hours) {
  return new Date(new Date(now).getTime() + hours * HOUR).toISOString()
}

export function seed(now = new Date(), demo = true) {
  const settings = { ...defaults, reminders: [...defaults.reminders] }
  if (!demo) return { departments: [], people: [], tasks: [], templates: [], settings }

  const departments = [
    { id: 'd-ops', name: 'Vận hành', parentId: null, color: 'indigo' },
    { id: 'd-business', name: 'Kinh doanh', parentId: null, color: 'purple' },
    { id: 'd-warehouse', name: 'Kho', parentId: 'd-ops', color: 'orange' },
    { id: 'd-delivery', name: 'Giao nhận', parentId: 'd-ops', color: 'teal' },
    { id: 'd-customer', name: 'Chăm sóc khách hàng', parentId: 'd-business', color: 'blue' }
  ]
  const directory = [
    ['p-admin', 'Nguyễn Minh Anh', 'minh.anh', 'admin', null, '#3155c8', 8, ['Quản lý vận hành', 'Điều phối dự án']],
    ['p-manager', 'Trần Quốc Duy', 'quoc.duy', 'manager', 'd-ops', '#2464bd', 6, ['Quản lý ca', 'Quản lý chất lượng']],
    ['p-thao', 'Phạm Thu Thảo', 'thu.thao', 'employee', 'd-warehouse', '#b8396b', 3, ['Kiểm kê tồn kho', 'Excel']],
    ['p-nam', 'Lê Hoàng Nam', 'hoang.nam', 'employee', 'd-ops', '#167774', 5, ['Kiểm soát quy trình', 'Điều phối ca']],
    ['p-linh', 'Nguyễn Ngọc Linh', 'ngoc.linh', 'manager', 'd-business', '#7351ae', 6, ['Phát triển kinh doanh', 'Phân tích doanh thu']],
    ['p-khanh', 'Võ Minh Khánh', 'minh.khanh', 'employee', 'd-delivery', '#b65320', 4, ['Giao nhận hàng', 'Đối soát vận đơn']],
    ['p-my', 'Bùi Hoài My', 'hoai.my', 'employee', 'd-customer', '#418153', 4, ['Chăm sóc khách hàng', 'Xử lý khiếu nại']],
    ['p-quan', 'Đặng Đức Quân', 'duc.quan', 'employee', 'd-warehouse', '#9b7111', 4, ['Nhập xuất hàng', 'Quản lý thiết bị']],
    ['p-anh', 'Hồ Phương Anh', 'phuong.anh', 'employee', 'd-business', '#ae4d72', 5, ['Lập kế hoạch', 'Hợp đồng B2B']]
  ]
  const people = directory.map(([id, name, username, role, departmentId, color, capacity, skills]) => ({
    id, name, email: `${username}@nhipviec.example`, role, departmentId, color, capacity, skills,
    leaveFrom: id === 'p-my' ? relative(now, 40) : null,
    leaveTo: id === 'p-my' ? relative(now, 96) : null
  }))

  const templates = [
    { id: 'template-open', name: 'Quy trình mở ca', description: 'Kiểm tra khu vực làm việc và bàn giao tình trạng đầu ca.', checklist: ['Kiểm tra khu vực làm việc', 'Kiểm tra thiết bị và vật tư', 'Xác nhận phân công đầu ca'] },
    { id: 'template-check', name: 'Kiểm kê tồn kho', description: 'Đối chiếu tồn thực tế với dữ liệu và xử lý chênh lệch.', checklist: ['Xuất danh sách tồn kho', 'Đếm số lượng tại từng vị trí', 'Đối chiếu chênh lệch', 'Gửi biên bản nghiệm thu'] },
    { id: 'template-b2b', name: 'Xử lý đơn hàng B2B', description: 'Từ xác nhận yêu cầu khách hàng đến đối soát chứng từ.', checklist: ['Xác nhận đơn hàng', 'Chốt số lượng và thời gian giao', 'Theo dõi bàn giao', 'Đối soát chứng từ'] }
  ]

  const rows = [
    ['Kiểm kê tồn kho khu vực A', 'd-warehouse', 'p-thao', 'doing', 'high', 1.4, 'Kiểm kê', ['Xuất danh sách hàng từ hệ thống', 'Đếm tồn thực tế tại khu vực A', 'Đối chiếu chênh lệch', 'Gửi biên bản nghiệm thu'], 2, 'Đối chiếu tồn thực tế tại khu vực A với số liệu chốt cuối ca. Ghi lại mã hàng và vị trí cho từng chênh lệch.'],
    ['Đối soát đơn giao hàng tuần này', 'd-delivery', 'p-khanh', 'review', 'high', -16, 'Giao nhận', ['Đối chiếu đơn đã giao', 'Xác minh trường hợp giao lại', 'Gửi bảng đối soát'], 3, 'Rà soát các vận đơn đang chờ cập nhật và đính kèm bảng đối soát để Trưởng phòng kiểm tra.'],
    ['Báo cáo doanh thu tuần', 'd-business', 'p-linh', 'done', 'medium', -22, 'Báo cáo', ['Tổng hợp số liệu', 'Kiểm tra doanh thu theo kênh'], 2, 'Tổng hợp doanh thu theo cửa hàng, đơn B2B và kênh trực tuyến.'],
    ['Chuẩn bị kế hoạch trưng bày cửa hàng', 'd-business', 'p-anh', 'todo', 'low', 91, 'Trưng bày', ['Lập sơ đồ trưng bày', 'Thống nhất với cửa hàng', 'Kiểm tra vật tư'], 0, 'Đề xuất vị trí trưng bày các nhóm hàng luân chuyển cao cho đợt bán hàng tiếp theo.'],
    ['Kiểm tra lịch giao nhận ca chiều', 'd-delivery', 'p-khanh', 'doing', 'urgent', 4, 'Ca chiều', ['Kiểm tra số lượng kiện', 'Xác nhận xe và tài xế', 'Cập nhật mốc nhận'], 1, 'Xác nhận xe, tài xế và thời gian nhận với đối tác trước khi xuất kho.'],
    ['Cập nhật quy trình bàn giao ca', 'd-ops', 'p-nam', 'todo', 'medium', 51, 'Quy trình', ['Rà soát biểu mẫu', 'Lấy ý kiến trưởng ca', 'Cập nhật hướng dẫn'], 0, 'Chốt nội dung bàn giao ca, gồm việc đang làm, sự cố, chìa khóa và thiết bị sử dụng chung.'],
    ['Xác nhận đơn B2B đợt 1', 'd-business', 'p-anh', 'review', 'high', 30, 'B2B', templates[2].checklist, 4, 'Đối chiếu số lượng với khách hàng và gửi bảng đơn hoàn chỉnh để nghiệm thu.'],
    ['Phản hồi khiếu nại giao thiếu sản phẩm', 'd-customer', 'p-my', 'doing', 'urgent', -5, 'Khách hàng', ['Xác minh vận đơn', 'Liên hệ khách hàng', 'Chốt phương án xử lý'], 1, 'Xác minh cân nặng kiện với Kho. Phản hồi khách hàng về thời gian giao bù theo cam kết.'],
    ['Kiểm tra thiết bị quét mã vạch', 'd-warehouse', 'p-quan', 'todo', 'medium', 69, 'Thiết bị', ['Lập danh sách máy', 'Kiểm tra pin và đồng bộ', 'Ghi nhận thiết bị lỗi'], 0, 'Rà soát thiết bị dùng tại bàn nhập và bàn xuất kho.'],
    ['Tổng hợp biên bản kiểm tra an toàn', 'd-ops', 'p-nam', 'done', 'high', -40, 'An toàn', ['Thu hồ sơ ca sáng', 'Thu hồ sơ ca chiều', 'Tổng hợp nội dung'], 3],
    ['Đối chiếu tồn kho nhóm hàng khuyến mãi', 'd-warehouse', 'p-thao', 'doing', 'medium', 46, 'Kiểm kê', templates[1].checklist, 1],
    ['Rà soát bảng giá vận chuyển', 'd-delivery', 'p-khanh', 'done', 'medium', -60, 'Đối tác', ['Đối chiếu bảng giá', 'Lưu biên bản'], 2],
    ['Lập kế hoạch doanh thu theo cửa hàng', 'd-business', 'p-linh', 'doing', 'high', 77, 'Kế hoạch', ['Tổng hợp doanh thu kỳ trước', 'Chốt giả định mùa vụ', 'Phân bổ chỉ tiêu'], 1],
    ['Bàn giao tuyến giao hàng nội thành', 'd-delivery', 'p-khanh', 'done', 'medium', -109, 'Giao nhận', ['Chốt sơ đồ tuyến', 'Bàn giao tài xế'], 2],
    ['Đối soát hàng trả về kho', 'd-warehouse', 'p-thao', 'todo', 'high', 22, 'Hàng trả', ['Xác minh lý do hoàn', 'Kiểm tra tình trạng', 'Cập nhật thẻ kho'], 0],
    ['Cập nhật mẫu trả lời yêu cầu đổi hàng', 'd-customer', 'p-my', 'review', 'medium', 56, 'Quy trình', ['Đọc quy trình đổi hàng', 'Soạn tình huống thường gặp', 'Gửi duyệt'], 3],
    ['Kiểm tra điều kiện mở ca', 'd-ops', 'p-nam', 'todo', 'medium', 24, 'Hằng ngày', templates[0].checklist, 0],
    ['Dán nhãn khu vực lưu hàng mới', 'd-warehouse', 'p-quan', 'done', 'low', -88, 'Kho', ['Duyệt sơ đồ', 'In nhãn', 'Kiểm tra vị trí'], 3],
    ['Xác nhận phản hồi sau giao hàng', 'd-customer', 'p-my', 'done', 'low', -125, 'Khách hàng', ['Gọi xác nhận', 'Cập nhật hệ thống'], 2],
    ['Đối chiếu hồ sơ nghiệm thu tháng', 'd-ops', 'p-manager', 'doing', 'medium', 99, 'Nghiệm thu', ['Tổng hợp hồ sơ', 'Ghi lại mục còn thiếu'], 1],
    ['Chuẩn hóa dữ liệu vị trí lưu kho', 'd-warehouse', 'p-thao', 'review', 'low', 47, 'Kho', ['Đối chiếu vị trí trên sơ đồ', 'Cập nhật mã vị trí'], 2],
    ['Gửi kết quả khảo sát chất lượng dịch vụ', 'd-customer', 'p-my', 'done', 'medium', -140, 'Báo cáo', ['Lọc phản hồi trùng', 'Tổng hợp và trình bày'], 2],
    ['Cập nhật danh sách khách hàng B2B', 'd-business', 'p-anh', 'todo', 'medium', 106, 'B2B', ['Kiểm tra thông tin liên hệ', 'Xác nhận nhóm khách hàng'], 0],
    ['Rà soát chứng từ nhập hàng', 'd-warehouse', 'p-quan', 'done', 'medium', -153, 'Chứng từ', ['Đối chiếu mã nhà cung cấp', 'Lưu bộ chứng từ'], 2]
  ]

  const tasks = rows.map(([title, departmentId, assigneeId, status, priority, hours, tag, steps, count, description], index) => {
    const id = `task-${index + 1}`
    const authorId = departmentId === 'd-customer' || departmentId === 'd-business' ? 'p-linh' : 'p-manager'
    const dueAt = relative(now, hours)
    const completedAt = status === 'done' ? relative(now, hours + (index === 11 || index === 18 ? 5 : -4)) : null
    const createdAt = relative(now, Math.min(-24, hours - 110))
    const updatedAt = completedAt ?? relative(now, -2 - (index % 6))
    const comments = index === 0 ? [{ id: 'demo-comment-1', authorId: 'p-manager', text: '@Phạm Thu Thảo nhờ kiểm tra thêm nhóm hàng chuyển vị trí trong ca sáng.', createdAt: relative(now, -4) }] : []
    const returnedAt = [1, 7, 18].includes(index) ? relative(updatedAt, -24) : null
    const updateAction = status === 'done' ? 'approved' : status === 'review' ? 'submitted' : 'status'
    return {
      id, title, description: description ?? `Cập nhật kết quả “${title.toLocaleLowerCase('vi')}” trong checklist và gửi duyệt khi hoàn tất.`,
      departmentId, authorId, assigneeId, status, priority, tags: [tag],
      collaborators: index === 0 ? ['p-quan'] : [], watchers: index === 0 ? ['p-admin'] : [],
      startAt: relative(now, index === 16 ? 15 : Math.min(-5, hours - 36)), dueAt, createdAt, updatedAt, completedAt,
      checklist: steps.map((step, stepIndex) => ({ id: `${id}-step-${stepIndex + 1}`, title: step, done: stepIndex < count })),
      comments, attachments: [], returns: returnedAt ? 1 : 0,
      repeat: index === 16 ? 'daily' : 'none', repeatCursor: null,
      history: [
        { id: `${id}-history-create`, authorId, text: 'Đã tạo công việc.', createdAt, action: 'created' },
        ...(returnedAt ? [{ id: `${id}-history-return`, authorId, text: 'Đã trả lại công việc để bổ sung thông tin nghiệm thu.', createdAt: returnedAt, action: 'returned' }] : []),
        ...(status === 'todo' ? [] : [{ id: `${id}-history-update`, authorId: status === 'done' ? authorId : assigneeId, text: status === 'done' ? 'Đã nghiệm thu và đóng công việc.' : `Chuyển trạng thái sang ${statuses[status]}.`, createdAt: updatedAt, action: updateAction }])
      ],
      estimateMinutes: [60, 90, 120, 180][index % 4],
      timeEntries: completedAt ? [{ id: `${id}-time`, authorId: assigneeId, minutes: 45 + 10 * (index % 8), endAt: completedAt }] : [],
      budget: index === 3 ? 3_500_000 : 0,
      cost: index === 3 ? 1_250_000 : 0
    }
  })
  return { departments, people, tasks, templates, settings }
}
