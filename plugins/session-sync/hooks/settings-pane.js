// session-sync の設定画面 (/session-sync-settings)。
// 共有する項目・作業フォルダ (Claude Code のプロジェクト)・セッションを一覧で見て、チェックを付け外しし、「保存」でまとめて反映する。
// 読み書きは scripts/ccshare.py の choices (状態を JSON で出す) と apply (変更を反映) に任せる。

const PANE = 'session-sync-settings'
// 旧名 (session-share) のときに開いていた設定画面。名前を変えたあと /reload-plugins しても、同じ画面をこのプラグインで出す
const LEGACY_PANE = 'session-share-settings'
const PAGE = 15

// 画面の状態
let tab = 'items' // items | share | pull | search | forks | encrypt | devices
let data = null // choices の結果
let loading = false
let busy = false
let status = null // { kind: 'ok' | 'error' | 'info', lines: [...] }
// projects: キー -> 'all' | 'none'、sessions: "キー\nID" -> 共有するか、
// pull: キー -> { root, all, sessions: { ID: true } } (このデバイスに取り込む)
const EMPTY = () => ({ items: {}, projects: {}, sessions: {}, pull: {} })
let pending = EMPTY()
let sessions = {} // 作業フォルダのキー -> { total, sessions: [...] } / 'loading' / { error }
let filter = '' // セッションの題名で絞り込む
const expanded = { share: new Set(), pull: new Set(), section: new Set() } // 開いている作業フォルダ・セクション
let groupBy = 'folder' // 共有タブのまとめ方: folder (作業フォルダごと) | section (デスクトップアプリのセクションごと)
let sectionData // choices --sections の結果 / 'loading' / { error }
let showAuto = false // 要約用などに自動で作られたセッションも並べるか
let shown = {} // 作業フォルダのキー -> 並べるセッションの数 (「さらに表示」で増える)
let python = null // 動いた Python の呼び方
let sessionCwd = null // このセッションのフォルダ
let badge = null // このセッションを共有しているか (ccshare shared の結果)。入力欄の上の帯に出す
let bandBusy = false // 帯のボタンで、このセッションの共有を切り替えている途中
let bandConfirm = false // 共有先から消す前の確認を出しているか
let bandMsg = null // 帯に出す結果 { kind: 'ok' | 'error', text }
let opening = null // デスクトップアプリで開いているセッションの ID
let recent // ほかの PC で最近使ったセッション (ccshare recent の結果) / 'loading' / { error }
// 本文の検索: 入力中の言葉、検索した結果 (ccshare search --json) / 'loading' / { error }
let searchText = ''
let searchRes = null
let searchTools = false
// 分かれたセッション: ccshare compare --json の結果 / 'loading' / { error }。keepAsk は確認待ちの { id }、keepBusy は実行中の ID
let forks
let keepAsk = null
let keepBusy = null
let wtForce = null // 引き継ぎで「手元の変更を退避して引き継ぐ」を出している行 (作業フォルダのキー + デバイス)
const appsMore = new Set() // ほかの PC のアプリの一覧で「もっと見る」を押したデバイス
const APPS_SHOW = 12
// 暗号化: ccshare encrypt status --json の結果 / 'loading' / { error }
let enc = null
let encBusy = null // 実行中の操作の説明
let encMsg = null // { kind, lines }
let encConfirm = null // 確認待ちの操作: 'on' | 'off' | 'squash'
let shownKey = null // 「鍵を表示」で出した鍵の文字列 (この画面の中だけ)
let keyInput = '' // 取り込む鍵
// プラグインの更新: ccshare update --check の結果 / 'checking'。updating は更新中、updated は更新した結果
let upd = null
let updating = false
let updated = null // { old, new, message } / { error: [...] }
let myVersion = null // このプラグインの版 (plugin.json)
// 旧名 (session-share) の古い版が残っているとき、それを外す操作: null / 'busy' / { ok, lines }
let legacy = null
// デバイスと設定の復元のタブ: ccshare devices --json / restore list --json の結果 / 'loading' / { error }
let devs = null
let backups = null
let devBusy = null // 実行中の操作の説明
let devMsg = null // { kind, lines }
let devConfirm = null // 確認待ち: { kind: 'remove', name } | { kind: 'restore', id, share }

// ---------------------------------------------------------------- ccshare.py の呼び出し

// Windows では python3 / python が Microsoft Store への案内 (App Execution Alias) のことがあり、
// 実行すると「Python」などの短い文字だけを返して失敗する。そこで、先に小さなコードを実行して
// 本物の Python 3.8 以上だと確かめられたものだけを使う。
const PYTHONS = [['python3'], ['python'], ['py', '-3']]
const PROBE = 'import sys; print("ccshare-python", sys.version_info >= (3, 8))'

function clean(t) {
  return String(t || '').replace(/\0/g, '').trim()
}

async function findPython($, env) {
  const tried = []
  for (const py of PYTHONS) {
    let r
    try {
      r = await $.process.run([...py, '-c', PROBE], { env, timeoutMs: 30000 })
    } catch (err) {
      tried.push(py.join(' ') + ': ' + clean(err && err.message ? err.message : err).slice(0, 80))
      continue
    }
    const out = clean(r.stdout)
    if (r.exitCode === 0 && out.includes('ccshare-python True')) return py
    if (r.exitCode === 0 && out.includes('ccshare-python False')) tried.push(py.join(' ') + ': 3.8 より古い')
    else tried.push(py.join(' ') + ': ' + (clean(r.stderr) || out || '終了コード ' + r.exitCode).split('\n')[0].slice(0, 80))
  }
  throw new Error('Python 3.8 以上が見つかりません。インストールしてから開き直してください。(試したもの: ' + tried.join(' / ') + ')')
}

async function ccshare($, args, stdin, timeoutMs = 180000) {
  const script = $.plugin.root + '/scripts/ccshare.py'
  const env = { PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }
  if (!python) python = await findPython($, env)
  const init = { env, timeoutMs }
  if (stdin !== undefined) init.stdin = stdin
  return await $.process.run([...python, script, ...args], init)
}

function errorText(r) {
  const t = clean(r.stderr) || clean(r.stdout)
  return t.replace(/^ccshare: /, '') || '終了コード ' + r.exitCode
}

async function load($) {
  loading = true
  $.ui.invalidate('ui.render')
  try {
    const r = await ccshare($, ['choices'])
    if (r.exitCode !== 0) throw new Error(errorText(r))
    data = JSON.parse(r.stdout)
    sessions = {}
    sectionData = undefined
    recent = undefined
    forks = undefined
    // 今のセッションの作業フォルダは、はじめから開いておく
    for (const p of data.projects) {
      if (p.root && sessionCwd && (sessionCwd === p.root || sessionCwd.startsWith(p.root + '/') || sessionCwd.startsWith(p.root + '\\'))) expanded.share.add(p.key)
    }
  } catch (err) {
    const msg = String(err.message || err)
    status = { kind: 'error', lines: ['読み込めませんでした: ' + msg] }
    // 暗号化した共有先で鍵がまだない: 鍵を取り込む画面を出す
    if (msg.includes('encrypt import')) tab = 'encrypt'
  }
  loading = false
  void loadEnc($)
  $.ui.invalidate('ui.render')
}

// ---------------------------------------------------------------- 暗号化

async function loadEnc($) {
  if (enc === null) enc = 'loading'
  $.ui.invalidate('ui.render')
  try {
    const r = await ccshare($, ['encrypt', 'status', '--json'], undefined, 60000)
    if (r.exitCode !== 0) throw new Error(errorText(r))
    enc = JSON.parse(r.stdout)
  } catch (err) {
    enc = { error: String(err.message || err) }
  }
  $.ui.invalidate('ui.render')
}

// 暗号化の操作 (on / off / import / install / squash) を実行して、結果を出し、状態を読み直す
async function encAction($, label, args, stdin) {
  if (encBusy) return
  encBusy = label
  encMsg = null
  encConfirm = null
  $.ui.invalidate('ui.render')
  try {
    const r = await ccshare($, ['encrypt', ...args], stdin, 600000)
    const lines = (clean(r.stdout) + (r.exitCode !== 0 ? '\n' + errorText(r) : '')).split('\n').map((l) => l.replace(/^ccshare: /, '')).filter((l) => l.trim())
    encMsg = { kind: r.exitCode === 0 ? 'ok' : 'error', lines: lines.length ? lines : ['終了コード ' + r.exitCode] }
  } catch (err) {
    encMsg = { kind: 'error', lines: [String(err.message || err)] }
  }
  encBusy = null
  await loadEnc($)
  status = null
  void load($)
}

// ---------------------------------------------------------------- デバイスと設定の復元

async function loadDevices($) {
  devs = 'loading'
  backups = 'loading'
  $.ui.invalidate('ui.render')
  const get = async (args) => {
    try {
      const r = await ccshare($, args, undefined, 120000)
      if (r.exitCode !== 0) throw new Error(errorText(r))
      return JSON.parse(r.stdout)
    } catch (err) {
      return { error: String(err.message || err) }
    }
  }
  const [d, b] = await Promise.all([get(['devices', '--json']), get(['restore', 'list', '--json'])])
  devs = d
  backups = b
  $.ui.invalidate('ui.render')
}

async function devAction($, label, args) {
  if (devBusy) return
  devBusy = label
  devMsg = null
  devConfirm = null
  $.ui.invalidate('ui.render')
  try {
    const r = await ccshare($, args, undefined, 600000)
    const lines = (clean(r.stdout) + (r.exitCode !== 0 ? '\n' + errorText(r) : '')).split('\n').map((l) => l.replace(/^ccshare: /, '')).filter((l) => l.trim())
    devMsg = { kind: r.exitCode === 0 ? 'ok' : 'error', lines: lines.length ? lines : ['終了コード ' + r.exitCode] }
  } catch (err) {
    devMsg = { kind: 'error', lines: [String(err.message || err)] }
  }
  devBusy = null
  await loadDevices($)
}

