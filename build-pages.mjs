import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const source = join(root, 'dist')
const output = process.argv[2] ? resolve(process.argv[2]) : join(root, '.pages-build')
const assets = [
  'app.mjs', 'browser-demo.mjs', 'domain.mjs', 'extras.css', 'forms.mjs',
  'icon.svg', 'notify-sw.js', 'styles.css', 'ui.mjs', 'views.mjs', 'weekly.mjs',
]

const readAsset = name => readFileSync(join(source, name), 'utf8').replaceAll('\r\n', '\n')
const html = readAsset('index.html')
if (!html.includes('<body>')) throw new Error('Không tìm thấy phần nội dung của trang.')
const assetContents = new Map(assets.map(name => [name, readAsset(name)]))
const hash = createHash('sha256').update(html)
for (const [name, contents] of assetContents) hash.update(name).update(contents)
const revision = hash.digest('hex').slice(0, 12)
const versioned = path => `${path}?v=${revision}`

mkdirSync(output, {recursive: true})
for (const [name, contents] of assetContents) {
  if (!name.endsWith('.mjs')) {
    writeFileSync(join(output, name), contents)
    continue
  }
  const module = contents
    .replace(/(\.\/[a-z-]+)\.mjs(?=['"])/g, (_, path) => versioned(`${path}.js`))
    .replaceAll('./icon.svg', versioned('./icon.svg'))
  writeFileSync(join(output, name.replace(/\.mjs$/, '.js')), module)
}

const index = html.replace('<body>', '<body data-storage="browser">')
  .replace('./app.mjs', versioned('./app.js'))
  .replace(/\.\/(icon\.svg|styles\.css|extras\.css)/g, versioned)
writeFileSync(join(output, 'index.html'), index)
writeFileSync(join(output, '.nojekyll'), '')
console.log(`Bản GitHub Pages đã được tạo tại ${output}`)
