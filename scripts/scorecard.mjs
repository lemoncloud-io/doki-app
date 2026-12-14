#!/usr/bin/env node
// 팀 목표 점수표 — node scripts/scorecard.mjs [--only <축>]…
// 축마다 "<축> gaps=<n>" 한 줄, 마지막에 gaps=<합>. 측정이 끝나면 gaps 와 무관하게 exit 0.
// ui-hangul-ignore: 개발자 측정 스크립트
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const CLAIMS_PATH = join(ROOT, 'scripts/scorecard/claims.json')
const AXES = ['checks', 'core-flow', 'readme-claims', 'scale', 'table-stakes']

const TABLE_STAKES = [
  '빠른 문서 열기',
  '문서 안 찾기',
  '이름 바꾸면 링크도 고침',
  '오늘 노트 바로 열기',
  '페이지 내보내기/인쇄',
  '제목 개요로 이동',
  '지운 파일 복구',
  '태그 목록',
  '백링크',
  '문서 기록·복원'
]

const SCALE_SLOTS = [
  {
    id: 'search/list_docs.n1000.cold_ms',
    budgetKey: 'search.list_docs.n1000.cold_ms',
    kind: 'search',
    field: 'listCold'
  },
  {
    id: 'search/search_docs.n1000.median_ms',
    budgetKey: 'search.search_docs.n1000.median_ms',
    kind: 'search',
    field: 'searchMedian'
  },
  {
    id: 'graph/idle_frame_median_ms',
    budgetKey: 'graph.idle_frame_median_ms',
    kind: 'graph',
    metric: 'idle frame median (ms)'
  },
  {
    id: 'graph/idle_draw_calls_points_links',
    budgetKey: 'graph.idle_draw_calls_points_links',
    kind: 'graph',
    metric: 'idle draw calls (points+links)'
  }
]

const state = {
  tmp: mkdtempSync(join(tmpdir(), 'doki-scorecard-')),
  vitestJson: null,
  vitestIndex: null,
  e2eIndex: null,
  e2eRan: false,
  searchBench: null,
  graphValues: null,
  budgets: null
}

const CHECKS = [
  { id: 'pnpm lint', run: () => runCmd(['pnpm', 'lint']) },
  { id: 'pnpm typecheck', run: () => runCmd(['pnpm', 'typecheck']) },
  {
    id: 'pnpm test',
    run: () => {
      const out = join(state.tmp, 'vitest.json')
      const r = runCmd(['pnpm', 'exec', 'vitest', 'run', '--reporter=json', '--outputFile', out])
      state.vitestJson = out
      state.vitestIndex = null
      return r
    }
  },
  { id: 'pnpm build:web', run: () => runCmd(['pnpm', 'build:web']) },
  { id: 'pnpm check:entry', run: () => runCmd(['pnpm', 'check:entry']) },
  { id: 'pnpm check:bindings', run: () => runCmd(['pnpm', 'check:bindings']) },
  { id: 'cargo fmt', run: () => runCmd(['cargo', 'fmt', '--all', '--check']) },
  {
    id: 'cargo clippy',
    run: () => runCmd(['cargo', 'clippy', '--workspace', '--all-targets', '--', '-D', 'warnings'])
  }
]

const args = process.argv.slice(2)
const only = []
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--only') {
    const v = args[++i]
    if (!v) die('--only 뒤에 축 이름이 필요합니다')
    if (!AXES.includes(v)) die('알 수 없는 축: ' + v)
    only.push(v)
  } else {
    die('알 수 없는 인자: ' + args[i])
  }
}
const selected = only.length > 0 ? only : AXES
const claims = JSON.parse(readFileSync(CLAIMS_PATH, 'utf8'))

function die(msg) {
  console.error(msg)
  cleanup()
  process.exit(1)
}

function cleanup() {
  try {
    rmSync(state.tmp, { recursive: true, force: true })
  } catch {
    /* ignore */
  }
  spawnSync(
    'bash',
    [
      '-lc',
      "pgrep -fl e2e-web/vite.config.ts | awk '{print $1}' | while read p; do kill $p 2>/dev/null; done; true"
    ],
    {
      stdio: 'ignore'
    }
  )
}