// 共有先の時刻 (UTC, 2026-12-29T09:41:00Z) を、この PC の時刻で出す
function localTime(t) {
  if (!t) return ''
  const d = new Date(String(t).replace(' ', 'T') + (/Z$|[+-]\d\d:?\d\d$/.test(t) ? '' : 'Z'))
  if (isNaN(d.getTime())) return String(t)
  const p = (n) => String(n).padStart(2, '0')
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())
}

async function showKey($) {
  try {
    const r = await ccshare($, ['encrypt', 'key', '--show'], undefined, 30000)
    if (r.exitCode !== 0) throw new Error(errorText(r))
    shownKey = clean(r.stdout)
  } catch (err) {
    encMsg = { kind: 'error', lines: [String(err.message || err)] }
  }
  $.ui.invalidate('ui.render')
}

async function openSettings($) {
  await $.ui.open({ id: PANE, title: 'session-sync 設定', focus: true })
  status = null
  void load($)
  if (!upd || upd.error) void checkUpdate($, false)
}

// このセッションを共有しているかの印 (アプリ左側の一覧には出せないので、入力欄の上の帯に出す)
function badgeText(Text) {
  if (!badge) return []
  if (!badge.setup) return [Text({ dimColor: true, children: ['未設定 (/session-sync:setup)'] })]
  if (badge.on) return [Text({ color: 'success', children: [badge.stored ? '● このセッションは共有済み' : '● このセッションは共有予定'] })]
  return [Text({ dimColor: true, children: ['○ このセッションは共有なし'] })]
}

async function refreshBadge($) {
  try {
    const sid = await $.session.id()
    const args = ['shared', '--session', sid]
    if (sessionCwd) args.push('--project', sessionCwd)
    const r = await ccshare($, args, undefined, 30000)
    badge = r.exitCode === 0 ? { ...JSON.parse(r.stdout), sid } : null
  } catch (err) {
    badge = null
  }
  $.ui.invalidate('ui.render')
}

// 帯のボタン: このセッションを共有する / しないを、設定画面を開かずにその場で切り替える
function bandToggle($) {
  if (!badge || !badge.key || bandBusy) return
  bandMsg = null
  // 共有先にあるものを外すと共有先から消えるので、一度確かめる
  if (badge.on && badge.stored && !bandConfirm) {
    bandConfirm = true
    $.ui.invalidate('ui.render')
    return
  }
  void bandApply($, !badge.on)
}

async function bandApply($, share) {
  bandBusy = true
  bandConfirm = false
  $.ui.invalidate('ui.render')
  const body = { sessions: [{ key: badge.key, id: badge.sid, share }], roots: badge.root ? { [badge.key]: badge.root } : {} }
  try {
    // 共有を始めたときはその場で送るので、時間がかかることがある
    const r = await ccshare($, ['apply', '-'], JSON.stringify(body), 600000)
    if (r.exitCode !== 0) throw new Error(errorText(r))
    bandMsg = { kind: 'ok', text: share ? '共有しました' : '共有をやめました (このデバイスのデータはそのまま)' }
  } catch (err) {
    bandMsg = { kind: 'error', text: '切り替えられませんでした: ' + String(err.message || err).split('\n')[0] }
  }
  bandBusy = false
  await refreshBadge($)
  // 設定画面を開いていれば、その一覧も読み直す
  if (data) void load($)
}

// 帯の切り替えボタンと、その結果
function bandControls($, Text, Button) {
  if (!badge || !badge.setup || !badge.key) return []
  if (bandBusy) return [Text({ dimColor: true, children: [badge.on ? '共有をやめています…' : '共有しています…'] })]
  if (bandConfirm) {
    return [
      Text({ color: 'warning', children: ['共有先からこのセッションを消します (このデバイスのデータはそのまま)'] }),
      Button({ key: 'band-unshare', label: '共有しない', onPress: () => { void bandApply($, false) } }),
      Button({ key: 'band-cancel', label: 'やめる', onPress: () => { bandConfirm = false; $.ui.invalidate('ui.render') } }),
    ]
  }
  return [
    Button({ key: 'band-toggle', label: badge.on ? '共有しない' : '共有する', onPress: () => bandToggle($) }),
    ...(bandMsg ? [Text({ color: bandMsg.kind === 'ok' ? 'success' : 'error', children: [bandMsg.text] })] : []),
  ]
}

async function loadSessions($, key) {
  sessions[key] = 'loading'
  $.ui.invalidate('ui.render')
  try {
    const r = await ccshare($, ['choices', '--project', key, '--limit', '1000'])
    if (r.exitCode !== 0) throw new Error(errorText(r))
    sessions[key] = JSON.parse(r.stdout)
  } catch (err) {
    sessions[key] = { error: String(err.message || err) }
  }
  $.ui.invalidate('ui.render')
}

async function loadSections($) {
  sectionData = 'loading'
  $.ui.invalidate('ui.render')
  try {
    const r = await ccshare($, ['choices', '--sections'])
    if (r.exitCode !== 0) throw new Error(errorText(r))
    sectionData = JSON.parse(r.stdout)
  } catch (err) {
    sectionData = { error: String(err.message || err) }
  }
  $.ui.invalidate('ui.render')
}

async function save($) {
  if (busy || changeCount() === 0) return
  busy = true
  status = null
  $.ui.invalidate('ui.render')
  const sessionChanges = Object.entries(pending.sessions).map(([k, v]) => {
    const [key, id] = k.split('\n')
    return { key, id, share: v }
  })
  // まだリンクしていない作業フォルダは、このデバイスでの取り込み先も渡す
  const roots = {}
  for (const key of [...Object.keys(pending.projects), ...sessionChanges.map((c) => c.key)]) {
    const p = project(key)
    if (p && p.root) roots[key] = p.root
  }
  const pull = Object.entries(pending.pull).map(([key, v]) => {
    const p = project(key)
    const out = { key, sessions: Object.keys(v.sessions) }
    if (v.all !== undefined) out.all = v.all
    if (p && !p.pull) out.root = v.root !== undefined ? v.root : p.root || p.suggest
    return out
  })
  const body = { items: pending.items, projects: pending.projects, sessions: sessionChanges, roots, pull }
  try {
    // 新しく共有した作業フォルダはその場で送るので、時間がかかることがある
    const r = await ccshare($, ['apply', '-'], JSON.stringify(body), 600000)
    if (r.exitCode !== 0) throw new Error(errorText(r))
    pending = EMPTY()
    bandMsg = null
    status = { kind: 'ok', lines: ['保存しました。共有の設定は全デバイスに反映されます。', ...r.stdout.trim().split('\n').filter(Boolean)] }
    busy = false
    void refreshBadge($)
    await load($)
    return
  } catch (err) {
    status = { kind: 'error', lines: ['保存できませんでした: ' + (err.message || err), '変更は残っています。'] }
  }
  busy = false
  $.ui.invalidate('ui.render')
}

// 取り込んだセッションを Claude デスクトップアプリで開く (公式の claude --desktop --resume を ccshare open が呼ぶ)
async function openInDesktop($, x) {
  if (opening) return
  opening = x.id
  status = null
  $.ui.invalidate('ui.render')
  try {
    const r = await ccshare($, ['open', x.id], undefined, 120000)
    if (r.exitCode !== 0) throw new Error(errorText(r))
    status = { kind: 'ok', lines: ['デスクトップアプリで開きました: ' + (x.title || x.id.slice(0, 8)), 'アプリに切り替えると、続きから再開できます。左の一覧にも残ります。', ...notes(r)] }
  } catch (err) {
    status = { kind: 'error', lines: String(err.message || err).split('\n') }
  }
  opening = null
  $.ui.invalidate('ui.render')
}

// ccshare open の出力のうち、利用者に見せる注意 (ほかのデバイスで開いたまま など)
function notes(r) {
  return clean(r.stdout).split('\n').filter((l) => l.startsWith('注意: '))
}

// ほかのデバイスで開いたままのセッションの印
function activeNote(x) {
  return x && x.active ? x.active.device + ' で開いたまま (最後の応答 ' + x.active.ago + ')' : ''
}

// ---------------------------------------------------------------- 本文の検索

async function runSearch($) {
  const q = searchText.trim()
  if (!q) return
  searchRes = 'loading'
  $.ui.invalidate('ui.render')
  try {
    const args = ['search', '--json', '--limit', '30', ...(searchTools ? ['--tools'] : []), '--', ...q.split(/\s+/)]
    const r = await ccshare($, args, undefined, 180000)
    if (r.exitCode !== 0) throw new Error(errorText(r))
    searchRes = JSON.parse(r.stdout)
  } catch (err) {
    searchRes = { error: String(err.message || err) }
  }
  $.ui.invalidate('ui.render')
}

// ---------------------------------------------------------------- 分かれたセッション

async function loadForks($) {
  forks = 'loading'
  $.ui.invalidate('ui.render')
  try {
    const r = await ccshare($, ['compare', '--json'], undefined, 120000)
    if (r.exitCode !== 0) throw new Error(errorText(r))
    forks = JSON.parse(r.stdout)
  } catch (err) {
    forks = { error: String(err.message || err) }
  }
  $.ui.invalidate('ui.render')
}

// 残す版を選ぶ: ほかの版は手元のごみ箱に移し、共有先からも外す (ccshare compare --keep)
async function keepVersion($, id) {
  if (keepBusy) return
  keepBusy = id
  keepAsk = null
  status = null
  $.ui.invalidate('ui.render')
  try {
    const r = await ccshare($, ['compare', id, '--keep', id], undefined, 300000)
    if (r.exitCode !== 0) throw new Error(errorText(r))
    status = { kind: 'ok', lines: ['残すセッションを選びました。', ...clean(r.stdout).split('\n').filter(Boolean)] }
    keepBusy = null
    await loadForks($)
    return
  } catch (err) {
    status = { kind: 'error', lines: String(err.message || err).split('\n') }
  }
  keepBusy = null
  $.ui.invalidate('ui.render')
}

