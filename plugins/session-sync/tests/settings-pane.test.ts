import { expect, test } from 'claude-code/testing'

// 設定画面 (/session-sync-settings) の通しテスト。ccshare.py の代わりに process.run の答えを用意する

const STATE = {
  device: 'devA',
  always_shared: ['settings.json', 'CLAUDE.md'],
  items: [
    { name: 'plans', on: true, desc: 'プランモードのプラン' },
    { name: 'file-history', on: false, desc: '編集前のスナップショット' },
    { name: 'mcp', on: false, desc: 'MCP サーバの設定' },
  ],
  projects: [
    { key: 'example.com/me/demo', root: '/w/demo', linked: true, local: 2, mode: 'all', selected: 0, excluded: false, shared: 2, size: '1 KB', excluded_sessions: 1,
      devices: { devA: '/w/demo' }, pull: 'all', suggest: null },
    { key: 'example.com/me/local', root: '/w/local', linked: false, local: 2, mode: 'none', selected: 0, excluded: false, shared: 0, size: '0 B', excluded_sessions: 0 },
    { key: 'example.com/me/notes', root: null, linked: false, local: 0, mode: 'none', selected: 0, excluded: true, shared: 0, size: '0 B', excluded_sessions: 0 },
    { key: 'example.com/me/remote', root: null, linked: false, local: 0, mode: 'all', selected: 0, excluded: false, shared: 2, size: '2 KB', excluded_sessions: 0,
      devices: { 'win-pc': 'C:\\Users\\me\\Git\\remote' }, pull: null, suggest: '/Users/me/Git/remote', sections: ['事務所の仕事'] },
  ],
}
const SESSIONS: Record<string, unknown> = {
  'example.com/me/demo': {
    key: 'example.com/me/demo',
    root: '/w/demo',
    mode: 'all',
    total: 2,
    sessions: [
      { id: 's2-aaaaaaaa', title: '請求データの取り込み', last: '2026-12-02 10:00', local: true, shared: true, excluded: false, on: true, size: '1 KB' },
      { id: 's1-bbbbbbbb', title: '見積書の改修', last: '2026-12-01 10:00', local: true, shared: false, excluded: true, on: false, size: '2 KB' },
    ],
  },
  'example.com/me/remote': {
    key: 'example.com/me/remote',
    root: null,
    mode: 'all',
    pull: null,
    total: 2,
    sessions: [
      { id: 'r2-eeeeeeee', title: 'Windows で始めた会話 2', last: '2026-12-06 10:00', local: false, shared: true, excluded: false, on: true, pick: false, size: '1 KB', section: '事務所の仕事' },
      { id: 'r1-ffffffff', title: 'Windows で始めた会話 1', last: '2026-12-05 10:00', local: false, shared: true, excluded: false, on: true, pick: false, size: '1 KB' },
    ],
  },
  'example.com/me/local': {
    key: 'example.com/me/local',
    root: '/w/local',
    mode: 'none',
    total: 2,
    sessions: [
      { id: 'l2-cccccccc', title: 'まだ共有していない会話 2', last: '2026-12-04 10:00', local: true, shared: false, excluded: false, on: false, size: '1 KB' },
      { id: 'l1-dddddddd', title: 'まだ共有していない会話 1', last: '2026-12-03 10:00', local: true, shared: false, excluded: false, on: false, size: '1 KB' },
    ],
  },
}

// デスクトップアプリのセクション (choices --sections の答え)
const SECTIONS = {
  found: true,
  sections: [
    { id: 'cg-1', name: '事務所の仕事', sessions: [
      { key: 'example.com/me/demo', id: 's2-aaaaaaaa', title: '請求データの取り込み', last: '2026-12-02 10:00', local: true, shared: true, excluded: false, on: true, size: '1 KB' },
      { key: 'example.com/me/local', id: 'l1-dddddddd', title: 'まだ共有していない会話 1', last: '2026-12-03 10:00', local: true, shared: false, excluded: false, on: false, size: '1 KB' },
    ] },
    { id: 'cg-2', name: '勉強', sessions: [] },
  ],
}

// 本文の検索 (search --json の答え)
const SEARCH = {
  query: '締め日', total: 2, sessions: [
    { id: 's2-aaaaaaaa', key: 'example.com/me/demo', cwd: '/w/demo', title: '請求データの取り込み', last: '2026-12-02 10:00', local: true, device: null, hits: 3, role: 'user', snippet: '締め日を月末に変える' },
    { id: 'r1-ffffffff', key: 'example.com/me/remote', cwd: null, title: 'Windows で始めた会話 1', last: '2026-12-05 10:00', local: false, device: 'win-pc', hits: 1, role: 'assistant', snippet: '締め日は billing.py にあります', root: null, suggest: '/Users/me/Git/remote' },
  ],
}

// 分かれたセッション (compare --json の答え)
const FORKS = {
  total: 1, groups: [{
    title: '請求データの取り込み', common: 12, last_common: { role: 'user', at: '2026-12-01 11:00', text: '締め日を直して' },
    sessions: [
      { id: 's2-aaaaaaaa', key: 'example.com/me/demo', title: '請求データの取り込み', last: '2026-12-02 10:00', messages: 14, after: 2, prompts: ['20 日にしたい'], last_text: '', shared: true, pushed_by: 'devA', origin: 'このデバイスで続けた版', active: null, open_here: false },
      { id: 'f1-hhhhhhhh', key: 'example.com/me/demo', title: '請求データの取り込み', last: '2026-12-02 09:00', messages: 13, after: 1, prompts: [], last_text: '25 日にしました', shared: false, pushed_by: null, origin: 's2-aaaaa の別の版 (共有先から取り込んだもの)', active: { device: 'win-pc', ago: '3 分前' }, open_here: false },
    ],
  }],
}