function runCmd(cmd, opts = {}) {
  const r = spawnSync(cmd[0], cmd.slice(1), {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, ...(opts.env || {}) },
    timeout: opts.timeout ?? 0,
    maxBuffer: 32 * 1024 * 1024
  })
  return {
    ok: r.status === 0,
    status: r.status,
    stdout: r.stdout ?? '',
    stderr: r.stderr ?? '',
    error: r.error
  }
}

function printAxis(axis, gaps) {
  for (const g of gaps) console.log('  - ' + axis + '/' + g.slot + ': ' + g.reason)
  console.log(axis + ' gaps=' + gaps.length)
  return gaps.length
}

function parseTestId(id) {
  if (id.startsWith('e2e:')) {
    const rest = id.slice(4)
    const i = rest.indexOf('::')
    if (i < 0) return null
    return { kind: 'e2e', file: rest.slice(0, i), title: rest.slice(i + 2) }
  }
  if (id.startsWith('vitest:')) {
    const rest = id.slice(7)
    const i = rest.indexOf('::')
    if (i < 0) return null
    return { kind: 'vitest', file: rest.slice(0, i), title: rest.slice(i + 2) }
  }
  if (id.startsWith('cargo:')) {
    const rest = id.slice(6)
    const i = rest.indexOf('::')
    if (i < 0) return null
    const left = rest.slice(0, i)
    const title = rest.slice(i + 2)
    const j = left.indexOf(':')
    if (j < 0) return null
    return { kind: 'cargo', package: left.slice(0, j), target: left.slice(j + 1), path: title }
  }
  return null
}

function loadVitestIndex() {
  if (state.vitestIndex) return state.vitestIndex
  const index = new Map()
  const path = state.vitestJson
  if (!path || !existsSync(path)) {
    state.vitestIndex = index
    return index
  }
  let data
  try {
    data = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    state.vitestIndex = index
    return index
  }
  for (const suite of data.testResults ?? []) {
    const file = relative(ROOT, suite.name).split('\\').join('/')
    for (const t of suite.assertionResults ?? []) {
      const title = t.title ?? t.fullName ?? ''
      const pass = t.status === 'passed'
      index.set(file + '::' + title, pass)
      if (t.fullName && t.title && t.fullName !== t.title) {
        index.set(file + '::' + t.fullName, pass)
      }
    }
  }
  state.vitestIndex = index
  return index
}

function ensureVitest() {
  if (state.vitestJson && existsSync(state.vitestJson)) return
  const out = join(state.tmp, 'vitest.json')
  runCmd(['pnpm', 'exec', 'vitest', 'run', '--reporter=json', '--outputFile', out])
  state.vitestJson = out
  state.vitestIndex = null
}

function collectE2eFiles(ids) {
  const files = new Set()
  for (const id of ids) {
    const p = parseTestId(id)
    if (p && p.kind === 'e2e') files.add(join('e2e-web/specs', p.file))
  }
  return [...files]
}

function ensureE2e(ids) {
  const wanted = collectE2eFiles(ids)
  state.e2eFiles = state.e2eFiles || new Set()
  const missing = wanted.filter((f) => !state.e2eFiles.has(f))
  if (state.e2eRan && missing.length === 0) return
  const files = [...new Set([...state.e2eFiles, ...wanted])]
  for (const f of files) state.e2eFiles.add(f)
  state.e2eRan = true
  if (files.length === 0) {
    state.e2eIndex = new Map()
    return
  }
  const r = runCmd([
    'pnpm',
    'exec',
    'playwright',
    'test',
    '-c',
    'playwright.web.config.ts',
    '--reporter=json',
    ...files
  ])
  let data = null
  const text = (r.stdout || '').trim()
  const startJson = text.indexOf('{')
  if (startJson >= 0) {
    try {
      data = JSON.parse(text.slice(startJson))
    } catch {
      data = null
    }
  }
  const index = new Map()
  const walk = (suite, fileHint) => {
    const file = suite.file ? relative(ROOT, suite.file).split('\\').join('/') : fileHint
    for (const spec of suite.specs ?? []) {
      const title = spec.title
      const results = (spec.tests ?? []).flatMap((t) => t.results ?? [])
      const failed = results.some((res) => res.status === 'failed' || res.status === 'timedOut')
      const passed = results.some((res) => res.status === 'passed')
      const ok = !failed && (passed || spec.ok === true)
      const base =
        file && file.startsWith('e2e-web/specs/') ? file.slice('e2e-web/specs/'.length) : file
      if (base && title) index.set(base + '::' + title, Boolean(ok))
    }
    for (const child of suite.suites ?? []) walk(child, file)
  }
  if (data) walk(data)
  state.e2eIndex = index
}

