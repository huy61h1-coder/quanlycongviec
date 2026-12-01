import { canManage } from './domain.js?v=0720d842eb11'
import { dayKey, esc, normalize } from './ui.js?v=0720d842eb11'

const day = 86_400_000

const checklistRules = [
  { words: ['kiem ke', 'ton kho', 'kho hang'], steps: ['Chốt danh sách mã hàng và vị trí cần kiểm đếm', 'Đối chiếu số lượng thực tế với số liệu trên hệ thống', 'Ghi nhận chênh lệch và kiểm đếm lại các vị trí liên quan', 'Gửi bảng kiểm kê và đề xuất xử lý cho quản lý'] },
  { words: ['giao nhan', 'giao hang', 'don hang', 'van chuyen', 'b2b'], steps: ['Xác nhận số lượng đơn, địa chỉ và giờ hẹn giao', 'Đối chiếu hàng hóa và chứng từ trước khi bàn giao', 'Theo dõi các đơn phát sinh và cập nhật tình trạng', 'Tập hợp xác nhận giao hàng và chuyển cho người phụ trách'] },
  { words: ['mo ca', 'dong ca', 'ban giao ca', 'quay', 'cua hang'], steps: ['Kiểm tra nhân sự, thiết bị và khu vực phụ trách', 'Đối chiếu các hạng mục với checklist bàn giao ca', 'Ghi nhận các việc chưa xử lý và người phụ trách', 'Bàn giao biên bản và thông tin phát sinh cho ca tiếp theo'] },
  { words: ['bao cao', 'doanh thu', 'kpi', 'thong ke', 'doi soat'], steps: ['Xác định kỳ báo cáo, nguồn dữ liệu và chỉ tiêu', 'Thu thập số liệu và kiểm tra các chênh lệch', 'Tổng hợp kết quả và ghi chú các nguyên nhân chính', 'Gửi báo cáo kèm dữ liệu đối chiếu để nghiệm thu'] },
  { words: ['dao tao', 'huong dan', 'onboarding', 'tap huan'], steps: ['Xác định nội dung và danh sách người tham gia', 'Chuẩn bị tài liệu, tình huống và lịch hướng dẫn', 'Tổ chức buổi hướng dẫn và ghi nhận câu hỏi', 'Đánh giá kết quả và bàn giao tài liệu cho người phụ trách'] },
  { words: ['bao tri', 'sua chua', 'thiet bi', 'bao duong'], steps: ['Kiểm tra thiết bị và ghi nhận hiện trạng', 'Xác nhận phạm vi, thời điểm và vật tư cần dùng', 'Thực hiện bảo trì và kiểm tra sau xử lý', 'Lưu biên bản và bàn giao thiết bị'] },
]
const generalChecklist = ['Xác nhận đầu ra, phạm vi và tiêu chí nghiệm thu', 'Chuẩn bị dữ liệu, tài liệu và nguồn lực cần thiết', 'Thực hiện công việc và ghi nhận phát sinh', 'Kiểm tra kết quả và bàn giao để nghiệm thu']
const stopWords = new Set(['cua', 'cho', 'theo', 'viec', 'quy', 'trinh', 'mot', 'cac', 'voi', 'ban', 'tai'])
const tokens = text => new Set(normalize(text).match(/[a-z0-9]+/g)?.filter(word => word.length > 2 && !stopWords.has(word)) || [])

export function suggestChecklist(title = '', description = '', templates = []) {
  const query = normalize(title + ' ' + description)
  const queryTokens = tokens(query)
  const template = templates.filter(item => item.checklist?.length).map(item => {
    const name = normalize(item.name)
    const words = [...tokens(name)]
    const common = words.filter(word => queryTokens.has(word)).length
    return { item, score: name.length > 5 && query.includes(name) ? 100 : common >= 2 ? common / words.length : 0 }
  }).sort((left, right) => right.score - left.score)[0]
  if (template?.score >= .6) return template.item.checklist.slice(0, 8)
  const rule = checklistRules.map(item => ({ item, score: item.words.filter(word => query.includes(word)).length }))
    .sort((left, right) => right.score - left.score)[0]
  return [...(rule?.score ? rule.item.steps : generalChecklist)]
}