// ほかの PC で最近使ったセッション (共有先を最新にしてから読む)
async function loadRecent($) {
  recent = 'loading'
  $.ui.invalidate('ui.render')
  try {
    const r = await ccshare($, ['recent', '--limit', '8'], undefined, 120000)
    if (r.exitCode !== 0) throw new Error(errorText(r))
    recent = JSON.parse(r.stdout)
  } catch (err) {
    recent = { error: String(err.message || err) }
  }
  $.ui.invalidate('ui.render')
}

// ほかの PC のセッションの 1 行: 共有先にあれば「取り込んで開く」、まだ無ければ「共有を頼む」
function otherRow($, { Box, Text, Button }, dev, x) {
  let state, button
  if (x.stored) {
    state = x.behind ? '取り込み済み・新しい続きあり' : x.local ? '取り込み済み' : 'まだ取り込んでいません'
    if (x.stale) state += ' · アプリでの最新の続きは、' + dev + ' がまだ送っていません'
    button = Button({ key: 'pullopen-' + x.id, plain: true, label: opening === x.id ? '開いています…' : '取り込んで開く', onPress: () => { void pullAndOpen($, x) } })
  } else if (x.requested) {
    state = '共有を頼みました。' + dev + ' が次に同期すると取り込めます'
  } else {
    state = dev + ' で共有していません'
    button = Button({ key: 'request-' + x.id, plain: true, label: opening === x.id ? '頼んでいます…' : '共有を頼む', onPress: () => { void requestShare($, dev, x) } })
  }
  const meta = [x.last || '—', x.device || '', x.section ? 'セクション ' + x.section : '', shortKey(x.key), state]
  return Box({
    flexDirection: 'row',
    columnGap: 2,
    children: [
      Text({ children: [(x.title || '(題名なし)'), Text({ dimColor: true, children: ['  ' + meta.filter(Boolean).join(' · ')] }),
        ...(x.active ? [Text({ color: 'warning', children: ['  ' + activeNote(x) + '。両方で続けると 2 つに分かれます'] })] : [])] }),
      ...(button ? [button] : []),
    ],
  })
}

// まだ共有していないセッションの共有を、元のデバイスに頼む (相手が次に同期するときに送る)
async function requestShare($, dev, x) {
  if (opening) return
  opening = x.id
  status = null
  $.ui.invalidate('ui.render')
  try {
    const r = await ccshare($, ['request', x.id, '--project', x.key, '--device', dev], undefined, 300000)
    if (r.exitCode !== 0) throw new Error(errorText(r))
    status = { kind: 'ok', lines: [(x.title || x.id.slice(0, 8)) + ' の共有を ' + dev + ' に頼みました。', dev + ' で Claude Code を使うか、Claude が答えると送られ、ここから取り込めるようになります。'] }
    x.requested = true
  } catch (err) {
    status = { kind: 'error', lines: String(err.message || err).split('\n') }
  }
  opening = null
  $.ui.invalidate('ui.render')
}

// 取り込んで開く: 共有先から取り込み (取り込み済みなら最新にして)、このデバイスのセッションとしてデスクトップアプリで開く
async function pullAndOpen($, x) {
  if (opening) return
  opening = x.id
  status = null
  $.ui.invalidate('ui.render')
  try {
    const args = ['open', x.id, '--pull', '--project', x.key, '--take-files']
    if (!x.root && x.suggest) args.push('--root', x.suggest)
    const r = await ccshare($, args, undefined, 600000)
    if (r.exitCode !== 0) throw new Error(errorText(r))
    status = { kind: 'ok', lines: ['取り込んで、デスクトップアプリで開きました: ' + (x.title || x.id.slice(0, 8)), 'アプリに切り替えると、このデバイスのセッションとして続きから再開できます。', ...notes(r)] }
    opening = null
    await load($)
    return
  } catch (err) {
    status = { kind: 'error', lines: String(err.message || err).split('\n') }
  }
  opening = null
  $.ui.invalidate('ui.render')
}

// 作業中のファイルを引き継ぐ: ほかの PC のコミット前の変更 (git の無いフォルダはファイル) を、このデバイスの作業フォルダに重ねる
async function takeWorktree($, w, force) {
  if (opening) return
  const id = w.key + '|' + w.device
  opening = id
  status = null
  $.ui.invalidate('ui.render')
  try {
    const r = await ccshare($, ['worktree', 'take', '--project', w.key, '--from', w.device, '--json', ...(force ? ['--force'] : [])], undefined, 600000)
    if (r.exitCode !== 0) {
      const text = errorText(r)
      if (text.includes('--force')) wtForce = id
      throw new Error(text)
    }
    const out = JSON.parse(r.stdout)
    status = { kind: 'ok', lines: out.lines || ['引き継ぎました。'] }
    wtForce = null
    recent = undefined
  } catch (err) {
    status = { kind: 'error', lines: String(err.message || err).replace(/^ccshare: /, '').split('\n') }
  }
  opening = null
  $.ui.invalidate('ui.render')
}

function worktreeRow($, { Box, Text, Button }, w) {
  const id = w.key + '|' + w.device
  const busyNow = opening === id
  const buttons = [Button({ key: 'wt-' + id, plain: true, label: busyNow ? '引き継いでいます…' : '引き継ぐ', onPress: () => { void takeWorktree($, w, false) } })]
  if (wtForce === id && !busyNow) {
    buttons.push(Button({ key: 'wtf-' + id, plain: true, label: '手元の変更を退避して引き継ぐ', onPress: () => { void takeWorktree($, w, true) } }))
  }
  const meta = [w.time || '', w.device, w.branch && w.branch !== 'HEAD' ? 'ブランチ ' + w.branch : '', shortKey(w.key)]
  return Box({
    flexDirection: 'row',
    columnGap: 2,
    children: [
      Text({ children: [w.summary, Text({ dimColor: true, children: ['  ' + meta.filter(Boolean).join(' · ')] })] }),
      ...buttons,
    ],
  })
}

// ---------------------------------------------------------------- プラグインの更新

// 新しい版があるかを確かめる (12 時間以内に確かめていれば、その結果を使う)。失敗してもほかの機能は止めない
async function checkUpdate($, force) {
  if (upd === 'checking' || updating) return
  upd = 'checking'
  $.ui.invalidate('ui.render')
  try {
    const r = await ccshare($, ['update', '--check', '--json', ...(force ? ['--force'] : [])], undefined, 90000)
    if (r.exitCode !== 0) throw new Error(errorText(r))
    upd = JSON.parse(r.stdout)
  } catch (err) {
    upd = { current: myVersion, error: '新しい版を確かめられませんでした: ' + String(err.message || err) }
  }
  $.ui.invalidate('ui.render')
}

// 利用者がボタンを押したときだけ更新する (公式の claude plugin marketplace update / claude plugin update)
async function runUpdate($) {
  if (updating) return
  updating = true
  updated = null
  $.ui.invalidate('ui.render')
  try {
    const r = await ccshare($, ['update', '--json'], undefined, 600000)
    if (r.exitCode !== 0) throw new Error(errorText(r))
    updated = JSON.parse(r.stdout)
    if (updated.updated && upd && typeof upd === 'object') upd = { ...upd, update: false, installed_version: updated.new }
  } catch (err) {
    updated = { error: String(err.message || err).split('\n') }
  }
  updating = false
  $.ui.invalidate('ui.render')
}

// 更新した版をこのセッションで使う (/reload-plugins)。この画面も新しい版で開き直る
async function reloadPlugins($) {
  try {
    await $.command.run({ command: 'reload-plugins' })
  } catch (err) {
    updated = { ...(updated || {}), error: ['自動で反映できませんでした: ' + String(err.message || err), '入力欄で /reload-plugins と打つか、アプリを開き直してください。'] }
    $.ui.invalidate('ui.render')
  }
}

// 旧名の古い版 (自動同期が二重に動く) を外す
async function removeLegacy($) {
  if (legacy === 'busy') return
  legacy = 'busy'
  $.ui.invalidate('ui.render')
  try {
    const r = await ccshare($, ['migrate', '--json'], undefined, 300000)
    if (r.exitCode !== 0) throw new Error(errorText(r))
    legacy = { ok: true, lines: [JSON.parse(r.stdout).message] }
    if (upd && typeof upd === 'object') upd = { ...upd, legacy: [] }
  } catch (err) {
    legacy = { ok: false, lines: String(err.message || err).split('\n') }
  }
  $.ui.invalidate('ui.render')
}

const legacyLeft = () => !!(upd && typeof upd === 'object' && upd.legacy && upd.legacy.length)

// 新しい版があるか / 更新済みで反映待ちか
const updateReady = () => !!(upd && typeof upd === 'object' && upd.update)
const reloadReady = () => !!((updated && updated.updated) || (upd && typeof upd === 'object' && upd.installed_version && !upd.update))
const pendingVersion = () => (updated && updated.new) || (upd && upd.installed_version)

// ---------------------------------------------------------------- 変更の管理

function changeCount() {
  return (
    Object.keys(pending.items).length + Object.keys(pending.projects).length + Object.keys(pending.sessions).length +
    Object.values(pending.pull).reduce((n, v) => n + Object.keys(v.sessions).length + (v.all !== undefined ? 1 : 0), 0)
  )
}

function pullEntry(key) {
  if (!pending.pull[key]) pending.pull[key] = { root: undefined, all: undefined, sessions: {} }
  return pending.pull[key]
}

// 何も変えていない取り込みの指定は消す (フォルダだけ書き換えたものも、選ぶまでは変更に数えない)
function tidyPull(key) {
  const v = pending.pull[key]
  if (v && v.all === undefined && !Object.keys(v.sessions).length && v.root === undefined) delete pending.pull[key]
}

function removals() {
  return (
    Object.values(pending.items).filter((v) => !v).length +
    Object.values(pending.projects).filter((v) => v === 'none').length +
    Object.values(pending.sessions).filter((v) => !v).length
  )
}