function resolveId(id) {
  const p = parseTestId(id)
  if (!p) return { ok: false, reason: '잘못된 테스트 id: ' + id }
  if (p.kind === 'vitest') {
    ensureVitest()
    const index = loadVitestIndex()
    const key = p.file + '::' + p.title
    if (!index.has(key)) {
      if (!existsSync(join(ROOT, p.file))) return { ok: false, reason: '테스트 없음: ' + id }
      return { ok: false, reason: '테스트 없음(결과 없음): ' + id }
    }
    if (!index.get(key)) return { ok: false, reason: '빨강: ' + id }
    return { ok: true }
  }
  if (p.kind === 'e2e') {
    const index = state.e2eIndex ?? new Map()
    const key = p.file + '::' + p.title
    if (!index.has(key)) {
      const path = join(ROOT, 'e2e-web/specs', p.file)
      if (!existsSync(path)) return { ok: false, reason: '테스트 없음: ' + id }
      const src = readFileSync(path, 'utf8')
      if (!src.includes(p.title)) return { ok: false, reason: '테스트 없음: ' + id }
      return { ok: false, reason: '결과 없음(실행 실패·미실행): ' + id }
    }
    if (!index.get(key)) return { ok: false, reason: '빨강: ' + id }
    return { ok: true }
  }
  if (p.kind === 'cargo') {
    const r = runCmd([
      'cargo',
      'test',
      '-p',
      p.package,
      '--test',
      p.target,
      p.path,
      '--',
      '--exact',
      '--nocapture'
    ])
    if (!r.ok) {
      const text = r.stdout + '\n' + r.stderr
      if (/no tests to run|0 passed|not found|didn't match/i.test(text)) {
        return { ok: false, reason: '테스트 없음: ' + id }
      }
      return { ok: false, reason: '빨강: ' + id }
    }
    return { ok: true }
  }
  return { ok: false, reason: '알 수 없는 id: ' + id }
}

function evaluateMappedSlot(slot, ids) {
  if (!ids || ids.length === 0) return { slot, reason: '매핑 없음' }
  for (const id of ids) {
    const r = resolveId(id)
    if (!r.ok) return { slot, reason: r.reason }
  }
  return null
}

function readmeBullets() {
  const md = readFileSync(join(ROOT, 'README.md'), 'utf8')
  const lines = md.split('\n')
  let inFeatures = false
  const bullets = []
  for (const line of lines) {
    if (/^## Features\s*$/.test(line)) {
      inFeatures = true
      continue
    }
    if (inFeatures && /^## \S/.test(line)) break
    if (!inFeatures) continue
    const m = line.match(/^-\s+(.*)$/)
    if (m) bullets.push(m[1])
  }
  return bullets
}

function loadBudgets() {
  if (state.budgets) return state.budgets
  const budgets = new Map()
  const dir = join(ROOT, 'docs/perf')
  if (!existsSync(dir)) {
    state.budgets = budgets
    return budgets
  }
  const fence = String.fromCharCode(96, 96, 96) + 'scorecard-budget'
  const fenceEnd = String.fromCharCode(96, 96, 96)
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.md')) continue
    const text = readFileSync(join(dir, name), 'utf8')
    let start = 0
    while (true) {
      const i = text.indexOf(fence, start)
      if (i < 0) break
      const nl = text.indexOf('\n', i)
      if (nl < 0) break
      const j = text.indexOf('\n' + fenceEnd, nl)
      if (j < 0) break
      const body = text.slice(nl + 1, j)
      for (const raw of body.split('\n')) {
        const line = raw.trim()
        if (!line || line.startsWith('#')) continue
        const c = line.indexOf(':')
        if (c < 0) continue
        const key = line.slice(0, c).trim()
        const val = line.slice(c + 1).trim()
        if (val === '') continue
        const num = Number(val)
        if (!Number.isFinite(num)) continue
        budgets.set(key, num)
      }
      start = j + 1
    }
  }
  state.budgets = budgets
  return budgets
}