const PANE = {
  plugin: 'session-sync',
  component: 'Pane',
  requestId: 'session-sync-settings',
  viewport: { columns: 120, rows: 40 },
  props: { title: 'session-sync 設定', isFocused: true, bodyColumns: 100, placement: 'inline', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

const tick = () => new Promise((r) => setTimeout(r, 20))

type Run = { exitCode: number; stdout: string; stderr: string }
const REAL: Run = { exitCode: 0, stdout: 'ccshare-python True\n', stderr: '' }

// ccshare update --check --json / update --json の答え (テストごとに差し替える)
const UP_TO_DATE: Run = { exitCode: 0, stdout: JSON.stringify({ current: '0.16.0', latest: '0.16.0', update: false, installed: true, claude: true, marketplace: 'claude-session-sync', plugin: 'session-sync@claude-session-sync' }), stderr: '' }
let updateCheck: Run = UP_TO_DATE
let updateApply: Run = { exitCode: 0, stdout: '{}', stderr: '' }

// ccshare encrypt ... の答え (テストごとに差し替える)。choicesError があれば choices は失敗する (鍵がないとき)
const ENC_OFF = { on: false, key_id: null, has_key: false, key_matches: null, library: true, setup: true, backend: 'git' }
let encStatus: Record<string, unknown> = ENC_OFF
let encReplies: Record<string, Run> = {}
let choicesError: string | null = null

// ccshare devices --json / restore list --json の答え
let DEVICES: Record<string, any> = { device: 'devA', idle_days: 30, devices: [
  { id: 'devA', device: 'devA', me: true, idle: false, os: 'mac', version: '0.25.0', last: '2026-12-29T09:00:00Z', projects: 2, sessions: 5 },
  { id: 'old-pc', device: 'old-pc', me: false, idle: true, os: 'windows', version: '0.10.0', last: '2026-10-01T00:00:00Z', projects: 1, sessions: 3 },
] }
const BACKUPS = { held: null, backups: [
  { id: '20261228-100000-000000', kind: 'settings', at: '2026-12-28 10:00:00', reason: 'pull', items: ['settings.json'], created: ['rules'] },
  { id: 'mcp-20261227-100000-000000', kind: 'mcp', at: '2026-12-27 10:00:00', reason: 'pull', items: ['MCP (全作業フォルダ共通 2 件)'], created: [] },
] }

// pythons: 呼び方 ('python3' / 'python' / 'py -3') ごとの、確認用コードへの答え。無いものは「見つからない」
function stubs(
  on: any,
  calls: { argv: readonly string[]; stdin?: string }[],
  applyResult: Run = { exitCode: 0, stdout: 'mcp を共有します。\n', stderr: '' },
  pythons: Record<string, Run> = { python3: REAL },
  shared: Record<string, unknown> = { setup: true, mode: 'all', on: true, stored: true },
  hold?: Promise<void>,
) {
  on('session.id', () => ({ value: 'sess-1' }))
  on('session.start', () => ({ cwd: '/w/demo' }))
  on('command.register', () => ({ value: undefined }))
  on('ui.open', ($: any, e: any) => {
    calls.push({ argv: ['ui.open', e.id] })
    return { value: { isPlaced: true } }
  })
  on('process.run', async ($: any, e: any) => {
    calls.push({ argv: e.argv, stdin: e.init?.stdin })
    const c = e.argv.indexOf('-c')
    if (c > 0) {
      const probe = pythons[e.argv.slice(0, c).join(' ')]
      if (!probe) throw new Error('spawn ' + e.argv[0] + ' ENOENT')
      return { value: probe }
    }
    const args = e.argv.slice(e.argv.findIndex((a: string) => a.endsWith('ccshare.py')) + 1)
    if (args[0] === 'migrate') return { value: { exitCode: 0, stdout: JSON.stringify({ removed: ['session-share@claude-session-share'], message: '旧名の session-share を外しました。' }), stderr: '' } }
    if (args[0] === 'update') return { value: args.includes('--check') ? updateCheck : updateApply }
    if (args[0] === 'encrypt') {
      if (args[1] === 'status') return { value: { exitCode: 0, stdout: JSON.stringify(encStatus), stderr: '' } }
      return { value: encReplies[args[1]] || { exitCode: 0, stdout: '', stderr: '' } }
    }
    if (args[0] === 'devices') {
      if (args[1] === 'remove') return { value: { exitCode: 0, stdout: args[2] + ' を登録解除しました (記録 3 件を共有先から削除)。共有したセッションはそのまま残ります。\n', stderr: '' } }
      return { value: { exitCode: 0, stdout: JSON.stringify(DEVICES), stderr: '' } }
    }
    if (args[0] === 'restore') {
      if (args[1] === 'list') return { value: { exitCode: 0, stdout: JSON.stringify(BACKUPS), stderr: '' } }
      return { value: { exitCode: 0, stdout: '設定を 2026-12-28 10:00:00 の状態に戻しました: settings.json\n', stderr: '' } }
    }
    if (args[0] === 'choices' && choicesError) return { value: { exitCode: 1, stdout: '', stderr: choicesError } }
    if (args[0] === 'shared') return { value: { exitCode: 0, stdout: JSON.stringify(shared), stderr: '' } }
    if (args[0] === 'request') return { value: { exitCode: 0, stdout: 'win-pc に共有を頼みました。\n', stderr: '' } }
    if (args[0] === 'recent') return { value: { exitCode: 0, stdout: JSON.stringify({ device: 'devA', apps: [{ device: 'win-pc', at: '2026-12-07T09:00:00Z', sessions: [
      { id: 'a1-ffffffff', key: 'example.com/me/remote', title: 'アプリの題名 A', last: '2026-12-07 09:00', section: '仕事', stored: true, local: true, behind: true, stale: false, root: '/Users/me/Git/remote', suggest: null, requested: false },
      { id: 'a2-gggggggg', key: 'example.com/me/remote', title: 'まだ共有していない題名', last: '2026-12-07 08:00', stored: false, local: false, behind: false, stale: false, root: '/Users/me/Git/remote', suggest: null, requested: false },
    ] }], sessions: [
      { key: 'example.com/me/remote', id: 'r2-eeeeeeee', title: 'Windows で始めた会話 2', last: '2026-12-06 10:00', device: 'win-pc', local: false, behind: false, root: null, suggest: '/Users/me/Git/remote', active: { device: 'win-pc', ago: '5 分前' } },
    ], worktree: [
      { key: 'example.com/me/remote', root: '/Users/me/Git/remote', device: 'win-pc', time: '2026-12-07T09:30:00Z', summary: '変更 2 ファイル・新しいファイル 1 件', branch: 'feature' },
    ] }), stderr: '' } }
    if (args[0] === 'worktree') return { value: args.includes('--force')
      ? { exitCode: 0, stdout: JSON.stringify({ key: 'example.com/me/remote', lines: ['win-pc の作業中のファイルを引き継ぎました (変更 2 ファイル・新しいファイル 1 件)。', '手元の変更は退避しました'] }), stderr: '' }
      : { exitCode: 1, stdout: '', stderr: 'ccshare: このデバイスにもコミット前の変更があるので、引き継ぎませんでした。\n手元の変更を退避 (git stash) してから引き継ぐには --force を付けてください。' } }
    if (args[0] === 'search') return { value: { exitCode: 0, stdout: JSON.stringify(SEARCH), stderr: '' } }
    if (args[0] === 'compare') {
      if (args.includes('--keep')) return { value: { exitCode: 0, stdout: 'f1-hhhhhhhh を手元のごみ箱に移しました: /h/.ccshare/trash/x/f1.jsonl\n残したセッション: s2-aaaaaaaa\n', stderr: '' } }
      return { value: { exitCode: 0, stdout: JSON.stringify(FORKS), stderr: '' } }
    }
    if (args[0] === 'open' && args.includes('--pull')) return { value: { exitCode: 0, stdout: 'デスクトップアプリで開きます\n注意: 「Windows で始めた会話 2」は、win-pc で開いたままです\n', stderr: '' } }
    if (args[0] === 'open') return { value: args[1] === 's1-bbbbbbbb' ? { exitCode: 1, stdout: '', stderr: 'ccshare: デスクトップアプリで開けませんでした (終了コード 1)。\nそのセッションが、ほかのターミナルで動いていない' } : { exitCode: 0, stdout: 'デスクトップアプリで開きます\n', stderr: '' } }
    if (args[0] === 'apply') return hold ? hold.then(() => ({ value: applyResult })) : { value: applyResult }
    if (args.includes('--sections')) return { value: { exitCode: 0, stdout: JSON.stringify(SECTIONS), stderr: '' } }
    const i = args.indexOf('--project')
    const out = i >= 0 ? SESSIONS[args[i + 1]] : STATE
    return { value: { exitCode: 0, stdout: JSON.stringify(out), stderr: '' } }
  })
}

test('項目・作業フォルダ・セッションを切り替えて、まとめて保存する', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ key: 'item-plans' })).toBeDefined()
    await ui.unmount()
  }
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'item-mcp' })
  await ui.press({ key: 'item-mcp' }) // 元に戻すと変更から外れる
  await ui.press({ key: 'item-file-history' })
  expect(await ui.find({ type: 'Text', text: /未保存の変更 1 件/ })).toBeDefined()

  await ui.press({ key: 'tab-share' })
  await ui.press({ key: 'project-example.com/me/notes' })

  // 今のセッションの作業フォルダ (/w/demo) は、はじめから開いている
  await tick()
  await ui.press({ key: 'tab-share' })
  expect(await ui.find({ key: 'session-s2-aaaaaaaa' })).toBeDefined()
  expect(await ui.find({ key: 'session-l2-cccccccc' })).toBeUndefined() // 閉じている作業フォルダのセッションは出ない
  await ui.input({ key: 'filter', text: '見積', kind: 'change' })
  expect(await ui.find({ key: 'session-s2-aaaaaaaa' })).toBeUndefined()
  await ui.press({ key: 'session-s1-bbbbbbbb' })
  expect(await ui.find({ type: 'Text', text: '未保存の変更 3 件' })).toBeDefined()
  expect(await ui.find({ key: 'session-s1-bbbbbbbb', text: /☑ 見積書の改修/ })).toBeDefined()

  await ui.press({ key: 'save' })
  await tick()
  const apply = calls.find((c) => c.argv.includes('apply'))
  expect(apply).toBeDefined()
  expect(JSON.parse(apply!.stdin!)).toEqual({
    items: { 'file-history': true },
    projects: { 'example.com/me/notes': 'all' },
    sessions: [{ key: 'example.com/me/demo', id: 's1-bbbbbbbb', share: true }],
    roots: { 'example.com/me/demo': '/w/demo' },
    pull: [],
  })
  await ui.press({ key: 'tab-items' })
  expect(await ui.find({ type: 'Text', text: '保存しました。共有の設定は全デバイスに反映されます。' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '変更はありません' })).toBeDefined()
})

