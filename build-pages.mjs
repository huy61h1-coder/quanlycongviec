import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const source = join(root, 'dist')
const output = process.argv[2] ? resolve(process.argv[2]) : join(root, '.pages-build')
const assets = [
  'app.mjs', 'browser-demo.mjs', 'domain.mjs', 'extras.css', 'forms.mjs',
  'icon.svg', 'notify-sw.js', 'styles.css', 'ui.mjs', 'views.mjs', 'weekly.mjs',
]

mkdirSync(output, {recursive: true})
for (const name of assets) {
  const input = join(source, name)
  if (!name.endsWith('.mjs')) {
    copyFileSync(input, join(output, name))
    continue
  }
  const module = readFileSync(input, 'utf8').replace(/(\.\/[a-z-]+)\.mjs(?=['"])/g, '$1.js')
  writeFileSync(join(output, name.replace(/\.mjs$/, '.js')), module)
}

const html = readFileSync(join(source, 'index.html'), 'utf8')
if (!html.includes('<body>')) throw new Error('Không tìm thấy phần nội dung của trang.')
writeFileSync(join(output, 'index.html'), html.replace('<body>', '<body data-storage="browser">').replace('./app.mjs', './app.js'))
writeFileSync(join(output, '.nojekyll'), '')
console.log(`Bản GitHub Pages đã được tạo tại ${output}`)
