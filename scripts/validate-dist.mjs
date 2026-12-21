import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const distDir = path.join(rootDir, 'dist')
const srcDir = path.join(rootDir, 'src')

// 1. Validate dist/ contains ONLY index.html and assets/
if (!fs.existsSync(distDir)) {
  throw new Error('dist/ directory does not exist. Run npm run build first.')
}
const entries = fs.readdirSync(distDir).sort()
const expected = ['assets', 'index.html']
if (JSON.stringify(entries) !== JSON.stringify(expected)) {
  throw new Error(`Invalid dist/ contents: expected ${expected.join(', ')}, got ${entries.join(', ')}`)
}
console.log('✓ dist/ structure check passed:', entries)

// The page declares the theme's icon (see vite.config.ts), read here the way the
// hub reads it before swapping in an admin favicon: one whole tag, still marked.
const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8')
const iconTags = (indexHtml.match(/<link\b[^>]*>/gi) || []).filter((tag) => /\srel\s*=\s*["'](?:shortcut )?icon["']/i.test(tag))
if (iconTags.length !== 1 || !/\sdata-glyphscape-icon="1"/.test(iconTags[0]) || !/\shref="data:image\/svg\+xml,/.test(iconTags[0])) {
  throw new Error(`index.html must declare one marked theme icon, found: ${iconTags.join(' ') || 'none'}`)
}
console.log('✓ default icon check passed')

// 2. Scan src/ to enforce endpoint whitelist and forbid REST polling
const ALLOWED_ENDPOINTS = new Set([
  '/api/config',
  '/api/servers',
  '/api/proxies/public',
  '/api/server',
  '/api/history/all',
  '/api/ws',
  '/api/theme_options'
])

const FORBIDDEN_PATTERNS = ['/admin/api', '/updateDatabase', '/clearHistory', '/api/rpc2', 'save_settings', '/api/me', '/api/nodes', '/api/themes/']

function walk(dir) {
  const files = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'vendor') continue
      files.push(...walk(full))
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name) && !/\.test\.(ts|tsx|js|jsx)$/.test(entry.name)) {
      files.push(full)
    }
  }
  return files
}

const foundEndpoints = new Set()
for (const file of walk(srcDir)) {
  const content = fs.readFileSync(file, 'utf8')
  const rel = path.relative(rootDir, file)
  for (const forbidden of FORBIDDEN_PATTERNS) {
    if (content.includes(forbidden)) {
      throw new Error(`Forbidden pattern "${forbidden}" found in ${rel}`)
    }
  }
  if (content.includes('setInterval') && !rel.endsWith('cfsmWs.ts')) {
    throw new Error(`Forbidden setInterval found outside WS render throttle in ${rel}`)
  }
  const matches = content.match(/\/api\/[a-zA-Z0-9_/-]+/g) || []
  for (const m of matches) {
    if (!ALLOWED_ENDPOINTS.has(m)) {
      throw new Error(`Disallowed endpoint "${m}" found in ${rel}`)
    }
    foundEndpoints.add(m)
  }
}

console.log('✓ Allowed endpoints check passed:', Array.from(foundEndpoints).sort())
