import { canManage, canWork } from './domain.js?v=0720d842eb11'
import { avatar, badge, button, date, dateInput, datetime, dayKey, empty, esc, icon, labelBar, money, options, priorities, progress, roles, statuses } from './ui.js?v=0720d842eb11'
import { departmentName, getPerson } from './views.js?v=0720d842eb11'

export const colors = [['indigo','Chàm'],['blue','Xanh dương'],['violet','Tím'],['green','Xanh lá'],['teal','Xanh ngọc'],['amber','Hổ phách'],['rose','Hồng']]
export const repeatLabels = [['none','Không lặp'],['daily','Hằng ngày'],['weekly','Hằng tuần'],['monthly','Hằng tháng']]

function field(label, control, wide = false, note = '') {
  return `<label class="field ${wide ? 'wide' : ''}"><span>${label}</span>${control}${note ? `<small>${note}</small>` : ''}</label>`
}

function input(name, value = '', extras = '') { return `<input name="${name}" value="${esc(value)}" ${extras}>` }
function area(name, value = '', extras = '') { return `<textarea name="${name}" ${extras}>${esc(value)}</textarea>` }
function select(name, list, value, placeholder, attributes = '') { return `<select name="${name}" ${attributes}>${options(list,value,placeholder)}</select>` }

function editor(kind, title, subtitle, fields, taskId = '') {
  return `<div class="modal-shade" data-dismiss="form"><section role="dialog" aria-modal="true" aria-labelledby="form-title" class="dialog form-dialog"><header class="dialog-heading"><div><h2 id="form-title">${esc(title)}</h2><p>${esc(subtitle)}</p></div><button type="button" class="icon-button" data-close="form" aria-label="Đóng biểu mẫu">${icon('close')}</button></header><form data-submit="${kind}" data-item="${esc(taskId)}"><div class="form-body"><div class="form-grid">${fields}</div><p class="form-error" role="alert" hidden></p></div><footer class="dialog-footer">${button('Hủy','','data-close="form"','secondary')}<button class="button primary" type="submit">Lưu ${kind === 'task' ? 'công việc' : 'thay đổi'}</button></footer></form></section></div>`
}

function peopleOptions(state, task, fieldName) {
  return state.people.map(person => `<option value="${esc(person.id)}"${task[fieldName]?.includes(person.id) ? ' selected' : ''}>${esc(person.name)}</option>`).join('')
}

export function taskEditor(state, item = {}, template) {
  const divisions = state.departments.filter(item => canManage(state,state.actor,item.id))
  const staff = state.people.filter(person => state.actor.role === 'admin' || canManage(state,state.actor,person.departmentId))
  const checklist = item.checklist || template?.checklist?.map(title => ({title})) || []
  return editor('task', item.id ? 'Chỉnh sửa công việc' : 'Tạo công việc', 'Các trường có dấu * là bắt buộc.',
    field('Tiêu đề công việc *',input('title',item.title || template?.name,'required maxlength="200" placeholder="Ví dụ: Kiểm tra tồn kho cuối ca"'),true) +
    field('Mô tả',area('description',item.description ?? template?.description,'rows="3" maxlength="12000" placeholder="Mục tiêu, kết quả cần bàn giao…"'),true) +
    field('Phòng ban' + (divisions.length ? ' *' : ''),select('departmentId',divisions.map(item => [item.id,item.name]),item.departmentId || state.actor.departmentId,divisions.length ? 'Chọn phòng ban' : 'Chưa có phòng ban',divisions.length ? 'required' : '')) +
    field('Người thực hiện',select('assigneeId',staff.map(person => [person.id,person.name]),item.assigneeId,'Chưa giao','data-assignee')+'<small id="assignment-warning" class="assignment-warning" role="status"></small>') +
    field('Ngày bắt đầu',input('startAt',dateInput(item.startAt),'type="datetime-local"')) + field('Hạn chót',input('dueAt',dateInput(item.dueAt),'type="datetime-local" data-due-input')) +
    field('Ưu tiên',select('priority',Object.entries(priorities),item.priority || 'medium')) + field('Chu kỳ lặp',select('repeat',repeatLabels,item.repeat || 'none')) +
    field('Người phối hợp',`<select name="collaborators" multiple size="3">${peopleOptions(state,item,'collaborators')}</select>`) + field('Người theo dõi',`<select name="watchers" multiple size="3">${peopleOptions(state,item,'watchers')}</select>`) +
    field('Nhãn',input('tags',item.tags?.join(', '),'placeholder="Vận hành, báo cáo"'),true,'Phân cách các nhãn bằng dấu phẩy.') +
    field('Checklist',area('checklist',checklist.map(step => step.title).join('\n'),'rows="4" placeholder="Một bước trên mỗi dòng" data-checklist-input'),true) +
    `<div class="wide checklist-tools">${button('Gợi ý các bước','spark','data-suggest','secondary small')}<small>Dựa trên mẫu công việc và từ khóa.</small></div>` +
    field('Dự kiến (phút)',input('estimateMinutes',item.estimateMinutes || '', 'type="number" min="0" max="525600"')) + field('Ngân sách (VNĐ)',input('budget',item.budget || '', 'type="number" min="0" max="9000000000000"')) +
    field('Chi phí thực tế (VNĐ)',input('cost',item.cost || '', 'type="number" min="0" max="9000000000000"')) + (!item.id ? field('Đính kèm', '<input type="file" name="file">') : ''),item.id)
}

