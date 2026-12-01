import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const dist = join(root, 'dist');
const textTypes = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.txt']);
const binaryTypes = new Set(['.png', '.jpg', '.jpeg', '.webp', '.ico', '.woff', '.woff2']);

function collectAssets(directory, prefix = '', files = {}) {
  for (const item of readdirSync(directory, { withFileTypes: true })) {
    if (item.name.startsWith('.') || (!prefix && item.name === 'server')) continue;
    const path = join(directory, item.name);
    const url = `${prefix}/${encodeURIComponent(item.name)}`;
    if (item.isDirectory()) collectAssets(path, url, files);
    if (!item.isFile()) continue;
    const type = extname(item.name).toLowerCase();
    if (textTypes.has(type)) files[url] = ['text', readFileSync(path, 'utf8')];
    if (binaryTypes.has(type)) files[url] = ['base64', readFileSync(path, 'base64')];
  }
  return files;
}

function scopeModule(source, name, exports, imports = '') {
  const code = source.replace(/^import [^\r\n]*;\r?\n/gm, '').replace(/^export (?=async |class |const |function |let )/gm, '');
  return `const ${name} = (() => {\n${imports}\n${code}\nreturn { ${exports.join(', ')} };\n})();\n`;
}

const assets = collectAssets(dist);
if (!assets['/index.html']) throw new Error('Missing dist/index.html');
const domain = scopeModule(readFileSync(join(dist, 'domain.mjs'), 'utf8'), 'domain', ['apply', 'seed', 'tick', 'view']);
const names = ['assetResponse', 'createService', 'emailKey', 'json', 'newAdmin', 'updateState'];
const service = scopeModule(readFileSync(join(root, 'service.mjs'), 'utf8'), 'service', names, 'const { apply, tick, view } = domain;');
const worker = scopeModule(readFileSync(join(root, 'worker.mjs'), 'utf8'), 'worker', ['createHostedWorker'],
  `const { seed } = domain;\nconst { ${names.join(', ')} } = service;`);
const source = [domain, service, worker, `export default worker.createHostedWorker(${JSON.stringify(assets)});`].join('\n');

const output = join(dist, 'server');
mkdirSync(output, { recursive: true });
writeFileSync(join(output, 'index.js'), source);
mkdirSync(join(dist, '.openai'), { recursive: true });
copyFileSync(join(root, '.openai', 'hosting.json'), join(dist, '.openai', 'hosting.json'));
console.log(`Worker ready with ${Object.keys(assets).length} assets.`);
