import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))
const scope = '.cc-print-tools'

export default defineConfig({
  base: './',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  plugins: [vue(), {
    name: 'print-tools-licenses',
    generateBundle(_options, output) {
      const dirs = new Set<string>()
      for (const entry of Object.values(output)) {
        if (entry.type !== 'chunk') continue
        for (const id of Object.keys(entry.modules)) {
          const normalized = id.replaceAll('\\', '/')
          const roots = [...normalized.matchAll(/\/node_modules\/((?:@[^/]+\/)?[^/]+)/g)]
          const match = roots.at(-1)
          if (!match || !id.startsWith(root.replaceAll('\\', '/')) && !normalized.startsWith(root.replaceAll('\\', '/'))) continue
          dirs.add(normalized.slice(0, match.index! + match[0].length))
        }
      }
      const notice = ['Print Tools 1.5.1 — ztoooooo', fs.readFileSync(path.join(root, 'LICENSE'), 'utf8')]
      for (const directory of [...dirs].sort()) {
        const pkg = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'))
        const files = fs.readdirSync(directory, { withFileTypes: true })
          .filter(entry => entry.isFile() && /^(?:licen[cs]e|notice|copying)(?:[._-]|$)/i.test(entry.name))
        notice.push('---- ' + pkg.name + '@' + pkg.version + ' (' + pkg.license + ') ----')
        const author = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name
        if (author) notice.push(author)
        for (const entry of files) notice.push(fs.readFileSync(path.join(directory, entry.name), 'utf8'))
        if (!files.length) {
          if (pkg.license !== 'MIT') throw new Error('Missing bundled license file: ' + pkg.name)
          notice.push(fs.readFileSync(path.join(root, 'LICENSE'), 'utf8').replace('Copyright (c) 2026 ztoooooo', author ? 'Copyright (c) ' + author : 'Copyright (c) the ' + pkg.name + ' contributors'))
        }
      }
      this.emitFile({ type: 'asset', fileName: 'third-party-notices.txt', source: notice.join('\n\n') + '\n' })
    },
  }],
  resolve: { alias: { '@': path.join(root, 'src') } },
  css: {
    postcss: {
      plugins: [{
        postcssPlugin: 'scope-print-tool',
        OnceExit(css) {
          css.walkAtRules('page', rule => { rule.remove() })
          css.walkRules(rule => {
            if (rule.parent?.type === 'atrule' && rule.parent.name.endsWith('keyframes')) return
            rule.selectors = rule.selectors.map(selector => {
              const text = selector.trim()
              if (/^(?:html|body|:root|#app)(?![-\w])/.test(text))
                return text.replace(/^(?:html|body|:root|#app)(?:\s+body)?(?![-\w])/, scope)
              return ':where(' + scope + ') ' + text
            })
          })
        },
      }],
    },
  },
  build: {
    outDir: path.resolve(root, '../../ui/tools/printtools/bundle'),
    emptyOutDir: true,
    cssCodeSplit: false,
    modulePreload: false,
    assetsInlineLimit: 0,
    target: 'es2022',
    lib: {
      entry: path.join(root, 'src/main.ts'),
      formats: ['es'],
      fileName: () => 'print-tools.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: false,
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: asset => asset.name?.endsWith('.css') ? 'print-tools.css' : 'assets/[name]-[hash][extname]',
      },
    },
  },
});