export function personEditor(state, person = {}) {
  const canEdit = state.actor.role === 'admin' || (state.actor.role === 'manager' && (!person.id || (person.role === 'employee' && canManage(state,state.actor,person.departmentId))))
  if (!canEdit) return `<div class="modal-shade" data-dismiss="form"><section role="dialog" aria-modal="true" aria-labelledby="form-title" class="dialog form-dialog"><header class="dialog-heading"><div><h2 id="form-title">${esc(person.name)}</h2><p>${esc(roles[person.role])} · ${esc(departmentName(state,person.departmentId))}</p></div><button type="button" class="icon-button" data-close="form" aria-label="Đóng hồ sơ">${icon('close')}</button></header><div class="form-body"><h3>Năng lực</h3><p>${esc(person.skills?.join(', ') || 'Chưa có thông tin')}</p>${person.leaveFrom ? `<p>Lịch nghỉ ${date(person.leaveFrom)} – ${date(person.leaveTo)}</p>` : ''}</div></section></div>`
  const departments = state.departments.filter(item => canManage(state,state.actor,item.id))
  const privileges = state.actor.role === 'admin' ? Object.entries(roles) : [['employee',roles.employee]]
  return editor('person',person.id ? 'Hồ sơ nhân sự' : 'Thêm nhân sự','Email dùng để nhận diện tài khoản khi đăng nhập.',
    field('Họ và tên *',input('name',person.name,'required maxlength="120"')) + field('Email *',input('email',person.email,'required type="email" maxlength="254"')) +
    field('Vai trò',select('role',privileges,person.role || 'employee')) + field('Phòng ban',select('departmentId',departments.map(item => [item.id,item.name]),person.departmentId,'Chưa phân phòng')) +
    field('Số việc đang mở tối đa',input('capacity',person.capacity ?? 8,'type="number" required min="1" max="250"')) + field('Màu đại diện',select('color',colors,person.color || 'indigo')) +
    field('Năng lực',input('skills',person.skills?.join(', '),'placeholder="Kiểm kê, kế hoạch"'),true,'Phân cách các kỹ năng bằng dấu phẩy.') +
    field('Bắt đầu nghỉ',input('leaveFrom',dayKey(person.leaveFrom),'type="date"')) + field('Kết thúc nghỉ',input('leaveTo',dayKey(person.leaveTo),'type="date"')) +
    (state.mode === 'local' && person.id && person.id !== state.actor.id && person.role !== 'admin' ? `<div class="field wide local-invite">${button('Tạo mã kích hoạt','people',`data-invite="${esc(person.id)}"`)}<output id="invite-output"></output></div>` : ''),person.id)
}

export function departmentEditor(state, department = {}) {
  if (state.actor.role !== 'admin') return `<div class="modal-shade" data-dismiss="form"><section role="dialog" aria-modal="true" aria-labelledby="form-title" class="dialog form-dialog"><header class="dialog-heading"><div><h2 id="form-title">${esc(department.name)}</h2><p>${state.people.filter(person => person.departmentId === department.id).length} nhân sự</p></div><button type="button" class="icon-button" data-close="form" aria-label="Đóng phòng ban">${icon('close')}</button></header><div class="form-body">${button('Xem công việc của phòng','tasks',`data-filter-department="${esc(department.id)}"`)}</div></section></div>`
  return editor('department',department.id ? 'Chỉnh sửa phòng ban' : 'Thêm phòng ban','Tạo khối, phòng ban và nhóm theo cấp quản lý.',
    field('Tên phòng ban *',input('name',department.name,'required maxlength="120"'),true) +
    field('Cấp trên',select('parentId',state.departments.filter(item => item.id !== department.id).map(item => [item.id,item.name]),department.parentId,'Không có (cấp cao nhất)')) +
    field('Màu nhận diện',select('color',colors,department.color || 'indigo')),department.id)
}