test('保存に失敗したら理由を出し、変更を残す', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls, { exitCode: 1, stdout: '', stderr: 'ccshare: settings.json は既定の共有項目なので外せません。' })
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'item-plans' })
  expect(await ui.find({ type: 'Text', text: '未保存の変更 1 件 (うち 1 件は共有先から削除)' })).toBeDefined()
  await ui.press({ key: 'save' })
  await tick()
  expect(await ui.find({ type: 'Text', text: /保存できませんでした: settings.json は既定の共有項目なので外せません。/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /未保存の変更 1 件/ })).toBeDefined()
})

test('Windows の Microsoft Store 案内の python3 を避けて py -3 を使う', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls, undefined, {
    python3: { exitCode: 1, stdout: 'Python', stderr: '' },
    python: { exitCode: 9009, stdout: '', stderr: 'Python was not found; run without arguments to install from the Microsoft Store' },
    'py -3': REAL,
  })
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: 'item-plans' })).toBeDefined()
  const run = calls.find((c) => c.argv.some((a) => a.endsWith('ccshare.py')))
  expect(run?.argv.slice(0, 2)).toEqual(['py', '-3'])
})

test('Python が無ければ、試した呼び方と一緒に知らせる', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls, undefined, { python3: { exitCode: 1, stdout: 'Python', stderr: '' } })
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Python 3.8 以上が見つかりません。.*python3: Python/ })).toBeDefined()
  expect(calls.some((c) => c.argv.some((a) => a.endsWith('ccshare.py')))).toBe(false)
})

test('このデバイスのまだ共有していない作業フォルダを開いて、セッションを選んで共有する', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'tab-share' })
  expect(await ui.find({ key: 'project-example.com/me/local', text: /\[ \] local/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /共有していません · \/w\/local · このデバイスのセッション 2 件/ })).toBeDefined()

  // 作業フォルダを開くと、そのセッションが並ぶ
  await ui.press({ key: 'fold-share-example.com/me/local' })
  await tick()
  await ui.press({ key: 'tab-share' })
  expect(await ui.find({ key: 'session-l1-dddddddd', text: /\[ \] まだ共有していない会話 1/ })).toBeDefined()
  await ui.press({ key: 'session-l1-dddddddd' })
  expect(await ui.find({ key: 'session-l1-dddddddd', text: /\[x\] まだ共有していない会話 1/ })).toBeDefined()
  expect(await ui.find({ key: 'project-example.com/me/local', text: /\[-\] local  選んだセッションだけ共有/ })).toBeDefined()
  // 閉じるとセッションは隠れ、選んだものは残る
  await ui.press({ key: 'fold-share-example.com/me/local' })
  expect(await ui.find({ key: 'session-l1-dddddddd' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: '未保存の変更 1 件' })).toBeDefined()

  await ui.press({ key: 'save' })
  await tick()
  const apply = calls.find((c) => c.argv.includes('apply'))
  expect(JSON.parse(apply!.stdin!)).toEqual({
    items: {},
    projects: {},
    sessions: [{ key: 'example.com/me/local', id: 'l1-dddddddd', share: true }],
    roots: { 'example.com/me/local': '/w/local' },
    pull: [],
  })
})

