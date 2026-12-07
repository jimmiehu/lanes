import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { build as bundle } from 'esbuild'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

/**
 * The commit this bundle was built from, baked in at build time.
 *
 * "Is the app actually running my change?" has been the wrong answer three
 * times now, and every time it cost a round trip to find out. An app that can
 * be asked its own build settles it in a glance.
 */
const BUILD = (() => {
  try {
    const sha = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
    const dirty = execSync('git status --porcelain', { encoding: 'utf8' }).trim() ? '+' : ''
    return sha + dirty
  } catch {
    return 'local'
  }
})()

/** The version a release carries: package.json's, shown beside the build in Settings. */
const VERSION: string = JSON.parse(readFileSync(resolve('package.json'), 'utf8')).version

/**
 * The agent an artifact's page is served with (src/renderer/src/artifact/
 * agent.ts): a script for the page, written in TypeScript beside the window's
 * own code, so it is checked against the DOM with the rest of it — and served
 * by main, as one file. Main imports it as `…/agent.ts?agent`; this bundles it
 * and the shared modules it uses into a single script, handed to main as a
 * string. Nothing is fetched, at build time or after.
 */
const agentScript = {
  name: 'lanes-agent',
  resolveId(id: string, importer?: string): string | null {
    if (!id.endsWith('?agent')) return null
    return `${resolve(dirname(importer ?? ''), id.slice(0, -'?agent'.length))}?agent`
  },
  async load(this: { addWatchFile: (file: string) => void }, id: string): Promise<string | null> {
    if (!id.endsWith('?agent')) return null
    const out = await bundle({
      entryPoints: [id.slice(0, -'?agent'.length)],
      bundle: true,
      format: 'iife',
      target: 'chrome120',
      write: false,
      metafile: true,
      logLevel: 'error'
    })
    for (const input of Object.keys(out.metafile.inputs)) this.addWatchFile(resolve(input))
    return `export default ${JSON.stringify(out.outputFiles[0].text)}`
  }
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin(), agentScript],
    // Main asks it too: whether an update is newer than the app (update.ts).
    define: { __BUILD__: JSON.stringify(BUILD) },
    build: { rollupOptions: { input: { index: resolve('src/main/index.ts') } } }
  },
  /*
   * CommonJS, because the windows are sandboxed and a sandboxed preload is not
   * an ES module: it is one script, run with a `require` that knows electron and
   * little else. That is all this preload needs — `contextBridge` and
   * `ipcRenderer`; everything else it names is a type, gone by the time it runs.
   */
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: { index: resolve('src/preload/index.ts') },
        output: { format: 'cjs', entryFileNames: '[name].cjs' }
      }
    }
  },
  renderer: {
    root: 'src/renderer',
    define: { __BUILD__: JSON.stringify(BUILD), __VERSION__: JSON.stringify(VERSION) },
    resolve: {
      alias: {
        '@': resolve('src/renderer/src'),
        '@shared': resolve('src/shared')
      }
    },
    build: { rollupOptions: { input: { index: resolve('src/renderer/index.html') } } },
    plugins: [react()]
  }
})