function ensureSearchBench() {
  if (state.searchBench) return state.searchBench
  const r = runCmd(['cargo', 'run', '--release', '-p', 'doki-wiki', '--example', 'search_bench'], {
    timeout: 600000
  })
  const out = r.stdout + '\n' + r.stderr
  const parsed = {}
  const list = out.match(/list_docs n=1000 cold_ms=([0-9.]+)/)
  if (list) parsed.listCold = Number(list[1])
  const search = out.match(/search_docs n=1000 median_ms=([0-9.]+)/)
  if (search) parsed.searchMedian = Number(search[1])
  state.searchBench = parsed
  return parsed
}

function ensureGraphValues() {
  if (state.graphValues) return state.graphValues
  const dir = process.env.DOKI_GRAPH_PERF_OUT || '/tmp/doki-graph-perf'
  if (!existsSync(dir) || readdirSync(dir).length === 0) {
    state.graphValues = { missing: true }
    return state.graphValues
  }
  const r = runCmd(['node', 'scripts/graph-perf-report.mjs', '--dir', dir])
  const values = {}
  for (const line of (r.stdout || '').split('\n')) {
    const m = line.match(/^\|\s*(.+?)\s*\|\s*[^|]*\|\s*([^|]+?)\s*\|/)
    if (!m) continue
    const name = m[1].trim()
    const after = Number(m[2].trim())
    if (Number.isFinite(after)) values[name] = after
  }
  state.graphValues = values
  return values
}

function titleStartsWithTableStakes(title, slot) {
  const prefix = 'table-stakes: ' + slot
  return typeof title === 'string' && title.startsWith(prefix)
}