test('作業フォルダごと共有にすると、そのセッションはすべてチェックが付く', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'tab-share' })
  await ui.press({ key: 'project-example.com/me/local' })
  expect(await ui.find({ key: 'project-example.com/me/local', text: /\[x\] local/ })).toBeDefined()
  await ui.press({ key: 'fold-share-example.com/me/local' })
  await tick()
  await ui.press({ key: 'tab-share' })
  expect(await ui.find({ key: 'session-l2-cccccccc', text: /\[x\]/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '未保存の変更 1 件' })).toBeDefined()
})

const BAND = {
  plugin: 'session-sync',
  component: 'AbovePrompt',
  viewport: { columns: 120, rows: 40 },
  props: { hasSurvey: false, isCollapsed: false, isFocused: false, isWorking: false, maxRows: 10, bodyColumns: 110, scroll: { offset: 0, bodyRows: 10 }, view: {} },
} as const

test('入力欄の上の帯に、このセッションを共有しているかを出す', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await tick()
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: '● このセッションは共有済み' })).toBeDefined()
  const run = calls.find((c) => c.argv.includes('shared'))
  expect(run?.argv.slice(-4)).toEqual(['--session', 'sess-1', '--project', '/w/demo'])
})

test('共有していないセッションには「共有なし」を出す', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls, undefined, undefined, { setup: true, mode: 'none', on: false, stored: false })
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/w/local' })
  await tick()
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: '○ このセッションは共有なし' })).toBeDefined()
})

test('帯のボタンで、このセッションをその場で共有する', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  const shared: Record<string, unknown> = { setup: true, key: 'example.com/me/local', linked: false, root: '/w/local', mode: 'none', on: false, stored: false }
  stubs(on, calls, { exitCode: 0, stdout: '共有します: セッション sess-1\n', stderr: '' }, undefined, shared)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/local' })
  await tick()
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ key: 'band-toggle', text: '共有する' })).toBeDefined()
  Object.assign(shared, { linked: true, mode: 'some', on: true, stored: true })
  await ui.press({ key: 'band-toggle' })
  await tick()
  const apply = calls.find((c) => c.argv.includes('apply'))!
  expect(JSON.parse(apply.stdin!)).toEqual({ sessions: [{ key: 'example.com/me/local', id: 'sess-1', share: true }], roots: { 'example.com/me/local': '/w/local' } })
  expect(await ui.find({ type: 'Text', text: '● このセッションは共有済み' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '共有しました' })).toBeDefined()
  expect(await ui.find({ key: 'band-toggle', text: '共有しない' })).toBeDefined()
})

test('帯のボタンで共有をやめるときは、共有先から消すことを確かめてからにする', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  const shared: Record<string, unknown> = { setup: true, key: 'example.com/me/demo', linked: true, root: '/w/demo', mode: 'all', on: true, stored: true }
  stubs(on, calls, undefined, undefined, shared)
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/w/demo' })
  await tick()
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'band-toggle' })
  await tick()
  expect(calls.some((c) => c.argv.includes('apply'))).toBe(false)
  expect(await ui.find({ text: /共有先からこのセッションを消します/ })).toBeDefined()
  // やめれば何も変えない
  await ui.press({ key: 'band-cancel' })
  await tick()
  expect(await ui.find({ key: 'band-unshare' })).toBeUndefined()
  expect(calls.some((c) => c.argv.includes('apply'))).toBe(false)
  await ui.press({ key: 'band-toggle' })
  await tick()
  Object.assign(shared, { on: false, stored: false })
  await ui.press({ key: 'band-unshare' })
  await tick()
  const apply = calls.find((c) => c.argv.includes('apply'))!
  expect(JSON.parse(apply.stdin!).sessions).toEqual([{ key: 'example.com/me/demo', id: 'sess-1', share: false }])
  expect(await ui.find({ type: 'Text', text: '○ このセッションは共有なし' })).toBeDefined()
  expect(await ui.find({ key: 'band-toggle', text: '共有する' })).toBeDefined()
})

test('帯での切り替えに失敗したら、理由を帯に出す', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls, { exitCode: 1, stdout: '', stderr: 'ccshare: 共有先に送れませんでした\n詳しい理由' }, undefined, { setup: true, key: 'example.com/me/local', linked: true, root: '/w/local', mode: 'none', on: false, stored: false })
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/local' })
  await tick()
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'band-toggle' })
  await tick()
  expect(await ui.find({ type: 'Text', text: '切り替えられませんでした: 共有先に送れませんでした' })).toBeDefined()
  expect(await ui.find({ key: 'band-toggle', text: '共有する' })).toBeDefined()
})

test('git の外など、作業フォルダが決まらないセッションには切り替えボタンを出さない', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls, undefined, undefined, { setup: true, key: null, linked: false, root: null, mode: 'none', on: false, stored: false })
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/tmp' })
  await tick()
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: '○ このセッションは共有なし' })).toBeDefined()
  expect(await ui.find({ key: 'band-toggle' })).toBeUndefined()
})

test('保存している間はインジケーターを出す', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  let release = () => {}
  const hold = new Promise<void>((r) => (release = r))
  stubs(on, calls, undefined, undefined, undefined, hold)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'item-mcp' })
  await ui.press({ key: 'save' })
  await tick()
  expect(await ui.find({ text: /保存しています…/ })).toBeDefined()
  expect(await ui.find({ key: 'save', text: '保存中…' })).toBeDefined()
  release()
  await tick()
  await tick()
  expect(await ui.find({ text: /保存しています…/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: '保存しました。共有の設定は全デバイスに反映されます。' })).toBeDefined()
})

test('共有先の作業フォルダを開き、取り込み先を決めて、選んだセッションだけ取り込む', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'tab-pull' })
  // 共有先の作業フォルダが、各デバイスでの名前で並ぶ。開くと場所・取り込み先の候補・セッションが出る
  expect(await ui.find({ key: 'pull-project-example.com/me/remote', text: /\[ \] remote  まだ取り込んでいません/ })).toBeDefined()
  expect(await ui.find({ key: 'pull-root-example.com/me/remote' })).toBeUndefined()
  await ui.press({ key: 'fold-pull-example.com/me/remote' })
  await tick()
  await ui.press({ key: 'tab-pull' })
  expect(await ui.find({ type: 'Text', text: /win-pc での場所: C:\\Users\\me\\Git\\remote/ })).toBeDefined()
  // 共有したデバイスのセクションの名前も出る
  expect(await ui.find({ key: 'pull-project-example.com/me/remote', text: /セクション: 事務所の仕事/ })).toBeDefined()
  expect(await ui.find({ key: 'pull-r2-eeeeeeee', text: /セクション 事務所の仕事/ })).toBeDefined()
  expect(await ui.find({ key: 'pull-root-example.com/me/remote' })).toBeDefined()
  await ui.input({ key: 'pull-root-example.com/me/remote', text: '/Users/me/projects/remote', kind: 'change' })
  expect(await ui.find({ type: 'Text', text: '変更はありません' })).toBeDefined()
  await ui.press({ key: 'pull-r1-ffffffff' })
  expect(await ui.find({ key: 'pull-r1-ffffffff', text: /\[x\] Windows で始めた会話 1/ })).toBeDefined()
  expect(await ui.find({ key: 'pull-r2-eeeeeeee', text: /\[ \] Windows で始めた会話 2/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '未保存の変更 1 件' })).toBeDefined()
  await ui.press({ key: 'save' })
  await tick()
  const apply = calls.find((c) => c.argv.includes('apply'))
  expect(JSON.parse(apply!.stdin!).pull).toEqual([
    { key: 'example.com/me/remote', sessions: ['r1-ffffffff'], root: '/Users/me/projects/remote' },
  ])
})