function weeklyBounds(now) {
  const localMidday = new Date(dayKey(now) + 'T12:00:00Z')
  const from = Date.parse(localMidday) - ((localMidday.getUTCDay() + 6) % 7) * day
  return [dayKey(new Date(from)), dayKey(new Date(from + 6 * day))]
}

function reassignments(state, today) {
  const open = state.tasks.filter(task => task.status !== 'done')
  const workloads = new Map(state.people.map(person => [person.id, open.filter(task => task.assigneeId === person.id).length]))
  const suggestions = []
  const moves = open.filter(task => task.status === 'todo' && task.assigneeId && canManage(state, state.actor, task))
    .sort((left, right) => (Date.parse(left.dueAt) || Infinity) - (Date.parse(right.dueAt) || Infinity) || left.title.localeCompare(right.title, 'vi'))
  for (const task of moves) {
    const current = state.people.find(person => person.id === task.assigneeId)
    if (!current?.capacity || workloads.get(current.id) <= current.capacity) continue
    const candidates = state.people.filter(person => person.id !== current.id && person.departmentId === task.departmentId &&
      person.role !== 'admin' && person.capacity > workloads.get(person.id) &&
      !(person.leaveFrom && person.leaveTo && String(person.leaveFrom).slice(0, 10) <= today && String(person.leaveTo).slice(0, 10) >= today))
    const selected = candidates.sort((left, right) => workloads.get(left.id) / left.capacity - workloads.get(right.id) / right.capacity || left.name.localeCompare(right.name,'vi'))[0]
    if (!selected) continue
    suggestions.push({ task, current, selected })
    workloads.set(current.id, workloads.get(current.id) - 1)
    workloads.set(selected.id, workloads.get(selected.id) + 1)
    if (suggestions.length === 3) break
  }
  return suggestions
}

export function weeklyPanel(state, now = new Date()) {
  const today = dayKey(now)
  const [monday, sunday] = weeklyBounds(now)
  const finished = state.tasks.filter(task => task.status === 'done' && task.completedAt &&
    dayKey(task.completedAt) >= monday && dayKey(task.completedAt) <= sunday && Date.parse(task.completedAt) <= Number(now))
  const open = state.tasks.filter(task => task.status !== 'done')
  const blocked = open.filter(task => task.status === 'review' || (task.dueAt && Date.parse(task.dueAt) < Number(now)))
  const soon = open.filter(task => task.dueAt && Date.parse(task.dueAt) >= Number(now) && Date.parse(task.dueAt) <= Number(now) + 2 * day)
  const suggestions = reassignments(state, today)
  const groups = [[finished,'Đã hoàn thành','green'],[blocked,'Chờ duyệt hoặc quá hạn','red'],[soon,'Đến hạn trong 48 giờ','blue']]
  return '<section class="panel report-panel"><header class="panel-heading"><div><h2>Tóm tắt tuần này</h2><p>Hoàn thành trong tuần và các công việc cần xử lý hiện tại</p></div></header><div class="panel-body">' +
    groups.map(([tasks, title, tone]) => '<details class="detail-section"><summary><span class="badge ' + tone + '">' + tasks.length + '</span> ' + title +
      '</summary>' + (tasks.length ? '<ul>' + tasks.slice(0, 5).map(task => '<li><button type="button" class="text-button" data-task="' + esc(task.id) + '">' + esc(task.title) + '</button></li>').join('') + '</ul>' +
        (tasks.length > 5 ? '<p class="muted">Còn ' + (tasks.length - 5) + ' công việc trong nhóm này.</p>' : '') : '<p class="muted">Chưa có công việc.</p>') + '</details>').join('') +
    (state.actor.role === 'employee' ? '' : '<section class="detail-section"><h3>Gợi ý điều phối theo tải công việc</h3>' +
      (suggestions.length ? '<ul>' + suggestions.map(({ task, current, selected }) => '<li><button type="button" class="text-button" data-task="' + esc(task.id) + '">' + esc(task.title) + '</button>: chuyển từ ' + esc(current.name) + ' sang ' + esc(selected.name) + '.</li>').join('') + '</ul>' : '<p class="muted">Chưa có việc chưa bắt đầu phù hợp để chuyển giao trong cùng phòng ban.</p>') +
      '</section>') + '</div></section>'
}