function cargoMetaFromRel(rel) {
  const norm = rel.split('\\').join('/')
  const mPkg = norm.match(/^crates\/([^/]+)\//)
  const packageName = mPkg ? mPkg[1] : norm.startsWith('src-tauri/') ? 'doki' : null
  if (!packageName) return null
  const integ = norm.match(/^(?:crates\/[^/]+|src-tauri)\/tests\/([^/]+)\.rs$/)
  if (integ) return { package: packageName, kind: 'integration', target: integ[1] }
  if (/\/(?:src|tests)\//.test(norm) && norm.endsWith('.rs')) {
    return { package: packageName, kind: 'lib', target: null }
  }
  return null
}

function parseCargoTableStakes(text, slot) {
  const needle = '/// table-stakes: ' + slot
  const hits = []
  let from = 0
  while (true) {
    const i = text.indexOf(needle, from)
    if (i < 0) break
    const afterNeedle = text.slice(i + needle.length)
    const lineRest = afterNeedle.split(/\r?\n/, 1)[0]
    if (lineRest.trim() !== '') {
      from = i + needle.length
      continue
    }
    const tail = text.slice(i + needle.length)
    const tm = tail.match(
      /\n\s*#\[(?:[\w:]+::)*test[^\]]*\][\s\S]{0,200}?\bfn\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/
    )
    if (tm) hits.push(tm[1])
    from = i + needle.length
  }
  return hits
}

function findTableStakesHits() {
  const found = new Map()
  for (const slot of TABLE_STAKES) found.set(slot, [])
  const roots = [
    join(ROOT, 'src'),
    join(ROOT, 'e2e-web/specs'),
    join(ROOT, 'crates'),
    join(ROOT, 'src-tauri')
  ]
  const walk = (dir) => {
    if (!existsSync(dir)) return
    let ents
    try {
      ents = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const ent of ents) {
      if (ent.name === 'node_modules' || ent.name === 'target' || ent.name === 'dist') continue
      const p = join(dir, ent.name)
      if (ent.isDirectory()) {
        walk(p)
        continue
      }
      if (!/\.(ts|tsx|rs|js|mjs)$/.test(ent.name)) continue
      let src
      try {
        src = readFileSync(p, 'utf8')
      } catch {
        continue
      }
      const rel = relative(ROOT, p).split('\\').join('/')
      for (const slot of TABLE_STAKES) {
        const list = found.get(slot)
        const label = 'table-stakes: ' + slot
        if (rel.endsWith('.rs')) {
          const fns = parseCargoTableStakes(src, slot)
          const meta = cargoMetaFromRel(rel)
          if (!meta) continue
          for (const fn of fns) {
            list.push({
              kind: 'cargo',
              file: rel,
              package: meta.package,
              target: meta.target,
              testKind: meta.kind,
              fn
            })
          }
          continue
        }
        if (!src.includes(label)) continue
        // vitest·e2e 제목이 label 로 시작하는지 — 문자열 리터럴 안에 있을 때만
        if (!(src.includes("'" + label) || src.includes('"' + label) || src.includes('`' + label)))
          continue
        if (rel.startsWith('e2e-web/specs/') && rel.endsWith('.spec.ts')) {
          list.push({ kind: 'e2e', file: rel, label })
        } else if (/\.test\.(ts|tsx|js|mjs)$/.test(rel) || /\.dom\.test\.(ts|tsx)$/.test(rel)) {
          list.push({ kind: 'vitest', file: rel, label })
        }
      }
    }
  }
  for (const r of roots) walk(r)
  return found
}

function runCargoTableStake(hit) {
  const args = ['cargo', 'test', '-p', hit.package]
  if (hit.testKind === 'integration' && hit.target) {
    args.push('--test', hit.target)
  }
  args.push(hit.fn, '--', '--exact', '--nocapture')
  const r = runCmd(args, { timeout: 600000 })
  if (r.ok) return { ok: true }
  const out = (r.stdout || '') + '\n' + (r.stderr || '')
  if (/no tests to run|0 passed|not found|didn't match/i.test(out)) {
    return {
      ok: false,
      reason: '테스트 없음: cargo:' + hit.package + ':' + (hit.target || 'lib') + '::' + hit.fn
    }
  }
  return {
    ok: false,
    reason: '빨강: cargo:' + hit.package + ':' + (hit.target || 'lib') + '::' + hit.fn
  }
}

function axisChecks() {
  const gaps = []
  for (const c of CHECKS) {
    const r = c.run()
    if (!r.ok) {
      gaps.push({
        slot: c.id,
        reason: r.error ? String(r.error.message || r.error) : '실패'
      })
    }
  }
  return gaps
}

function axisCoreFlow() {
  const map = claims.coreFlow || {}
  const steps = [
    '자료 넣기',
    '위키화',
    '페이지별 승인',
    '전부 승인',
    '거절하면 되돌림',
    '채팅 질문',
    '검색',
    '그래프',
    '점검'
  ]
  const allIds = steps.flatMap((s) => map[s] || [])
  ensureE2e(allIds)
  if (allIds.some((id) => id.startsWith('vitest:'))) ensureVitest()
  const gaps = []
  for (const step of steps) {
    const miss = evaluateMappedSlot(step, map[step])
    if (miss) gaps.push(miss)
  }
  return gaps
}

function axisReadmeClaims() {
  const map = claims.readme || {}
  const bullets = readmeBullets()
  const allIds = bullets.flatMap((b) => map[b] || [])
  ensureE2e(allIds)
  if (allIds.some((id) => id.startsWith('vitest:'))) ensureVitest()
  const gaps = []
  const seen = new Set(bullets)
  for (const b of bullets) {
    const miss = evaluateMappedSlot(b, map[b])
    if (miss) gaps.push(miss)
  }
  for (const key of Object.keys(map)) {
    if (!seen.has(key)) gaps.push({ slot: key, reason: 'README Features 에 없는 낡은 키' })
  }
  return gaps
}

function axisScale() {
  const budgets = loadBudgets()
  const gaps = []
  let needSearch = false
  let needGraph = false
  for (const s of SCALE_SLOTS) {
    if (!budgets.has(s.budgetKey)) {
      gaps.push({ slot: s.id, reason: '예산 없음' })
      continue
    }
    if (s.kind === 'search') needSearch = true
    if (s.kind === 'graph') needGraph = true
  }
  const search = needSearch ? ensureSearchBench() : null
  const graph = needGraph ? ensureGraphValues() : null
  for (const s of SCALE_SLOTS) {
    if (!budgets.has(s.budgetKey)) continue
    const budget = budgets.get(s.budgetKey)
    if (s.kind === 'search') {
      const value = search[s.field]
      if (value == null || !Number.isFinite(value)) {
        gaps.push({ slot: s.id, reason: '측정 결과 없음' })
      } else if (value > budget) {
        gaps.push({ slot: s.id, reason: '예산 초과 ' + value + ' > ' + budget })
      }
    } else if (s.kind === 'graph') {
      if (graph && graph.missing) {
        gaps.push({ slot: s.id, reason: '실측 없음 — Tauri 창 필요' })
      } else {
        const value = graph[s.metric]
        if (value == null || !Number.isFinite(value)) {
          gaps.push({ slot: s.id, reason: '실측 없음 — Tauri 창 필요' })
        } else if (value > budget) {
          gaps.push({ slot: s.id, reason: '예산 초과 ' + value + ' > ' + budget })
        }
      }
    }
  }
  return gaps
}

function axisTableStakes() {
  const found = findTableStakesHits()
  const gaps = []
  for (const slot of TABLE_STAKES) {
    const hits = found.get(slot) || []
    if (hits.length === 0) {
      gaps.push({ slot, reason: '테스트 없음' })
      continue
    }
    let ok = false
    let reason = '빨강'
    const e2eFiles = [...new Set(hits.filter((h) => h.kind === 'e2e').map((h) => h.file))]
    if (e2eFiles.length) {
      ensureE2e(
        e2eFiles.map(
          (f) => 'e2e:' + f.slice('e2e-web/specs/'.length) + '::' + 'table-stakes: ' + slot
        )
      )
    }
    if (hits.some((h) => h.kind === 'vitest')) ensureVitest()
    for (const hit of hits) {
      if (hit.kind === 'e2e') {
        const index = state.e2eIndex ?? new Map()
        const base = hit.file.slice('e2e-web/specs/'.length)
        let saw = false
        for (const [k, pass] of index) {
          if (!k.startsWith(base + '::')) continue
          const title = k.slice(base.length + 2)
          if (!titleStartsWithTableStakes(title, slot)) continue
          saw = true
          if (pass) {
            ok = true
            break
          }
          reason = '빨강: e2e:' + base + '::' + title
        }
        if (ok) break
        if (!saw) reason = '결과 없음(실행 실패·미실행): e2e:' + base + '::' + hit.label
      } else if (hit.kind === 'vitest') {
        const index = loadVitestIndex()
        let saw = false
        for (const [k, pass] of index) {
          if (!k.startsWith(hit.file + '::')) continue
          const title = k.slice(hit.file.length + 2)
          if (!titleStartsWithTableStakes(title, slot)) continue
          saw = true
          if (pass) {
            ok = true
            break
          }
          reason = '빨강: ' + k
        }
        if (ok) break
        if (!saw) reason = '테스트 없음(결과 없음): ' + hit.file + '::' + hit.label
      } else if (hit.kind === 'cargo') {
        const r = runCargoTableStake(hit)
        if (r.ok) {
          ok = true
          break
        }
        reason = r.reason
      }
    }
    if (!ok) gaps.push({ slot, reason })
  }
  return gaps
}

const runners = {
  checks: axisChecks,
  'core-flow': axisCoreFlow,
  'readme-claims': axisReadmeClaims,
  scale: axisScale,
  'table-stakes': axisTableStakes
}

function allClaimIds() {
  const ids = []
  const cf = claims.coreFlow || {}
  for (const v of Object.values(cf)) ids.push(...(v || []))
  const rm = claims.readme || {}
  for (const v of Object.values(rm)) ids.push(...(v || []))
  return ids
}

let total = 0
try {
  // e2e·vitest 는 축을 넘기며 한 번씩만 — 필요한 id 를 먼저 모은다
  if (selected.some((a) => a === 'core-flow' || a === 'readme-claims')) {
    ensureE2e(allClaimIds())
  }
  for (const axis of AXES) {
    if (!selected.includes(axis)) continue
    total += printAxis(axis, runners[axis]())
  }
  console.log('gaps=' + total)
} finally {
  cleanup()
}
process.exit(0)