test('取り込みで作業フォルダにチェックを付けると、新しいセッションもすべて取り込む', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'tab-pull' })
  await ui.press({ key: 'fold-pull-example.com/me/remote' })
  await tick()
  await ui.press({ key: 'pull-project-example.com/me/remote' })
  expect(await ui.find({ key: 'pull-project-example.com/me/remote', text: /\[x\] remote  新しいセッションもすべて取り込む/ })).toBeDefined()
  expect(await ui.find({ key: 'pull-r2-eeeeeeee', text: /\[x\]/ })).toBeDefined()
  await ui.press({ key: 'save' })
  await tick()
  const apply = calls.find((c) => c.argv.includes('apply'))
  expect(JSON.parse(apply!.stdin!).pull).toEqual([
    { key: 'example.com/me/remote', sessions: [], all: true, root: '/Users/me/Git/remote' },
  ])
})

test('帯のボタンで、コマンドを打たずに設定画面を開ける', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await tick()
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await band.press({ key: 'open-settings' })
  await tick()
  expect(calls.some((c) => c.argv[0] === 'ui.open' && c.argv[1] === 'session-sync-settings')).toBe(true)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ key: 'item-plans' })).toBeDefined()
})

test('右クリックのメニューからも設定画面を開ける', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  const menu = await $.ui.mount({ plugin: 'session-sync', component: 'ContextMenu', surface: 'desktop', viewport: { columns: 120, rows: 40 }, props: {} })
  expect(await menu.find({ key: 'open-settings', text: /session-sync の設定を開く/ })).toBeDefined()
  await menu.press({ key: 'open-settings' })
  await tick()
  expect(calls.some((c) => c.argv[0] === 'ui.open')).toBe(true)
})

test('デスクトップアプリのセクションごとに並べて、セクションごと共有できる', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'tab-share' })
  expect(await ui.find({ key: 'project-example.com/me/demo' })).toBeDefined()
  await ui.press({ key: 'group-section' })
  await tick()
  await ui.press({ key: 'tab-share' })
  expect(await ui.find({ key: 'project-example.com/me/demo' })).toBeUndefined()
  expect(await ui.find({ key: 'section-cg-1', text: /事務所の仕事/ })).toBeDefined()
  expect(await ui.find({ key: 'section-cg-2', text: /勉強/ })).toBeDefined()
  expect(await ui.find({ key: 'session-l1-dddddddd' })).toBeUndefined() // 閉じている
  await ui.press({ key: 'fold-section-cg-1' })
  expect(await ui.find({ key: 'session-l1-dddddddd', text: /作業フォルダ local/ })).toBeDefined()
  // 一部だけ共有しているセクションを押すと、すべて共有する
  await ui.press({ key: 'section-cg-1' })
  expect(await ui.find({ type: 'Text', text: '未保存の変更 1 件' })).toBeDefined()
  await ui.press({ key: 'save' })
  await tick()
  const apply = calls.find((c) => c.argv.includes('apply'))
  expect(JSON.parse(apply!.stdin!)).toEqual({
    items: {},
    projects: {},
    sessions: [{ key: 'example.com/me/local', id: 'l1-dddddddd', share: true }],
    roots: { 'example.com/me/local': '/w/local' },
    pull: [],
  })
  expect(calls.filter((c) => c.argv.includes('--sections')).length).toBeGreaterThanOrEqual(1)
})

test('取り込み済みのセッションを、デスクトップアプリで開く', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'tab-pull' })
  await ui.press({ key: 'fold-pull-example.com/me/demo' })
  await tick()
  await ui.press({ key: 'tab-pull' })
  expect(await ui.find({ key: 'open-s2-aaaaaaaa' })).toBeDefined()
  // まだ取り込んでいない (このデバイスに無い) セッションには出さない
  await ui.press({ key: 'fold-pull-example.com/me/remote' })
  await tick()
  await ui.press({ key: 'tab-pull' })
  expect(await ui.find({ key: 'pull-r2-eeeeeeee' })).toBeDefined()
  expect(await ui.find({ key: 'open-r2-eeeeeeee' })).toBeUndefined()

  await ui.press({ key: 'open-s2-aaaaaaaa' })
  await tick()
  const open = calls.find((c) => c.argv.includes('open'))
  expect(open!.argv.slice(-2)).toEqual(['open', 's2-aaaaaaaa'])
  expect(await ui.find({ type: 'Text', text: 'デスクトップアプリで開きました: 請求データの取り込み' })).toBeDefined()

  // 開けなかったら理由を出す (共有タブのこのデバイスのセッションからも開ける)
  await ui.press({ key: 'tab-share' })
  await ui.press({ key: 'open-s1-bbbbbbbb' })
  await tick()
  expect(await ui.find({ type: 'Text', text: /デスクトップアプリで開けませんでした/ })).toBeDefined()
})

const NEWER = { current: '0.16.0', latest: '0.17.0', update: true, installed: true, claude: true, marketplace: 'claude-session-sync', plugin: 'session-sync@claude-session-sync' }