export function templateEditor(template = {}) {
  return editor('template',template.id ? 'Chỉnh sửa mẫu' : 'Tạo mẫu công việc','Mẫu tự điền mô tả và checklist khi tạo việc.',
    field('Tên mẫu *',input('name',template.name,'required maxlength="120"'),true)+
    field('Mô tả',area('description',template.description,'rows="3" maxlength="2000"'),true)+
    field('Checklist',area('checklist',template.checklist?.join('\n'),'rows="6" placeholder="Một bước trên mỗi dòng"'),true),template.id)
}

export function noteEditor(kind, task) {
  const reopening = kind === 'reopen'
  return editor(kind,reopening ? 'Mở lại công việc' : 'Trả lại công việc',task.title,field(reopening ? 'Lý do mở lại *' : 'Lý do trả lại *',area('note','','rows="4" required maxlength="2000"'),true),task.id)
}

function detailSection(title, contents) { return `<section class="detail-section"><h3>${title}</h3>${contents}</section>` }

function actionButtons(task, state) {
  const manager = canManage(state,state.actor,task)
  if (!manager && task.assigneeId !== state.actor.id) return ''
  if (task.status === 'review') return manager ? button('Trả lại','', 'data-form="return"','secondary')+button('Xác nhận nghiệm thu','check','data-status="done"','primary') : ''
  if (task.status === 'done') return manager ? button('Mở lại','history','data-form="reopen"','secondary') : ''
  const other = task.status === 'todo' ? ['Bắt đầu','doing'] : ['Chuyển về Cần làm','todo']
  return button(other[0],'',`data-status="${other[1]}"`,'secondary')+button('Gửi nghiệm thu','check','data-status="review"','primary')
}

function textMentions(text, state) {
  const names = [...state.people].sort((left,right) => right.name.length-left.name.length).map(person => person.name)
  if (!names.length) return esc(text)
  const escapedNames = names.map(name => name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))
  const pattern = new RegExp(`(@(?:${escapedNames.join('|')}))(?=$|[^\\p{L}\\p{N}])`,'giu')
  return String(text).split(pattern).map((part,index) => index%2 ? `<mark>${esc(part)}</mark>` : esc(part)).join('')
}

