import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = dirname(dirname(fileURLToPath(import.meta.url)))
const outDir = join(rootDir, 'lib')
const pkg = JSON.parse(await readFile(join(rootDir, 'package.json'), 'utf8'))

await mkdir(outDir, { recursive: true })

// 1. Host bundle (Node ESM). Keep Node builtins, DSH packages, and the Azure Speech SDK external.
await build({
  entryPoints: [join(rootDir, 'src/host/index.ts')],
  outfile: join(outDir, 'index.js'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  sourcemap: false,
  minify: false,
  external: [
    'node:*',
    '@deepseek-ai/*',
    'microsoft-cognitiveservices-speech-sdk',
  ],
  logLevel: 'info',
})

// 2. Client bundle (DSH __ModuleLoader__ lazy-CJS factory).
//    Only shared baseline modules (`react`, `react/jsx-runtime`, `@deepseek-ai/cordis`) stay external.
//    Never require internal Harness UI packages such as `@deepseek-ai/dsh-client-ui-primitives`.
const clientResult = await build({
  entryPoints: [join(rootDir, 'src/client/index.tsx')],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'browser',
  target: 'es2022',
  jsx: 'automatic',
  sourcemap: false,
  minify: true,
  external: [
    'react',
    'react/jsx-runtime',
    '@deepseek-ai/cordis',
  ],
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  logLevel: 'info',
})

const cjsBody = clientResult.outputFiles[0].text
const wrappedClient = [
  `window.__ModuleLoader__.load({id:${JSON.stringify(pkg.name)},factory:(require)=>{`,
  `var module={exports:{}};var exports=module.exports;`,
  cjsBody,
  `return module.exports;`,
  `}});`,
  '',
].join('')

await writeFile(join(outDir, 'client.js'), wrappedClient, 'utf8')
console.log(`Built ${pkg.name} -> lib/index.js & lib/client.js`)