test('新しい版があれば帯と設定画面で知らせ、ボタンで更新して、/reload-plugins で反映する', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  updateCheck = { exitCode: 0, stdout: JSON.stringify(NEWER), stderr: '' }
  updateApply = { exitCode: 0, stdout: JSON.stringify({ updated: true, old: '0.16.0', new: '0.17.0', message: 'v0.16.0 から v0.17.0 に更新しました。' }), stderr: '' }
  const reloads: string[] = []
  stubs(on, calls)
  on('command.run', { command: 'reload-plugins' }, ($: any, e: any) => {
    reloads.push(e.command)
    return { text: 'Reloaded' }
  })
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await tick()
  // 起動したときに確かめるだけで、更新はしない
  expect(calls.some((c) => c.argv.includes('update') && c.argv.includes('--check'))).toBe(true)
  expect(calls.some((c) => c.argv.includes('update') && !c.argv.includes('--check'))).toBe(false)
  const band = await $.ui.mount({ plugin: 'session-sync', component: 'AbovePrompt', surface: 'desktop', viewport: { columns: 120, rows: 40 }, props: { hasSurvey: false } } as any)
  expect(await band.find({ type: 'Text', text: '新しい版 v0.17.0 があります' })).toBeDefined()
  await band.press({ key: 'open-settings' })
  await tick()

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: '新しい版 v0.17.0 があります (今は v0.16.0)' })).toBeDefined()
  expect(await ui.find({ key: 'item-plans' })).toBeDefined() // ほかの機能もそのまま使える
  await ui.press({ key: 'run-update' })
  await tick()
  const run = calls.find((c) => c.argv.includes('update') && !c.argv.includes('--check'))
  expect(run!.argv.slice(-2)).toEqual(['update', '--json'])
  expect(await ui.find({ type: 'Text', text: 'v0.17.0 に更新しました。' })).toBeDefined()
  expect(await band.find({ type: 'Text', text: 'v0.17.0 に更新済み (/reload-plugins で反映)' })).toBeDefined()
  await ui.press({ key: 'reload-plugins' })
  await tick()
  expect(reloads).toEqual(['reload-plugins'])
  updateCheck = UP_TO_DATE
})

test('新しい版を確かめられなくても (オフライン)、ほかの機能は使え、もう一度確かめられる', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  updateCheck = { exitCode: 1, stdout: '', stderr: 'ccshare: <urlopen error [Errno 11001] getaddrinfo failed>' }
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /新しい版を確かめられませんでした \(オフラインかもしれません\)/ })).toBeDefined()
  expect(await ui.find({ key: 'item-plans' })).toBeDefined()
  expect(await ui.find({ key: 'run-update' })).toBeUndefined()
  updateCheck = { exitCode: 0, stdout: JSON.stringify(NEWER), stderr: '' }
  await ui.press({ key: 'check-update' })
  await tick()
  const checks = calls.filter((c) => c.argv.includes('--check'))
  expect(checks[checks.length - 1].argv).toContain('--force')
  expect(await ui.find({ key: 'run-update' })).toBeDefined()
  updateCheck = UP_TO_DATE
})

test('claude コマンドが無ければ、更新ボタンの代わりに手で更新する方法を出す', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  updateCheck = { exitCode: 0, stdout: JSON.stringify({ ...NEWER, claude: false }), stderr: '' }
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ key: 'run-update' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /claude plugin update session-sync@claude-session-sync/ })).toBeDefined()
  updateCheck = UP_TO_DATE
})

test('更新に失敗したら理由と手順を出し、ほかの機能はそのまま使える', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  updateCheck = { exitCode: 0, stdout: JSON.stringify(NEWER), stderr: '' }
  updateApply = { exitCode: 1, stdout: '', stderr: 'ccshare: 更新できませんでした。\nネットワークに接続できません\nターミナル (Windows は PowerShell) で次の 2 行を実行し' }
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'run-update' })
  await tick()
  expect(await ui.find({ type: 'Text', text: 'ネットワークに接続できません' })).toBeDefined()
  expect(await ui.find({ key: 'run-update' })).toBeDefined()
  expect(await ui.find({ key: 'item-plans' })).toBeDefined()
  updateCheck = UP_TO_DATE
})

test('最新なら版を出し、ボタンで確かめ直せる', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'session-sync v0.16.0 (最新)' })).toBeDefined()
  expect(await ui.find({ key: 'check-update' })).toBeDefined()
})

test('暗号化をオンにして、ほかのデバイスに渡す鍵を表示する', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  encStatus = ENC_OFF
  encReplies = {
    on: { exitCode: 0, stdout: '共有先を暗号化しました (ファイル 12 個, 鍵の指紋 0123abcd)。\n注意: git の過去の履歴には、暗号化する前の平文が残っています。', stderr: '' },
    key: { exitCode: 0, stdout: 'ccsk1-aaaaa-bbbbb-ccccc\n', stderr: '' },
  }
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'tab-encrypt' })
  expect(await ui.find({ type: 'Text', text: '共有先の暗号化: オフ' })).toBeDefined()
  // 1 回目は確認を出すだけで、まだ暗号化しない
  await ui.press({ key: 'enc-on' })
  expect(await ui.find({ type: 'Text', text: /鍵をなくすと、共有先のデータはだれにも/ })).toBeDefined()
  expect(calls.some((c) => c.argv.includes('encrypt') && c.argv.includes('on'))).toBe(false)
  encStatus = { ...ENC_OFF, on: true, key_id: '0123abcd', has_key: true, key_matches: true, my_key_id: '0123abcd' }
  await ui.press({ key: 'enc-on-yes' })
  await tick()
  expect(calls.find((c) => c.argv.includes('encrypt') && c.argv.includes('on'))!.argv.slice(-2)).toEqual(['encrypt', 'on'])
  expect(await ui.find({ type: 'Text', text: '共有先を暗号化しました (ファイル 12 個, 鍵の指紋 0123abcd)。' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /このデバイスに鍵があります/ })).toBeDefined()
  await ui.press({ key: 'enc-show' })
  await tick()
  expect(calls.find((c) => c.argv.includes('key'))!.argv.slice(-3)).toEqual(['encrypt', 'key', '--show'])
  expect(await ui.find({ type: 'Text', text: 'ccsk1-aaaaa-bbbbb-ccccc' })).toBeDefined()
  await ui.press({ key: 'enc-hide' })
  expect(await ui.find({ type: 'Text', text: 'ccsk1-aaaaa-bbbbb-ccccc' })).toBeUndefined()
  // 元に戻せない履歴の作り直しも、確認してから
  await ui.press({ key: 'enc-squash' })
  expect(calls.some((c) => c.argv.includes('--squash'))).toBe(false)
  await ui.press({ key: 'enc-cancel' })
  expect(await ui.find({ key: 'enc-squash-yes' })).toBeUndefined()
  encStatus = ENC_OFF
  encReplies = {}
})