export function detail(task, state) {
  const manager = canManage(state,state.actor,task)
  const working = canWork(state,state.actor,task)
  const writable = working && !['review','done'].includes(task.status)
  const workers = task.collaborators?.map(id => getPerson(state,id)?.name).filter(Boolean).join(', ')
  const watchers = task.watchers?.map(id => getPerson(state,id)?.name).filter(Boolean).join(', ')
  const recorded = task.timeEntries?.reduce((total, entry) => total + (entry.minutes || 0), 0) || 0
  const running = task.timeEntries?.find(entry => entry.authorId === state.actor.id && entry.startAt && !entry.endAt)
  return `<div class="drawer-shade" data-dismiss="task"><aside class="drawer task-drawer" role="dialog" aria-modal="true" aria-labelledby="task-detail-title"><header class="drawer-header"><div><span class="eyebrow">${esc(departmentName(state,task.departmentId))}</span><h2 id="task-detail-title">${esc(task.title)}</h2><div class="detail-badges">${badge(task.status,statuses,true)} ${badge(task.priority,priorities,true)} ${task.dueAt && task.status !== 'done' && Date.parse(task.dueAt) < Date.now() ? '<span class="badge overdue">Quá hạn</span>' : ''}</div></div><button type="button" class="icon-button" data-close="task" aria-label="Đóng công việc">${icon('close')}</button></header><div class="drawer-body"><div class="detail-actions">${actionButtons(task,state)}${manager ? button('Sửa','edit','data-form="task-edit"','secondary') : ''}</div>
  <dl class="detail-metadata"><div><dt>Người giao</dt><dd>${esc(getPerson(state,task.authorId)?.name || 'Hệ thống')}</dd></div><div><dt>Người thực hiện</dt><dd>${esc(getPerson(state,task.assigneeId)?.name || 'Chưa giao')}</dd></div><div><dt>Bắt đầu</dt><dd>${datetime(task.startAt)}</dd></div><div><dt>Hạn chót</dt><dd>${datetime(task.dueAt)}</dd></div>${workers ? `<div><dt>Phối hợp</dt><dd>${esc(workers)}</dd></div>` : ''}${watchers ? `<div><dt>Theo dõi</dt><dd>${esc(watchers)}</dd></div>` : ''}${task.repeat && task.repeat !== 'none' ? `<div><dt>Lặp lại</dt><dd>${esc(repeatLabels.find(([value]) => value === task.repeat)?.[1])}</dd></div>` : ''}${task.returns ? `<div><dt>Đã trả lại</dt><dd>${task.returns} lần</dd></div>` : ''}</dl>
  ${task.description ? detailSection('Mô tả',`<p class="task-description">${esc(task.description)}</p>`) : ''}${task.tags?.length ? `<div class="tag-list">${task.tags.map(value => `<span class="tag">${esc(value)}</span>`).join('')}</div>` : ''}
  ${detailSection('Checklist',`<div class="detail-progress">${labelBar(progress(task))}<strong>${progress(task)}%</strong></div>${task.checklist?.length ? `<div class="checklist">${task.checklist.map(item => `<label class="check-row ${item.done ? 'checked' : ''}"><input type="checkbox" data-check="${esc(item.id)}" ${item.done ? 'checked' : ''} ${!writable ? 'disabled' : ''}><span>${esc(item.title)}</span></label>`).join('')}</div>` : '<p class="muted">Chưa có bước thực hiện.</p>'}`)}
  ${detailSection('Tệp đính kèm',`${task.attachments?.map(item => `<div class="attachment-row"><a ${state.browserOnly ? `href="#" data-browser-download="${esc(item.id)}"` : `href="/api/tasks/${encodeURIComponent(task.id)}/attachments/${encodeURIComponent(item.id)}" download`}>${icon('file',18)}${esc(item.name)}</a>${writable || manager ? `<button type="button" class="icon-button" aria-label="Gỡ ${esc(item.name)}" data-attachment="${esc(item.id)}">${icon('close',16)}</button>` : ''}</div>`).join('') || '<p class="muted">Chưa có tệp.</p>'}${writable || manager ? `<label class="file-button button secondary small">${icon('paperclip',16)} Đính kèm tệp<input type="file" data-upload></label>` : ''}`)}
  ${detailSection('Thời gian và chi phí',`<dl class="detail-metadata"><div><dt>Dự kiến</dt><dd>${task.estimateMinutes || 0} phút</dd></div><div><dt>Đã ghi nhận</dt><dd>${recorded} phút${running ? ' · Đang bấm giờ' : ''}</dd></div><div><dt>Ngân sách</dt><dd>${money(task.budget)}</dd></div><div><dt>Chi phí thực tế</dt><dd>${money(task.cost)}</dd></div></dl>${writable ? `<div class="detail-actions">${button(running ? 'Dừng bấm giờ' : 'Bắt đầu bấm giờ','clock',`data-timer="${running ? 'stop' : 'start'}"`,'secondary small')}<form class="time-form" data-submit="time"><input type="number" name="minutes" aria-label="Số phút" placeholder="Số phút" min="1" max="525600" required><button class="button secondary small" type="submit">Ghi thời gian</button></form></div>` : ''}`)}
  ${detailSection('Bình luận',`<div class="comment-list">${task.comments?.length ? task.comments.map(comment => {const person=getPerson(state,comment.authorId);return `<article class="comment">${avatar(person)}<div><strong>${esc(person?.name || 'Thành viên')}</strong><small>${datetime(comment.createdAt)}</small><p>${textMentions(comment.text,state)}</p></div></article>`}).join('') : '<p class="muted">Chưa có bình luận.</p>'}</div><form data-submit="comment" class="comment-form"><label class="field"><span>Nội dung bình luận</span><textarea name="text" rows="2" required maxlength="4000" placeholder="Viết bình luận hoặc nhắc đến đồng nghiệp bằng @…" data-comment></textarea></label><div class="mentions" data-mentions hidden></div><button type="submit" class="button primary small">${icon('message',16)} Gửi bình luận</button></form>`)}
  ${detailSection('Lịch sử thao tác',task.history?.length ? `<ol class="history-list">${[...task.history].reverse().map(entry => `<li>${icon('history',16)}<div><p>${esc(entry.text)}</p><small>${esc(getPerson(state,entry.authorId)?.name || 'Hệ thống')} · ${datetime(entry.createdAt)}</small></div></li>`).join('')}</ol>` : '<p class="muted">Chưa có thao tác.</p>')}</div></aside></div>`
}