function project(key) {
  return data ? data.projects.find((p) => p.key === key) : undefined
}

// 保存前の変更も含めた、作業フォルダの共有のしかた: all / some / none
function projectMode(p) {
  const m = pending.projects[p.key] || p.mode
  if (m === 'none' && Object.entries(pending.sessions).some(([k, v]) => v && k.startsWith(p.key + '\n'))) return 'some'
  return m
}

// セッションを個別に切り替える前の状態 (作業フォルダの切り替えを反映したもの)
function sessionBase(p, s) {
  const m = pending.projects[p.key] || p.mode
  if (m === 'all') return !s.excluded
  if (m === 'some') return s.on
  return false
}

function setProject(p, mode) {
  setPending('projects', p.key, mode, p.mode)
  for (const k of Object.keys(pending.sessions)) if (k.startsWith(p.key + '\n')) delete pending.sessions[k]
}

// 元の値に戻したら変更から外す
function setPending(group, key, value, original) {
  if (value === original) delete pending[group][key]
  else pending[group][key] = value
}

function shortKey(key) {
  const parts = key.split('/')
  return parts[parts.length - 1] || key
}

// ---------------------------------------------------------------- 画面

export function register(on) {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'session-sync-settings',
      description: 'session-sync: 共有する作業フォルダ・セッションや、取り込むセッションを選ぶ設定画面を開く',
    })
    const r = await next(e)
    sessionCwd = (r && r.cwd) || e.cwd || null
    try {
      myVersion = JSON.parse(await $.fs.read($.plugin.root + '/.claude-plugin/plugin.json')).version
    } catch (err) {
      myVersion = null
    }
    void refreshBadge($).then(() => checkUpdate($, false))
    return r
  })



  on('command.run', { command: 'session-sync-settings' }, async ($) => {
    await openSettings($)
    return {}
  })

  // 入力欄の上の帯: このセッションの共有の状態と、設定画面を開くボタン (コマンドを打たずに開ける)
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    return Box({
      flexDirection: 'row',
      columnGap: 2,
      children: [
        Text({ dimColor: true, children: ['session-sync'] }),
        ...badgeText(Text),
        ...bandControls($, Text, Button),
        ...(legacyLeft() ? [Text({ color: 'warning', children: ['古い session-share も入っています (自動同期が二重に動きます)'] })] : []),
        ...(reloadReady()
          ? [Text({ color: 'warning', children: ['v' + pendingVersion() + ' に更新済み (/reload-plugins で反映)'] })]
          : updateReady()
          ? [Text({ color: 'warning', children: ['新しい版 v' + upd.latest + ' があります'] })]
          : []),
        Button({ key: 'open-settings', label: updateReady() ? '設定を開いて更新する' : '共有の設定を開く', onPress: () => { void openSettings($) } }),
      ],
    })
  })

  // セッションの上で右クリックしたときのメニュー (デスクトップアプリ)
  on('ui.render', { component: 'ContextMenu' }, async ($, e, next) => {
    const { Button, Text } = $.ui.resolve(e)
    return Button({
      key: 'open-settings',
      onPress: () => { void openSettings($) },
      children: ['session-sync の設定を開く', Text({ dimColor: true, children: ['共有するセッションや、取り込むセッションを選ぶ'] })],
    })
  })

  on('ui.render', { component: 'Pane' }, async ($, e, next) => {
    if (e.requestId !== PANE && e.requestId !== LEGACY_PANE) return next(e)
    const { Box, Text, Button, Input, Select, Progress } = $.ui.resolve(e)
    const redraw = () => $.ui.invalidate('ui.render')
    const term = e.surface === 'terminal'
    const mark = (yes) => (term ? (yes ? '[x] ' : '[ ] ') : yes ? '☑ ' : '☐ ')
    const modeMark = (m) => (m === 'some' ? (term ? '[-] ' : '◩ ') : mark(m === 'all'))
    const MODE_LABEL = { all: 'すべてのセッションを共有', some: '選んだセッションだけ共有', none: '共有していません' }
    const changedTag = (yes) => (yes ? [Text({ color: 'warning', children: ['  変更'] })] : [])

    const tabButton = (name, label, hotkey) =>
      Button({
        key: 'tab-' + name,
        label,
        hotkey,
        plain: true,
        dimColor: tab !== name,
        onPress: () => {
          tab = name
          redraw()
        },
      })

    const INDENT = term ? '    ' : '\u3000\u3000'
    const folderName = (p) => {
      const path = p.root || Object.values(p.devices || {})[0] || ''
      const name = path.split(/[\\/]/).filter(Boolean).pop() || shortKey(p.key)
      return name === shortKey(p.key) ? name : name + ' (' + shortKey(p.key) + ')'
    }
    const foldButton = (group, key, open) =>
      Button({
        key: 'fold-' + group + '-' + key,
        plain: true,
        label: open ? (term ? 'v' : '▾') : term ? '>' : '▸',
        onPress: () => {
          if (open) expanded[group].delete(key)
          else expanded[group].add(key)
          redraw()
        },
      })
    const filterInput = () =>
      Input({
        key: 'filter',
        label: '絞り込み',
        placeholder: '開いた' + (tab === 'share' && groupBy === 'section' ? 'セクション' : '作業フォルダ') + 'のセッションを、題名や ID の一部で絞り込む',
        value: filter,
        onInput: (value) => {
          filter = value
          redraw()
        },
        onSubmit: (value) => {
          filter = value
          redraw()
        },
      })
    // 開いた作業フォルダのセッションを並べる (rowFn で 1 行を作る、keep で並べるものを選ぶ)
    const sessionRows = (key, rowFn, keep = () => true) => {
      const list = sessions[key]
      if (list === undefined) void loadSessions($, key)
      if (list === undefined || list === 'loading') {
        rows.push(Progress({ label: 'セッションを読み込んでいます…' }))
        return
      }
      if (list.error) {
        rows.push(Text({ color: 'error', children: [INDENT + 'セッションを読み込めませんでした: ' + list.error] }))
        return
      }
      const q = filter.trim().toLowerCase()
      const hit = list.sessions.filter((x) => keep(x) && (!q || (x.title || '').toLowerCase().includes(q) || x.id.includes(q)))
      // 自動で作られたセッション (ほかのプラグインが要約のために裏で作ったものなど) は、既定では隠す
      const autoCount = hit.filter((x) => x.auto).length
      const all = showAuto ? hit : hit.filter((x) => !x.auto)
      const autoToggle = () =>
        autoCount
          ? [
              Button({
                key: 'auto-' + key,
                plain: true,
                label: INDENT + (showAuto ? '自動で作られたセッション (' + autoCount + ' 件) を隠す' : '自動で作られたセッション ' + autoCount + ' 件を表示 (要約用にほかのプラグインが作ったものなど。共有先には送りません)'),
                onPress: () => {
                  showAuto = !showAuto
                  redraw()
                },
              }),
            ]
          : []
      if (!all.length) {
        rows.push(Text({ dimColor: true, children: [INDENT + (q ? '当てはまるセッションはありません。' : 'セッションはありません。')] }))
        rows.push(...autoToggle())
        return
      }
      const limit = shown[key] || PAGE
      for (const x of all.slice(0, limit)) rows.push(rowFn(x))
      if (all.length > limit) {
        rows.push(
          Button({
            key: 'more-' + key,
            plain: true,
            label: INDENT + 'さらに表示 (残り ' + (all.length - limit) + ' 件)',
            onPress: () => {
              shown[key] = limit + PAGE * 2
              redraw()
            },
          }),
        )
      }
      rows.push(...autoToggle())
    }

    // このデバイスにあるセッションの行の横に「デスクトップアプリで開く」を置く
    const withOpen = (x, row) =>
      x.local
        ? Box({
            flexDirection: 'row',
            columnGap: 2,
            children: [
              row,
              Button({
                key: 'open-' + x.id,
                plain: true,
                label: opening === x.id ? '開いています…' : 'デスクトップアプリで開く',
                onPress: () => { void openInDesktop($, x) },
              }),
            ],
          })
        : row
    // 共有タブのセッションの 1 行 (作業フォルダごと・セクションごとの両方で使う)
    const shareSessionRow = (p, x, extra = '') => {
      const k = x.key ? x.key + '\n' + x.id : p.key + '\n' + x.id
      const base = p ? sessionBase(p, x) : x.on
      const cur = k in pending.sessions ? pending.sessions[k] : base
      const where2 = [x.local ? 'このデバイス' : '', x.shared ? '共有先' : ''].filter(Boolean).join('・')
      return withOpen(x, Button({
        key: 'session-' + x.id,
        plain: true,
        onPress: () => {
          setPending('sessions', k, !cur, base)
          redraw()
        },
        children: [
          INDENT + mark(cur) + (x.title || '(題名なし)'),
          Text({ dimColor: true, children: ['  ' + [x.last || '—', extra || (x.section ? 'セクション ' + x.section : ''), x.id.slice(0, 8), where2, x.size].filter(Boolean).join(' · ')] }),
          ...(x.active ? [Text({ color: 'warning', children: ['  ' + activeNote(x)] })] : []),
          ...changedTag(k in pending.sessions),
        ],
      }))
    }
    // セッションを今の (保存前の変更も含めた) 共有の有無にする
    const sessionOn = (x) => {
      const k = x.key + '\n' + x.id
      if (k in pending.sessions) return pending.sessions[k]
      const p = project(x.key)
      return p ? sessionBase(p, x) : x.on
    }
    const groupByButtons = () =>
      Box({
        flexDirection: 'column',
        children: [Text({ bold: true, children: ['まとめ方'] }), groupByRow()],
      })
    const groupByRow = () =>
      Box({
        flexDirection: 'row',
        columnGap: 2,
        children: [
          ...[
            ['folder', '作業フォルダごと', '4'],
            ['section', 'セクションごと', '5'],
          ].map(([id, label, hotkey]) =>
            Button({
              key: 'group-' + id,
              hotkey,
              plain: true,
              onPress: () => {
                groupBy = id
                redraw()
              },
              children: [(groupBy === id ? '(•) ' : '( ) ') + label],
            }),
          ),
        ],
      })

    // 旧名の古い版が残っているときのお知らせと、外すボタン
    const legacyRows = () => {
      if (legacy === 'busy') return [Progress({ label: '古い session-share を外しています… (claude plugin uninstall)' })]
      if (legacy && legacy.ok) {
        return [
          Box({ flexDirection: 'row', columnGap: 2, children: [
            Text({ color: 'success', children: [legacy.lines[0]] }),
            Button({ key: 'reload-legacy', label: '今すぐ反映する', variant: 'primary', onPress: () => { void reloadPlugins($) } }),
          ] }),
        ]
      }
      if (!legacyLeft()) return []
      return [
        Box({ flexDirection: 'row', columnGap: 2, children: [
          Text({ color: 'warning', children: ['旧名の session-share (' + upd.legacy.join(', ') + ') も入っていて、自動同期が二重に動きます。'] }),
          Button({ key: 'remove-legacy', label: '古い session-share を外す', variant: 'primary', onPress: () => { void removeLegacy($) } }),
        ] }),
        Text({ dimColor: true, children: ['外しても、共有の設定・鍵・セッションはそのままです (session-sync が同じものを使います)。'] }),
        ...(legacy && !legacy.ok ? legacy.lines.map((l) => Text({ color: 'error', children: [l] })) : []),
      ]
    }

    // いちばん上の行: 版と、新しい版のお知らせ・更新ボタン
    const updateBox = () => [...legacyRows(), ...updateRows()]
    const updateRows = () => {
      const cur = 'session-sync v' + ((upd && upd.current) || myVersion || '?')
      const row = (children) => Box({ flexDirection: 'row', columnGap: 2, children })
      const lines = []
      if (updating) return [Progress({ label: '更新しています… (claude plugin update)' })]
      if (updated && updated.error) for (const l of updated.error) lines.push(Text({ color: 'error', children: [l] }))
      if (reloadReady()) {
        return [
          row([
            Text({ color: 'success', children: ['v' + pendingVersion() + ' に更新しました。'] }),
            Button({ key: 'reload-plugins', label: '今すぐ反映する', variant: 'primary', onPress: () => { void reloadPlugins($) } }),
          ]),
          Text({ dimColor: true, children: ['「今すぐ反映する」は入力欄で /reload-plugins と打つのと同じです。反映されないときは、アプリを開き直してください。'] }),
          ...lines,
        ]
      }
      if (upd === null || upd === 'checking') return [row([Text({ dimColor: true, children: [cur] }), Progress({ label: '新しい版を確かめています…' })]), ...lines]
      if (upd.error) {
        return [
          row([
            Text({ dimColor: true, children: [cur + ' · ' + (upd.installed === false ? upd.error : '新しい版を確かめられませんでした (オフラインかもしれません)')] }),
            ...(upd.installed === false ? [] : [Button({ key: 'check-update', plain: true, label: 'もう一度確かめる', onPress: () => { void checkUpdate($, true) } })]),
          ]),
          ...lines,
        ]
      }
      if (!upd.update) {
        return [row([Text({ dimColor: true, children: [cur + ' (最新)'] }), Button({ key: 'check-update', plain: true, label: '新しい版を確かめる', onPress: () => { void checkUpdate($, true) } })]), ...lines]
      }
      return [
        row([
          Text({ color: 'warning', children: ['新しい版 v' + upd.latest + ' があります (今は v' + upd.current + ')'] }),
          ...(upd.claude ? [Button({ key: 'run-update', label: '更新する', variant: 'primary', onPress: () => { void runUpdate($) } })] : []),
        ]),
        upd.claude
          ? Text({ dimColor: true, children: ['更新しても、共有の設定やセッションはそのままです。'] })
          : Text({ dimColor: true, children: ['claude コマンドが見つからないので、ここからは更新できません。ターミナル (Windows は PowerShell) で「claude plugin marketplace update ' + upd.marketplace + '」と「claude plugin update ' + upd.plugin + '」を実行し、入力欄で /reload-plugins と打ってください。claude コマンドは https://code.claude.com/docs/en/setup から入れられます。'] }),
        ...lines,
      ]
    }

    // デバイスと設定の復元のタブ
    const devRows = () => {
      const out = []
      const dim = (t) => Text({ dimColor: true, children: [t] })
      const row = (children) => Box({ flexDirection: 'row', columnGap: 2, children })
      if (devs === null) void loadDevices($)
      out.push(Text({ bold: true, children: ['この共有先を使っているデバイス'] }))
      if (devs === null || devs === 'loading') out.push(Progress({ label: 'デバイスの一覧を読み込んでいます…' }))
      else if (devs.error) out.push(Text({ color: 'error', children: ['読み込めませんでした: ' + devs.error] }))
      else if (!devs.devices.length) out.push(dim('まだ記録がありません。'))
      else {
        out.push(dim('最後に送った時刻は、そのデバイスが最後に共有先へ送ったときです (この PC の時刻)。登録解除しても、共有したセッションは消えません。'))
        for (const d of devs.devices) {
          const info = [d.os || 'OS 不明', d.version ? 'v' + d.version : '', d.projects ? '作業フォルダ ' + d.projects : '', d.sessions ? '送ったセッション ' + d.sessions : ''].filter(Boolean).join(' · ')
          const confirming = devConfirm && devConfirm.kind === 'remove' && devConfirm.name === d.device
          out.push(row([
            Text({ bold: d.me, children: [(d.me ? '● ' : '　 ') + d.device + (d.me ? ' (このデバイス)' : '')] }),
            Text({ dimColor: !d.idle, color: d.idle ? 'warning' : undefined, children: ['最後に送った時刻 ' + (localTime(d.last) || '不明') + (d.idle ? ' (' + devs.idle_days + ' 日以上使っていません)' : '')] }),
            dim(info),
            ...(d.me || devBusy ? [] : confirming
              ? [Button({ key: 'dev-rm-yes-' + d.id, label: '登録解除する', variant: 'primary', onPress: () => { void devAction($, d.device + ' を登録解除しています…', ['devices', 'remove', d.device]) } }),
                 Button({ key: 'dev-rm-no-' + d.id, label: 'やめる', onPress: () => { devConfirm = null; redraw() } })]
              : [Button({ key: 'dev-rm-' + d.id, plain: true, label: '登録解除…', onPress: () => { devConfirm = { kind: 'remove', name: d.device }; redraw() } })]),
          ]))
          if (confirming) out.push(Text({ color: 'warning', children: ['　 ' + d.device + ' の記録 (アプリの一覧・作業フォルダの場所など) を共有先から消します。そのデバイスでまた同期すると、自動でまた登録されます。'] }))
        }
      }
      out.push(Text({ bold: true, children: ['設定を元に戻す'] }))
      if (backups === null || backups === 'loading') out.push(Progress({ label: '控えを読み込んでいます…' }))
      else if (backups.error) out.push(Text({ color: 'error', children: ['読み込めませんでした: ' + backups.error] }))
      else if (!backups.backups.length) out.push(dim('元に戻せる控えはまだありません。ほかのデバイスの設定を取り込んで書き換えるときに、前の状態を控えます。'))
      else {
        out.push(dim('取り込みで書き換える前の設定に戻します。戻す前の状態も控えるので、戻したこともまた戻せます。'))
        if (backups.held) out.push(Text({ color: 'warning', children: ['今は ' + localTime(backups.held.at) + ' に戻した設定のままにしています。ほかのデバイスで設定が変わると、また取り込みます。'] }))
        for (const b of backups.backups.slice(0, 10)) {
          const what = [...b.items, ...b.created.map((c) => c + ' (取り込みで追加されたものを消す)')].join(', ')
          const confirming = devConfirm && devConfirm.kind === 'restore' && devConfirm.id === b.id
          out.push(row([
            Text({ children: [localTime(b.at) + '  ' + (b.reason === 'restore' ? '戻す前の状態' : '取り込みの前')] }),
            dim(what),
            ...(devBusy ? [] : confirming ? [] : [Button({ key: 'restore-' + b.id, plain: true, label: 'この状態に戻す…', onPress: () => { devConfirm = { kind: 'restore', id: b.id }; redraw() } })]),
          ]))
          if (confirming) {
            if (b.kind === 'mcp') out.push(Text({ color: 'warning', children: ['　 MCP の設定をこの状態に戻します。次に送るとき、ほかのデバイスにも送られます。'] }))
            else out.push(Text({ color: 'warning', children: ['　 このデバイスだけ戻すと、ほかのデバイスで設定が変わるまでは、取り込みで上書きしません。'] }))
            out.push(row([
              Button({ key: 'restore-yes-' + b.id, label: b.kind === 'mcp' ? '戻す' : 'このデバイスだけ戻す', variant: 'primary', onPress: () => { void devAction($, '設定を戻しています…', ['restore', b.id]) } }),
              ...(b.kind === 'mcp' ? [] : [Button({ key: 'restore-share-' + b.id, label: '戻して、ほかのデバイスにも送る', onPress: () => { void devAction($, '設定を戻して送っています…', ['restore', b.id, '--share']) } })]),
              Button({ key: 'restore-no-' + b.id, label: 'やめる', onPress: () => { devConfirm = null; redraw() } }),
            ]))
          }
        }
      }
      if (devBusy) out.push(Progress({ label: devBusy }))
      if (devMsg) {
        out.push(Box({
          flexDirection: 'column',
          children: devMsg.lines.map((l, i) => (devMsg.kind === 'error' ? Text({ color: 'error', children: [l] }) : Text({ color: i === 0 ? 'success' : undefined, dimColor: i > 0, children: [l] }))),
        }))
      }
      return out
    }

    // 暗号化のタブ
    const encRows = () => {
      const out = []
      const dim = (t) => Text({ dimColor: true, children: [t] })
      const row = (children) => Box({ flexDirection: 'row', columnGap: 2, children })
      if (enc === null || enc === 'loading') return [Progress({ label: '暗号化の状態を読み込んでいます…' })]
      if (enc.error) return [Text({ color: 'error', children: ['暗号化の状態を読み込めませんでした: ' + enc.error] })]
      if (!enc.setup) return [dim('先に初期設定 (/session-sync:setup) をしてください。')]
      out.push(Text({ bold: true, children: ['共有先の暗号化: ' + (enc.on ? 'オン' : 'オフ')] }))
      out.push(dim('暗号化すると、共有先 (GitHub やクラウドドライブ) には暗号文だけを置きます。鍵は各デバイスにだけ置き、共有先には置きません。'))
      out.push(dim('暗号化するもの: セッションの本文と題名、作業フォルダの名前とパス、セクション名、メモリ、プラン、共有する設定、共有の設定、ファイルの名前'))
      out.push(dim('暗号化しないもの: 暗号化していることと鍵の指紋、ファイルの数とおおよその大きさ、更新した日時'))
      if (enc.on) {
        const mine = !enc.has_key ? 'このデバイスに鍵がありません' : enc.key_matches === false ? 'このデバイスの鍵は、共有先の鍵と違います' : 'このデバイスに鍵があります'
        out.push(Text({ color: enc.has_key && enc.key_matches !== false ? 'success' : 'warning', children: [mine + ' (共有先の鍵の指紋 ' + enc.key_id + ')'] }))
      }
      if (encBusy) return [...out, Progress({ label: encBusy })]
      if (!enc.library) {
        out.push(Text({ color: 'warning', children: ['暗号化に使うライブラリ (cryptography) がこのデバイスにありません。'] }))
        out.push(Button({ key: 'enc-install', label: 'ライブラリを入れる (pip)', variant: 'primary', onPress: () => { void encAction($, 'ライブラリを入れています…', ['install']) } }))
      } else if (enc.on && (!enc.has_key || enc.key_matches === false)) {
        out.push(dim('暗号化をオンにしたデバイスの「鍵を表示」で出る鍵 (ccsk1- で始まる文字列) を入れてください。'))
        out.push(Input({ key: 'enc-key', label: '鍵', placeholder: 'ccsk1-xxxxx-xxxxx-…', value: keyInput, onInput: (v) => { keyInput = v; redraw() }, onSubmit: (v) => { keyInput = v; redraw() } }))
        out.push(Button({ key: 'enc-import', label: '鍵を取り込む', variant: 'primary', onPress: () => { const k = keyInput; keyInput = ''; void encAction($, '鍵を確かめています…', ['import', '--file', '-'], k) } }))
      } else if (!enc.on) {
        if (encConfirm === 'on') {
          out.push(Text({ color: 'warning', children: ['暗号化をオンにすると、新しい鍵をこのデバイスに作ります。鍵をなくすと、共有先のデータはだれにも (あなたにも) 読めなくなります。'] }))
          out.push(Text({ color: 'warning', children: ['ほかのデバイスは、プラグインを v0.17.0 以降に更新して鍵を取り込むまで同期できません。'] }))
          out.push(row([
            Button({ key: 'enc-on-yes', label: '暗号化をオンにする', variant: 'primary', onPress: () => { void encAction($, '暗号化しています…', ['on']) } }),
            Button({ key: 'enc-cancel', label: 'やめる', onPress: () => { encConfirm = null; redraw() } }),
          ]))
        } else {
          out.push(Button({ key: 'enc-on', label: '暗号化をオンにする…', onPress: () => { encConfirm = 'on'; redraw() } }))
        }
      } else {
        if (shownKey) {
          out.push(Text({ color: 'warning', children: [shownKey] }))
          out.push(dim('この鍵を、パスワード管理アプリなどに控えてください。ほかのデバイスでは、この画面の「暗号化」で入れます。チャットやメールには貼らないでください。'))
          out.push(Button({ key: 'enc-hide', label: '鍵を隠す', onPress: () => { shownKey = null; redraw() } }))
        } else {
          out.push(Button({ key: 'enc-show', label: '鍵を表示', onPress: () => { void showKey($) } }))
        }
        if (encConfirm === 'squash') {
          out.push(Text({ color: 'warning', children: ['git の履歴を 1 つにまとめ直し、暗号化する前の平文の履歴を共有先から外します。元に戻せません。'] }))
          out.push(row([
            Button({ key: 'enc-squash-yes', label: '履歴を作り直す', variant: 'primary', onPress: () => { void encAction($, '履歴を作り直しています…', ['on', '--squash']) } }),
            Button({ key: 'enc-cancel', label: 'やめる', onPress: () => { encConfirm = null; redraw() } }),
          ]))
        } else if (encConfirm === 'off') {
          out.push(Text({ color: 'warning', children: ['共有先を平文に戻します。ほかのデバイスも、次の同期から平文で送ります。'] }))
          out.push(row([
            Button({ key: 'enc-off-yes', label: '暗号化をやめる', onPress: () => { void encAction($, '平文に戻しています…', ['off']) } }),
            Button({ key: 'enc-cancel', label: 'やめる', onPress: () => { encConfirm = null; redraw() } }),
          ]))
        } else {
          out.push(row([
            ...(enc.backend === 'git' ? [Button({ key: 'enc-squash', plain: true, label: '暗号化する前の履歴を消す…', onPress: () => { encConfirm = 'squash'; redraw() } })] : []),
            Button({ key: 'enc-off', plain: true, label: '暗号化をやめる…', onPress: () => { encConfirm = 'off'; redraw() } }),
          ]))
        }
      }
      if (encMsg) {
        out.push(Box({
          flexDirection: 'column',
          children: encMsg.lines.map((l, i) => (encMsg.kind === 'error' ? Text({ color: 'error', children: [l] }) : Text({ color: i === 0 ? 'success' : undefined, dimColor: i > 0, children: [l] }))),
        }))
      }
      return out
    }

    // 検索タブ: セッションの本文 (依頼と答え) から探す。このデバイスのものは開き、共有先だけのものは取り込んで開く
    const searchRows = () => {
      const out = []
      out.push(Text({ dimColor: true, children: ['このデバイスのセッションと、共有先にある (まだ取り込んでいない) セッションの本文から探します。言葉を空白で区切ると、すべてを含むセッションを探します。'] }))
      out.push(Input({
        key: 'search',
        label: '本文を検索',
        placeholder: '例: 締め日 billing.py (Enter で検索)',
        value: searchText,
        onInput: (value) => { searchText = value; redraw() },
        onSubmit: (value) => { searchText = value; void runSearch($) },
      }))
      out.push(Box({ flexDirection: 'row', columnGap: 2, children: [
        Button({ key: 'search-run', label: searchRes === 'loading' ? '探しています…' : '検索', variant: 'primary', onPress: () => { void runSearch($) } }),
        Button({ key: 'search-tools', plain: true, label: mark(searchTools) + 'ツールの入出力 (コマンドやファイルの中身) も探す', onPress: () => { searchTools = !searchTools; redraw() } }),
      ] }))
      if (searchRes === 'loading') out.push(Progress({ label: 'セッションの本文を探しています…' }))
      else if (searchRes && searchRes.error) out.push(Text({ color: 'error', children: ['探せませんでした: ' + searchRes.error] }))
      else if (searchRes) {
        const list = searchRes.sessions || []
        out.push(Text({ bold: true, children: [list.length ? '「' + searchRes.query + '」を含むセッション: ' + searchRes.total + ' 件' + (searchRes.total > list.length ? ' (新しい ' + list.length + ' 件)' : '') : '「' + searchRes.query + '」を含むセッションは見つかりませんでした。'] }))
        const ROLE = { user: '依頼', assistant: '答え', tool: 'ツール' }
        for (const x of list) {
          const where = x.local ? 'このデバイス' : '共有先' + (x.device ? ' (' + x.device + ')' : '')
          const button = x.local
            ? Button({ key: 'sopen-' + x.id, plain: true, label: opening === x.id ? '開いています…' : 'デスクトップアプリで開く', onPress: () => { void openInDesktop($, x) } })
            : x.key
            ? Button({ key: 'spull-' + x.id, plain: true, label: opening === x.id ? '開いています…' : '取り込んで開く', onPress: () => { void pullAndOpen($, x) } })
            : null
          out.push(Box({ flexDirection: 'row', columnGap: 2, children: [
            Box({ flexDirection: 'column', children: [
              Text({ children: [(x.title || '(題名なし)'), Text({ dimColor: true, children: ['  ' + [x.last || '—', where, x.key ? shortKey(x.key) : '', x.id.slice(0, 8), x.hits + ' 件'].filter(Boolean).join(' · ')] })] }),
              ...(x.snippet ? [Text({ dimColor: true, children: [INDENT + (ROLE[x.role] || '') + ': ' + x.snippet] })] : []),
            ] }),
            ...(button ? [button] : []),
          ] }))
        }
      }
      return out
    }

    // 分かれたセッションタブ: 両方の PC で続けて 2 つに分かれたセッションを比べ、残すほうを選ぶ
    const forkRows = () => {
      const out = []
      out.push(Text({ dimColor: true, children: ['同じセッションを 2 つの PC で続けると、取り込むときに相手側の版を別のセッションとして置きます。どこから違うかを見て、残すほうを選べます (ほかの版は手元のごみ箱 ~/.ccshare/trash に移し、共有先からも外します)。'] }))
      if (forks === undefined) void loadForks($)
      if (forks === undefined || forks === 'loading') {
        out.push(Progress({ label: '分かれたセッションを探しています…' }))
        return out
      }
      if (forks.error) {
        out.push(Text({ color: 'error', children: ['読み込めませんでした: ' + forks.error] }))
        return out
      }
      if (!forks.groups.length) out.push(Text({ children: ['分かれたセッションはありません。'] }))
      for (const g of forks.groups) {
        out.push(Text({ bold: true, children: [(g.title || '(題名なし)') + ' — ' + g.sessions.length + ' つの版'] }))
        const lc = g.last_common
        out.push(Text({ dimColor: true, children: [lc ? '最初から ' + g.common + ' 件は同じです。分かれる直前: ' + lc.at + ' ' + (lc.role === 'user' ? '依頼' : '答え') + '「' + lc.text.slice(0, 60) + '」' : '共通のメッセージはありません。'] }))
        for (const s of g.sessions) {
          const meta = [s.last || '—', '分かれてから ' + s.after + ' 件', s.origin, s.pushed_by ? '最後に送ったデバイス ' + s.pushed_by : '', s.id.slice(0, 8)]
          const asking = keepAsk && keepAsk.id === s.id
          out.push(Box({ flexDirection: 'row', columnGap: 2, children: [
            Box({ flexDirection: 'column', children: [
              Text({ children: [INDENT + (s.prompts[0] ? '依頼「' + s.prompts[0].slice(0, 50) + '」' : '(分かれてからの依頼なし)'), Text({ dimColor: true, children: ['  ' + meta.filter(Boolean).join(' · ')] })] }),
              ...s.prompts.slice(1).map((p) => Text({ dimColor: true, children: [INDENT + INDENT + '依頼: ' + p.slice(0, 70)] })),
              ...(s.last_text ? [Text({ dimColor: true, children: [INDENT + INDENT + '最後の答え: ' + s.last_text.slice(0, 70)] })] : []),
              ...(s.active ? [Text({ color: 'warning', children: [INDENT + INDENT + activeNote(s)] })] : []),
              ...(s.open_here ? [Text({ color: 'warning', children: [INDENT + INDENT + 'このデバイスで開いているかもしれません'] })] : []),
            ] }),
            asking
              ? Box({ flexDirection: 'row', columnGap: 1, children: [
                  Button({ key: 'keep-yes-' + s.id, label: 'これだけ残す', variant: 'primary', onPress: () => { void keepVersion($, s.id) } }),
                  Button({ key: 'keep-no-' + s.id, label: 'やめる', onPress: () => { keepAsk = null; redraw() } }),
                ] })
              : Button({ key: 'keep-' + s.id, plain: true, label: keepBusy === s.id ? '整理しています…' : 'これを残す…', onPress: () => { keepAsk = { id: s.id }; redraw() } }),
          ] }))
          if (asking) out.push(Text({ color: 'warning', children: [INDENT + 'ほかの ' + (g.sessions.length - 1) + ' つの版を手元のごみ箱に移し、共有先からも外します (ごみ箱から戻せます)。'] }))
        }
      }
      out.push(Button({ key: 'forks-reload', plain: true, label: '探し直す', onPress: () => { void loadForks($) } }))
      return out
    }

    const rows = []
    if (term && !e.props.isFocused) {
      rows.push(Text({ dimColor: true, children: ['Ctrl+X → Tab でこの画面を操作 (入力欄の上の帯に移ったら、もう一度 Ctrl+X → Tab)。Tab で移動、Enter で切り替え、Esc で入力欄に戻る'] }))
    }

    // /reload-plugins で新しい版に入れ替わった直後は、まだ何も読んでいない
    if (!data && !loading && !status) void load($)
    if (upd === null) void checkUpdate($, false)
    if (data && loading && !busy) rows.push(Progress({ label: '読み込み直しています…' }))
    if (tab === 'encrypt') {
      rows.push(...encRows())
    } else if (tab === 'search') {
      rows.push(...searchRows())
    } else if (tab === 'forks') {
      rows.push(...forkRows())
    } else if (tab === 'devices') {
      rows.push(...devRows())
    } else if (!data) {
      rows.push(loading ? Progress({ label: '共有の状態を読み込んでいます…' }) : Text({ dimColor: true, children: ['共有の状態を読み込めませんでした。'] }))
    } else if (tab === 'items') {
      rows.push(Text({ dimColor: true, children: ['全デバイスで共通です。オフにした項目は共有先から削除します (手元のファイルは消えません)。'] }))
      for (const it of data.items) {
        const cur = it.name in pending.items ? pending.items[it.name] : it.on
        rows.push(
          Button({
            key: 'item-' + it.name,
            plain: true,
            onPress: () => {
              setPending('items', it.name, !cur, it.on)
              redraw()
            },
            children: [mark(cur) + it.name, Text({ dimColor: true, children: ['  ' + it.desc] }), ...changedTag(it.name in pending.items)],
          }),
        )
      }
      rows.push(Text({ dimColor: true, children: ['常に共有: ' + data.always_shared.join(', ')] }))
    } else if (tab === 'share' && groupBy === 'section') {
      rows.push(groupByButtons())
      rows.push(Text({ dimColor: true, children: ['Claude デスクトップアプリの左の一覧のセクションごとに、このデバイスのセッションが並びます (セクションの中身はアプリで変えてください。ここでは読むだけです)。セクションにチェックを付けると、その中のセッションをすべて共有します。セクションに入っていないセッションは「作業フォルダごと」で選べます。'] }))
      if (sectionData === undefined) void loadSections($)
      if (sectionData === undefined || sectionData === 'loading') {
        rows.push(Progress({ label: 'セクションを読み込んでいます…' }))
      } else if (sectionData.error) {
        rows.push(Text({ color: 'error', children: ['セクションを読み込めませんでした: ' + sectionData.error] }))
      } else if (!sectionData.found) {
        rows.push(Text({ children: ['このデバイスでは Claude デスクトップアプリのセクションが見つかりません。アプリで作ったセクションがあるのに出ない場合は、アプリの保存のしかたが変わった可能性があります。「作業フォルダごと」で選んでください。'] }))
      } else {
        rows.push(filterInput())
        const q = filter.trim().toLowerCase()
        for (const g of sectionData.sections) {
          const list = g.sessions.filter((x) => !q || (x.title || '').toLowerCase().includes(q) || x.id.includes(q))
          const ons = g.sessions.filter(sessionOn).length
          const m = !g.sessions.length || ons === 0 ? 'none' : ons === g.sessions.length ? 'all' : 'some'
          const open = expanded.section.has(g.id)
          rows.push(
            Box({
              flexDirection: 'row',
              columnGap: 1,
              children: [
                foldButton('section', g.id, open),
                Button({
                  key: 'section-' + g.id,
                  plain: true,
                  onPress: () => {
                    const want = m !== 'all'
                    for (const x of g.sessions) {
                      const p = project(x.key)
                      setPending('sessions', x.key + '\n' + x.id, want, p ? sessionBase(p, x) : x.on)
                    }
                    redraw()
                  },
                  children: [
                    modeMark(m) + g.name,
                    Text({ dimColor: true, children: ['  このデバイスのセッション ' + g.sessions.length + ' 件 · 共有 ' + ons + ' 件'] }),
                  ],
                }),
              ],
            }),
          )
          if (!open) continue
          if (!list.length) {
            rows.push(Text({ dimColor: true, children: [INDENT + (q ? '当てはまるセッションはありません。' : 'このデバイスのセッションはありません。')] }))
            continue
          }
          const sk = 'section:' + g.id
          const limit = shown[sk] || PAGE
          for (const x of list.slice(0, limit)) rows.push(shareSessionRow(project(x.key), x, '作業フォルダ ' + shortKey(x.key)))
          if (list.length > limit) {
            rows.push(
              Button({
                key: 'more-' + sk,
                plain: true,
                label: INDENT + 'さらに表示 (残り ' + (list.length - limit) + ' 件)',
                onPress: () => {
                  shown[sk] = limit + PAGE * 2
                  redraw()
                },
              }),
            )
          }
        }
      }
    } else if (tab === 'share') {
      rows.push(groupByButtons())
      rows.push(Text({ dimColor: true, children: ['このデバイスで Claude Code を使った作業フォルダが並びます (まだ共有していないものも)。▸ で開くと、その作業フォルダのセッションが並びます。作業フォルダにチェックを付けるとすべてのセッションを、セッションに個別にチェックを付けるとそのセッションだけを共有します。新しく共有したものは保存した時にこのデバイスから送ります。チェックを外すと共有先から削除します (手元のセッションは残ります)。'] }))
      if (!data.projects.length) {
        rows.push(Text({ children: ['このデバイスで Claude Code を使った作業フォルダが見つかりません。'] }))
      } else {
        rows.push(filterInput())
      }
      for (const p of data.projects) {
        const m = projectMode(p)
        const where = p.root ? p.root + ' · このデバイスのセッション ' + p.local + ' 件' : 'このデバイスにはありません'
        const open = expanded.share.has(p.key)
        rows.push(
          Box({
            flexDirection: 'row',
            columnGap: 1,
            children: [
              foldButton('share', p.key, open),
              Button({
                key: 'project-' + p.key,
                plain: true,
                onPress: () => {
                  setProject(p, m === 'all' ? 'none' : 'all')
                  redraw()
                },
                children: [
                  modeMark(m) + folderName(p),
                  Text({ dimColor: true, children: ['  ' + MODE_LABEL[m] + ' · ' + where + ' · 共有先 ' + p.shared + ' 件 (' + p.size + ')'] }),
                  ...changedTag(p.key in pending.projects),
                ],
              }),
            ],
          }),
        )
        if (!open) continue
        sessionRows(p.key, (x) => shareSessionRow(p, x))
      }
    } else if (tab === 'pull') {
      const stored = data.projects.filter((p) => Object.keys(p.devices || {}).length)
      rows.push(Text({ dimColor: true, children: ['共有先にある作業フォルダとセッションを、このデバイスに取り込みます。▸ で開くと、各デバイスでの場所とセッションが並びます (共有したデバイスでデスクトップアプリのセクションに入っていたセッションには、そのセクションの名前も出ます)。取り込み済みのセッションは pull のたびに更新し、まだ取り込んでいないセッションはチェックを付けたものだけを取り込みます。作業フォルダにチェックを付けると、新しいセッションもすべて自動で取り込みます。取り込み済みのセッションは「デスクトップアプリで開く」で、Claude デスクトップアプリから続きを再開できます (アプリ左の一覧に最初から出ている、ほかの PC のセッションは、その PC に Remote Control でつなぐもので、取り込んだコピーではありません)。'] }))
      // ほかの PC のアプリの一覧: アプリ左の一覧と同じ題名・同じ並びで出して、ワンクリックで続ける
      {
        if (recent === undefined) void loadRecent($)
        if (recent === undefined || recent === 'loading') {
          rows.push(Text({ bold: true, children: ['ほかの PC のセッション'] }))
          rows.push(Progress({ label: '共有先の最新の状態を読み込んでいます…' }))
        } else if (recent.error) {
          rows.push(Text({ bold: true, children: ['ほかの PC のセッション'] }))
          rows.push(Text({ color: 'error', children: ['読み込めませんでした: ' + recent.error] }))
        } else {
          const apps = recent.apps || []
          const wt = recent.worktree || []
          if (recent.others && !recent.others.length) {
            rows.push(Text({ color: 'warning', children: ['この共有先には、ほかの PC の記録がまだありません: ' + (recent.store || '')] }))
            rows.push(Text({ dimColor: true, children: ['ほかの PC のセッションが出ないときは、その PC が別の共有先を使っていないか確かめてください (その PC で /session-sync:status を実行すると「共有先:」の行に出ます)。別の共有先を使っていたら、その PC で /session-sync:setup <この共有先> --join を実行すると、ここに合流します。'] }))
          }
          if (wt.length) {
            rows.push(Text({ bold: true, children: ['ほかの PC の作業中のファイル'] }))
            rows.push(Text({ dimColor: true, children: ['ほかの PC でコミットする前の変更 (git の無いフォルダはファイル) です。「引き継ぐ」で、このデバイスの作業フォルダに同じ変更を重ね、続きから作業できます。このデバイスにもコミット前の変更があるときは引き継がずに知らせます。上書きする手元のファイルは控えてから置きます。'] }))
            for (const w of wt) rows.push(worktreeRow($, { Box, Text, Button }, w))
          }
          for (const a of apps) {
            rows.push(Text({ bold: true, children: [a.device + ' のアプリの一覧'] }))
            rows.push(Text({ dimColor: true, children: ['アプリ左の一覧に出ている ' + a.device + ' のセッションと同じ題名・同じ並びです。「取り込んで開く」で、このデバイスのセッションとして続きから開きます (' + a.device + ' が起きていなくても、最後に送られたところまで続けられます)。'] }))
            if (!a.sessions.length) rows.push(Text({ dimColor: true, children: ['セッションはありません。'] }))
            const shown = appsMore.has(a.device) ? a.sessions : a.sessions.slice(0, APPS_SHOW)
            for (const x of shown) rows.push(otherRow($, { Box, Text, Button }, a.device, x))
            if (shown.length < a.sessions.length) {
              rows.push(Button({ key: 'appsmore-' + a.device, plain: true, label: 'もっと見る (あと ' + (a.sessions.length - shown.length) + ' 件)', onPress: () => { appsMore.add(a.device); $.ui.invalidate('ui.render') } }))
            }
          }
          if (recent.sessions.length || !apps.length) {
            rows.push(Text({ bold: true, children: [apps.length ? 'そのほか、ほかの PC で最近使ったセッション' : 'ほかの PC で最近使ったセッション'] }))
            if (!apps.length) rows.push(Text({ dimColor: true, children: ['アプリ左の一覧に出ている、ほかの PC のセッションと同じ題名のものを選ぶと、このデバイスに取り込んで開きます。ほかの PC を v0.22.0 以降にすると、その PC のアプリの一覧がそのままの並びで出ます。'] }))
            if (!recent.sessions.length) rows.push(Text({ dimColor: true, children: ['ほかの PC で使ったセッションはまだありません。'] }))
            for (const x of recent.sessions) rows.push(otherRow($, { Box, Text, Button }, x.device, { ...x, stored: true }))
          }
        }
        if (stored.length) rows.push(Text({ bold: true, children: ['作業フォルダごと'] }))
      }
      if (!stored.length) {
        rows.push(Text({ children: ['共有先に作業フォルダがありません。ほかのデバイスで共有すると、ここに並びます。'] }))
      } else {
        rows.push(filterInput())
      }
      for (const p of stored) {
        const pe = pending.pull[p.key]
        const linked = !!p.pull
        const allOn = pe && pe.all !== undefined ? pe.all : p.pull === 'all'
        const picks = pe ? Object.keys(pe.sessions).length : 0
        const state = allOn ? '新しいセッションもすべて取り込む' : linked ? '選んだセッションだけ取り込む' : 'まだ取り込んでいません'
        const open = expanded.pull.has(p.key)
        rows.push(
          Box({
            flexDirection: 'row',
            columnGap: 1,
            children: [
              foldButton('pull', p.key, open),
              Button({
                key: 'pull-project-' + p.key,
                plain: true,
                onPress: () => {
                  const e2 = pullEntry(p.key)
                  const want = !allOn
                  e2.all = linked && want === (p.pull === 'all') ? undefined : want
                  tidyPull(p.key)
                  redraw()
                },
                children: [
                  (allOn ? mark(true) : linked || picks ? modeMark('some') : mark(false)) + folderName(p),
                  Text({ dimColor: true, children: ['  ' + state + (linked ? ' · ' + p.root : '') + (p.sections && p.sections.length ? ' · セクション: ' + p.sections.join('、') : '')] }),
                  ...changedTag(!!pe && pe.all !== undefined),
                ],
              }),
            ],
          }),
        )
        if (!open) continue
        for (const [d, path] of Object.entries(p.devices)) rows.push(Text({ dimColor: true, children: [INDENT + d + ' での場所: ' + path] }))
        if (!linked) {
          const cur = pe && pe.root !== undefined ? pe.root : p.root || p.suggest || ''
          rows.push(
            Input({
              key: 'pull-root-' + p.key,
              label: INDENT + 'このデバイスでの取り込み先 (フォルダのパス)',
              placeholder: '取り込み先のフォルダ (無ければ作ります)',
              value: cur,
              onInput: (value) => {
                pullEntry(p.key).root = value
                redraw()
              },
              onSubmit: (value) => {
                pullEntry(p.key).root = value
                redraw()
              },
            }),
          )
          rows.push(Text({ dimColor: true, children: [INDENT + '同じ名前のフォルダが無くても、ここで決めたフォルダに取り込みます。セッションの中のパスもこのフォルダに合わせます。'] }))
        }
        sessionRows(p.key, (x) => {
          const picked = !!(pe && pe.sessions[x.id])
          const yes = x.local || x.pick || allOn || picked
          const note = x.local ? '取り込み済み (更新します)' : allOn ? '自動で取り込みます' : x.pick ? '取り込むセッションに選んでいます' : ''
          return withOpen(x, Button({
            key: 'pull-' + x.id,
            plain: true,
            onPress: () => {
              if (x.local || x.pick || allOn) return
              const e2 = pullEntry(p.key)
              if (picked) delete e2.sessions[x.id]
              else e2.sessions[x.id] = true
              tidyPull(p.key)
              redraw()
            },
            children: [
              INDENT + mark(yes) + (x.title || '(題名なし)'),
              Text({ dimColor: true, children: ['  ' + [x.last || '—', x.section ? 'セクション ' + x.section : '', x.id.slice(0, 8), x.size, note].filter(Boolean).join(' · ')] }),
              ...(x.active ? [Text({ color: 'warning', children: ['  ' + activeNote(x)] })] : []),
              ...changedTag(picked),
            ],
          }))
        }, (x) => x.shared || x.local)
      }
    }
    const n = changeCount()
    const footer = n
      ? '未保存の変更 ' + n + ' 件' + (removals() ? ' (うち ' + removals() + ' 件は共有先から削除)' : '')
      : '変更はありません'

    return Box({
      flexDirection: 'column',
      rowGap: 1,
      children: [
        Box({ flexDirection: 'column', children: updateBox() }),
        Box({
          flexDirection: 'row',
          columnGap: 3,
          children: [tabButton('items', '共有する項目', '1'), tabButton('share', '共有する作業フォルダ・セッション', '2'), tabButton('pull', '取り込み', '3'), tabButton('search', '検索', '6'), tabButton('forks', '分かれたセッション', '7'), tabButton('encrypt', '暗号化', '4'), tabButton('devices', 'デバイス・設定の復元', '5')],
        }),
        Box({ flexDirection: 'column', children: rows }),
        ...(busy
          ? [Progress({ label: '保存しています… (新しく共有したものは、このデバイスから送っています)' })]
          : status
          ? [Box({
              flexDirection: 'column',
              children: status.lines.map((l, i) => {
                if (status.kind === 'error') return Text({ color: 'error', children: [l] })
                if (status.kind === 'ok' && i === 0) return Text({ color: 'success', children: [l] })
                return Text({ dimColor: i > 0, children: [l] })
              }),
            })]
          : []),
        Box({
          flexDirection: 'row',
          columnGap: 2,
          children: [
            Button({ key: 'save', label: busy ? '保存中…' : '保存', hotkey: 's', variant: 'primary', onPress: () => { void save($) } }),
            Button({
              key: 'reset',
              label: '取り消し',
              hotkey: 'u',
              onPress: () => {
                pending = EMPTY()
                status = null
                redraw()
              },
            }),
            Button({ key: 'reload', label: '再読み込み', hotkey: 'r', onPress: () => { status = null; if (tab === 'devices') devs = null; void load($) } }),
            n ? Text({ color: 'warning', children: [footer] }) : Text({ dimColor: true, children: [footer] }),
          ],
        }),
      ],
    })
  })
}