test('暗号化した共有先で鍵がなければ、暗号化のタブで鍵を取り込める', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  encStatus = { ...ENC_OFF, on: true, key_id: '0123abcd', has_key: false }
  choicesError = 'ccshare: 共有先は暗号化されていますが、このデバイスに鍵がありません。\n暗号化をオンにしたデバイスで鍵を確かめ (/session-sync:encrypt key)、このデバイスで取り込んでください (/session-sync:encrypt import)。'
  encReplies = { import: { exitCode: 0, stdout: '鍵を保存しました (指紋 0123abcd): /home/me/.ccshare/encryption-key.txt\n共有先を復号できました。', stderr: '' } }
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /このデバイスに鍵がありません/ })).toBeDefined()
  await ui.input({ key: 'enc-key', text: 'ccsk1-aaaaa-bbbbb-ccccc', kind: 'change' })
  choicesError = null
  encStatus = { ...ENC_OFF, on: true, key_id: '0123abcd', has_key: true, key_matches: true }
  await ui.press({ key: 'enc-import' })
  await tick()
  const imp = calls.find((c) => c.argv.includes('import'))!
  expect(imp.argv.slice(-4)).toEqual(['encrypt', 'import', '--file', '-'])
  expect(imp.stdin).toBe('ccsk1-aaaaa-bbbbb-ccccc') // 鍵はコマンドの引数ではなく標準入力で渡す
  expect(await ui.find({ type: 'Text', text: /鍵を保存しました/ })).toBeDefined()
  expect(await ui.find({ key: 'enc-show' })).toBeDefined()
  await ui.press({ key: 'tab-items' })
  expect(await ui.find({ key: 'item-plans' })).toBeDefined() // 取り込んだあとは、ほかのタブも読める
  encStatus = ENC_OFF
  encReplies = {}
})

test('旧名の古い session-share が残っていれば知らせ、ボタンで外す。旧名の画面もこのプラグインで出す', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  updateCheck = { exitCode: 0, stdout: JSON.stringify({ ...JSON.parse(UP_TO_DATE.stdout), legacy: ['session-share@claude-session-share'] }), stderr: '' }
  const reloads: string[] = []
  stubs(on, calls)
  on('command.run', { command: 'reload-plugins' }, ($: any, e: any) => {
    reloads.push(e.command)
    return { text: 'Reloaded' }
  })
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await tick()
  const band = await $.ui.mount({ plugin: 'session-sync', component: 'AbovePrompt', surface: 'desktop', viewport: { columns: 120, rows: 40 }, props: { hasSurvey: false } } as any)
  expect(await band.find({ type: 'Text', text: /古い session-share も入っています/ })).toBeDefined()
  // 旧名の画面 (session-share-settings) を開いたまま /reload-plugins したときも、設定画面を出す
  const ui = await $.ui.mount({ ...PANE, requestId: 'session-share-settings', surface: 'desktop' })
  await tick()
  expect(await ui.find({ key: 'item-plans' })).toBeDefined()
  await ui.press({ key: 'remove-legacy' })
  await tick()
  expect(calls.some((c) => c.argv[c.argv.length - 2] === 'migrate' && c.argv[c.argv.length - 1] === '--json')).toBe(true)
  expect(await ui.find({ type: 'Text', text: '旧名の session-share を外しました。' })).toBeDefined()
  expect(await band.find({ type: 'Text', text: /古い session-share も入っています/ })).toBeUndefined()
  await ui.press({ key: 'reload-legacy' })
  await tick()
  expect(reloads).toEqual(['reload-plugins'])
  updateCheck = UP_TO_DATE
})

test('ほかの PC で最近使ったセッションを、取り込んで開く', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'tab-pull' })
  await tick()
  await ui.press({ key: 'tab-pull' })
  expect(await ui.find({ type: 'Text', text: /Windows で始めた会話 2/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /win-pc · remote · まだ取り込んでいません/ })).toBeDefined()
  await ui.press({ key: 'pullopen-r2-eeeeeeee' })
  await tick()
  const open = calls.find((c) => c.argv.includes('--pull'))
  expect(open!.argv.slice(-8)).toEqual(['open', 'r2-eeeeeeee', '--pull', '--project', 'example.com/me/remote', '--take-files', '--root', '/Users/me/Git/remote'])
  await ui.press({ key: 'tab-pull' })
  expect(await ui.find({ type: 'Text', text: /取り込んで、デスクトップアプリで開きました: Windows で始めた会話 2/ })).toBeDefined()
})

test('ほかの PC のアプリの一覧を同じ並びで出し、未共有のものは共有を頼める', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'tab-pull' })
  await tick()
  await ui.press({ key: 'tab-pull' })
  expect(await ui.find({ type: 'Text', text: /win-pc のアプリの一覧/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /セクション 仕事 · remote · 取り込み済み・新しい続きあり/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /そのほか、ほかの PC で最近使ったセッション/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /win-pc で共有していません/ })).toBeDefined()
  await ui.press({ key: 'request-a2-gggggggg' })
  await tick()
  const req = calls.find((c) => c.argv.includes('request'))
  expect(req!.argv.slice(-6)).toEqual(['request', 'a2-gggggggg', '--project', 'example.com/me/remote', '--device', 'win-pc'])
  await ui.press({ key: 'tab-pull' })
  expect(await ui.find({ type: 'Text', text: /共有を頼みました。win-pc が次に同期すると取り込めます/ })).toBeDefined()
  await ui.press({ key: 'pullopen-a1-ffffffff' })
  await tick()
  const open = calls.find((c) => c.argv.includes('--pull'))
  expect(open!.argv.slice(-6)).toEqual(['open', 'a1-ffffffff', '--pull', '--project', 'example.com/me/remote', '--take-files'])
})

test('ほかの PC の作業中のファイルを引き継ぐ (手元に変更があれば退避してから)', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'tab-pull' })
  await tick()
  await ui.press({ key: 'tab-pull' })
  expect(await ui.find({ type: 'Text', text: /ほかの PC の作業中のファイル/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /win-pc · ブランチ feature · remote/ })).toBeDefined()
  await ui.press({ key: 'wt-example.com/me/remote|win-pc' })
  await tick()
  const first = calls.find((c) => c.argv.includes('worktree'))
  expect(first!.argv.slice(-7)).toEqual(['worktree', 'take', '--project', 'example.com/me/remote', '--from', 'win-pc', '--json'])
  await ui.press({ key: 'tab-pull' })
  expect(await ui.find({ type: 'Text', text: /このデバイスにもコミット前の変更がある/ })).toBeDefined()
  await ui.press({ key: 'wtf-example.com/me/remote|win-pc' })
  await tick()
  const forced = calls.filter((c) => c.argv.includes('worktree'))[1]
  expect(forced!.argv[forced!.argv.length - 1]).toBe('--force')
  await ui.press({ key: 'tab-pull' })
  expect(await ui.find({ type: 'Text', text: /win-pc の作業中のファイルを引き継ぎました/ })).toBeDefined()
})

test('デバイスの一覧で、使っていない PC を確かめてから登録解除する', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'tab-devices' })
  await tick()
  expect(await ui.find({ type: 'Text', text: /devA \(このデバイス\)/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /30 日以上使っていません/ })).toBeDefined()
  expect(await ui.find({ key: 'dev-rm-devA' })).toBeUndefined() // このデバイス自身は外せない
  await ui.press({ key: 'dev-rm-old-pc' })
  expect(calls.some((c) => c.argv.includes('remove'))).toBe(false) // 1 回目は確認だけ
  expect(await ui.find({ type: 'Text', text: /自動でまた登録されます/ })).toBeDefined()
  await ui.press({ key: 'dev-rm-yes-old-pc' })
  await tick()
  expect(calls.find((c) => c.argv.includes('remove'))!.argv.slice(-3)).toEqual(['devices', 'remove', 'old-pc'])
  expect(await ui.find({ type: 'Text', text: /old-pc を登録解除しました/ })).toBeDefined()
})

test('取り込みの前の設定に、このデバイスだけ、またはほかのデバイスにも送って戻す', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'tab-devices' })
  await tick()
  expect(await ui.find({ type: 'Text', text: /rules \(取り込みで追加されたものを消す\)/ })).toBeDefined()
  await ui.press({ key: 'restore-20261228-100000-000000' })
  expect(calls.some((c) => c.argv.includes('restore') && !c.argv.includes('list'))).toBe(false)
  await ui.press({ key: 'restore-share-20261228-100000-000000' })
  await tick()
  expect(calls.find((c) => c.argv.includes('--share'))!.argv.slice(-3)).toEqual(['restore', '20261228-100000-000000', '--share'])
  expect(await ui.find({ type: 'Text', text: /設定を 2026-12-28 10:00:00 の状態に戻しました/ })).toBeDefined()
  // MCP の控えには「ほかのデバイスにも送る」は無い (MCP はいつも次の送信で送られる)
  await ui.press({ key: 'restore-mcp-20261227-100000-000000' })
  expect(await ui.find({ key: 'restore-share-mcp-20261227-100000-000000' })).toBeUndefined()
  await ui.press({ key: 'restore-yes-mcp-20261227-100000-000000' })
  await tick()
  // 戻したあとは一覧を読み直すので、戻す操作そのものの呼び出しを探す
  expect(calls.find((c) => c.argv.includes('mcp-20261227-100000-000000'))!.argv.slice(-2)).toEqual(['restore', 'mcp-20261227-100000-000000'])
})

test('ほかの PC で開いたままのセッションには印を出し、開いたときも注意を出す', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'tab-pull' })
  await tick()
  await ui.press({ key: 'tab-pull' })
  expect(await ui.find({ type: 'Text', text: /win-pc で開いたまま \(最後の応答 5 分前\)。両方で続けると 2 つに分かれます/ })).toBeDefined()
  await ui.press({ key: 'pullopen-r2-eeeeeeee' })
  await tick()
  await ui.press({ key: 'tab-pull' })
  expect(await ui.find({ type: 'Text', text: /注意: 「Windows で始めた会話 2」は、win-pc で開いたままです/ })).toBeDefined()
})

test('本文を検索して、このデバイスのものは開き、共有先だけのものは取り込んで開く', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'tab-search' })
  await ui.input({ key: 'search', text: '締め日', kind: 'change' })
  await ui.press({ key: 'search-tools' })
  await ui.press({ key: 'search-run' })
  await tick()
  const s = calls.find((c) => c.argv.includes('search'))
  expect(s!.argv.slice(-7)).toEqual(['search', '--json', '--limit', '30', '--tools', '--', '締め日'])
  await ui.press({ key: 'tab-search' })
  expect(await ui.find({ type: 'Text', text: /「締め日」を含むセッション: 2 件/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /依頼: 締め日を月末に変える/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /共有先 \(win-pc\) · remote/ })).toBeDefined()
  await ui.press({ key: 'sopen-s2-aaaaaaaa' })
  await tick()
  expect(calls.some((c) => c.argv.slice(-2).join(' ') === 'open s2-aaaaaaaa')).toBe(true)
  await ui.press({ key: 'spull-r1-ffffffff' })
  await tick()
  const open = calls.find((c) => c.argv.includes('--pull'))
  expect(open!.argv.slice(-8)).toEqual(['open', 'r1-ffffffff', '--pull', '--project', 'example.com/me/remote', '--take-files', '--root', '/Users/me/Git/remote'])
})

test('分かれたセッションを比べて、確かめてから残すほうを選ぶ', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  stubs(on, calls)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
  await $.command.run({ command: 'session-sync-settings', args: '' })
  await tick()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'tab-forks' })
  await tick()
  await ui.press({ key: 'tab-forks' })
  expect(await ui.find({ type: 'Text', text: /請求データの取り込み — 2 つの版/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /最初から 12 件は同じです。分かれる直前: 2026-12-01 11:00 依頼「締め日を直して」/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /依頼「20 日にしたい」/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /最後の答え: 25 日にしました/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /win-pc で開いたまま/ })).toBeDefined()
  await ui.press({ key: 'keep-s2-aaaaaaaa' })
  expect(calls.some((c) => c.argv.includes('--keep'))).toBe(false)
  expect(await ui.find({ type: 'Text', text: /ほかの 1 つの版を手元のごみ箱に移し、共有先からも外します/ })).toBeDefined()
  await ui.press({ key: 'keep-yes-s2-aaaaaaaa' })
  await tick()
  const k = calls.find((c) => c.argv.includes('--keep'))
  expect(k!.argv.slice(-4)).toEqual(['compare', 's2-aaaaaaaa', '--keep', 's2-aaaaaaaa'])
  await ui.press({ key: 'tab-forks' })
  expect(await ui.find({ type: 'Text', text: /残すセッションを選びました。/ })).toBeDefined()
})

test('自動で作られたセッションは既定で隠し、ボタンで表示できる', async ($, on) => {
  const calls: { argv: readonly string[]; stdin?: string }[] = []
  const list = SESSIONS['example.com/me/local'] as { sessions: Record<string, unknown>[] }
  list.sessions.push({ id: 'z9-auto0000', title: 'Below is a conversation log from a Claude Code coding session.', last: '2026-12-05 10:00', local: true, shared: false, excluded: false, on: false, size: '1 KB', auto: true })
  try {
    stubs(on, calls)
    await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w/demo' })
    await $.command.run({ command: 'session-sync-settings', args: '' })
    await tick()
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    await ui.press({ key: 'tab-share' })
    await ui.press({ key: 'fold-share-example.com/me/local' })
    await tick()
    await ui.press({ key: 'tab-share' })
    expect(await ui.find({ key: 'session-l1-dddddddd' })).toBeDefined()
    expect(await ui.find({ key: 'session-z9-auto0000' })).toBeUndefined()
    await ui.press({ key: 'auto-example.com/me/local' })
    expect(await ui.find({ key: 'session-z9-auto0000' })).toBeDefined()
    await ui.press({ key: 'auto-example.com/me/local' })
    expect(await ui.find({ key: 'session-z9-auto0000' })).toBeUndefined()
  } finally {
    list.sessions.pop()
  }
})
