const COLORS = ['#ff7a18', '#58a6ff', '#3fb950', '#d2a8ff', '#f778ba', '#ffb347']
let state = { data: null, sortKey: 'overall', track: 'all', blind: true, revealed: new Set(), votes: {} }

const fmt = v => (typeof v === 'number' ? v.toFixed(1) : '—')
const tier = v => (typeof v !== 'number' ? 'muted' : v >= 80 ? 'high' : v >= 60 ? 'mid' : 'low')

function pill(v, suffix = '') {
  const span = document.createElement('span')
  span.className = `pill ${tier(v)}`
  span.textContent = typeof v === 'number' ? `${v.toFixed(1)}${suffix}` : '—'
  return span
}

function renderKpis(data) {
  const grid = document.getElementById('kpi-grid')
  const items = [
    ['Models Ranked', String(data.summary.modelsEvaluated)],
    ['Benchmark Runs', String(data.summary.runsPublished)],
    ['Words Evaluated', data.summary.totalWordsEvaluated.toLocaleString()],
    ['Active Tracks', String(data.summary.tracksCovered.length || 0)],
  ]
  grid.replaceChildren(...items.map(([label, value]) => {
    const box = document.createElement('div')
    box.className = 'kpi'
    const strong = document.createElement('strong')
    strong.textContent = value
    const span = document.createElement('span')
    span.textContent = label
    box.append(strong, span)
    return box
  }))
  document.getElementById('generated-at').textContent = `Updated ${new Date(data.generatedAt).toLocaleString()}`
}

function scoreForSort(row, key) {
  if (key === 'overall') return row.overall ?? -1
  return row.roles?.[key] ?? -1
}

function renderMatrix() {
  const body = document.getElementById('matrix-body')
  const rows = (state.data.castingMatrix || [])
    .filter(r => state.track === 'all' || r.tracks.includes(state.track))
    .sort((a, b) => scoreForSort(b, state.sortKey) - scoreForSort(a, state.sortKey))

  if (!rows.length) {
    const tr = document.createElement('tr')
    const td = document.createElement('td')
    td.colSpan = 13
    td.className = 'muted'
    td.textContent = 'No benchmark runs match this filter yet.'
    tr.append(td)
    body.replaceChildren(tr)
    return
  }

  body.replaceChildren(...rows.map((row, i) => {
    const tr = document.createElement('tr')
    const cells = [
      String(i + 1),
      null,
      pill(row.overall),
      pill(row.roles.ideator),
      pill(row.roles.drafter),
      pill(row.roles.marathoner),
      pill(row.roles.surgeon),
      pill(row.roles.narrator),
      pill(row.roles.artist),
      pill(row.roles.director),
      pill(row.roles.critic),
      typeof row.avgDecayDelta === 'number' ? `${row.avgDecayDelta >= 0 ? '+' : ''}${row.avgDecayDelta.toFixed(1)}` : '—',
      row.totalWords.toLocaleString(),
    ]
    cells.forEach((val, idx) => {
      const td = document.createElement('td')
      if (idx === 1) {
        const strong = document.createElement('span')
        strong.className = 'model-name'
        strong.textContent = row.label
        const sub = document.createElement('span')
        sub.className = 'model-sub'
        sub.textContent = `${row.provider} · ${row.runCount} run${row.runCount === 1 ? '' : 's'} · ${row.billing}`
        td.append(strong, sub)
      } else if (val instanceof HTMLElement) {
        td.append(val)
      } else {
        td.textContent = val
      }
      tr.append(td)
    })
    return tr
  }))
}

function renderDecayChart() {
  const host = document.getElementById('decay-chart')
  const legend = document.getElementById('decay-legend')
  const runs = (state.data.runs || []).filter(r => r.arcDecay?.points?.length)
  if (!runs.length) {
    host.textContent = 'No chapter runs available yet.'
    legend.replaceChildren()
    return
  }

  const maxCh = Math.max(2, ...runs.flatMap(r => r.arcDecay.points.map(p => p.chapterNum)))
  const W = 820, H = 280, padL = 48, padR = 24, padT = 20, padB = 34
  const xOf = ch => padL + ((ch - 1) / (maxCh - 1)) * (W - padL - padR)
  const yOf = sc => padT + ((100 - sc) / 100) * (H - padT - padB)

  const gridLines = [0, 25, 50, 75, 100].map(v => {
    const y = yOf(v)
    return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#2b333f" stroke-dasharray="3 4" />
            <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="#8b949e" font-size="11">${v}</text>`
  }).join('')

  const xLabels = Array.from({ length: maxCh }, (_, i) => i + 1).map(ch =>
    `<text x="${xOf(ch)}" y="${H - 10}" text-anchor="middle" fill="#8b949e" font-size="11">Ch ${ch}</text>`
  ).join('')

  const series = runs.map((r, idx) => {
    const color = COLORS[idx % COLORS.length]
    const pts = r.arcDecay.points
    const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(p.chapterNum).toFixed(1)} ${yOf(p.craftScore).toFixed(1)}`).join(' ')
    const dots = pts.map(p => `<circle cx="${xOf(p.chapterNum).toFixed(1)}" cy="${yOf(p.craftScore).toFixed(1)}" r="4.5" fill="${color}" />`).join('')
    return `${pts.length > 1 ? `<path d="${path}" fill="none" stroke="${color}" stroke-width="2.5" />` : ''}${dots}`
  }).join('')

  host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Arc decay craft score chart">${gridLines}${xLabels}${series}</svg>`

  legend.replaceChildren(...runs.map((r, idx) => {
    const card = document.createElement('div')
    card.className = 'card'
    card.style.borderLeft = `4px solid ${COLORS[idx % COLORS.length]}`
    const h = document.createElement('strong')
    h.textContent = `${r.modelLabel} · ${r.title}`
    const p = document.createElement('p')
    p.className = 'muted'
    const delta = r.arcDecay.decayDelta
    p.textContent = `Endurance ${fmt(r.arcDecay.enduranceScore)} · Decay ${delta >= 0 ? '+' : ''}${delta.toFixed(1)} · ${r.chapterCount} ch (${r.totalWords.toLocaleString()} words)`
    card.append(h, p)
    return card
  }))
}

function renderGallery() {
  const grid = document.getElementById('gallery-grid')
  const runs = (state.data.runs || []).filter(r => r.publicContentIncluded && (r.publicExcerpts?.length || r.publicMedia?.length))
  if (!runs.length) {
    const p = document.createElement('p')
    p.className = 'muted'
    p.textContent = 'No public excerpts or media clips published yet. Export runs with --public-excerpt to populate the blind gallery.'
    grid.replaceChildren(p)
    return
  }

  grid.replaceChildren(...runs.map((r, idx) => {
    const card = document.createElement('article')
    card.className = 'card'
    const showIdentity = !state.blind || state.revealed.has(r.runId)
    const label = showIdentity ? `${r.modelLabel} (${r.provider})` : `Blind Draft ${String.fromCharCode(65 + idx)}`

    const top = document.createElement('div')
    top.className = 'meta-row'
    const h = document.createElement('strong')
    h.textContent = label
    const tag = document.createElement('span')
    tag.textContent = `${r.title} · ${r.mode.toUpperCase()} · ${r.totalWords.toLocaleString()} words`
    top.append(h, tag)
    card.append(top)

    if (r.publicExcerpts?.length) {
      const ex = r.publicExcerpts[0]
      const box = document.createElement('div')
      box.className = 'excerpt-box'
      box.textContent = `${ex.title}\n\n${ex.excerpt}`
      card.append(box)
    }

    for (const m of r.publicMedia || []) {
      if (m.kind === 'audio') {
        const audio = document.createElement('audio')
        audio.controls = true
        audio.src = m.src
        card.append(audio)
      } else if (m.kind === 'comic_panel') {
        const img = document.createElement('img')
        img.src = m.src
        img.alt = m.caption || 'Comic panel'
        img.style.width = '100%'
        img.style.borderRadius = '8px'
        card.append(img)
      } else if (m.kind === 'video') {
        const vid = document.createElement('video')
        vid.controls = true
        vid.src = m.src
        vid.style.width = '100%'
        vid.style.borderRadius = '8px'
        card.append(vid)
      }
    }

    const footer = document.createElement('div')
    footer.className = 'vote-row'
    const voteBtn = document.createElement('button')
    voteBtn.className = 'btn'
    voteBtn.type = 'button'
    const votes = state.votes[r.runId] || 0
    voteBtn.textContent = votes ? `Preferred (${votes})` : 'Prefer This Craft'
    voteBtn.onclick = () => {
      state.votes[r.runId] = (state.votes[r.runId] || 0) + 1
      renderGallery()
    }
    const revBtn = document.createElement('button')
    revBtn.className = 'btn'
    revBtn.type = 'button'
    revBtn.textContent = showIdentity ? `Score: ${fmt(r.overall)}` : 'Reveal Model'
    revBtn.onclick = () => {
      state.revealed.add(r.runId)
      renderGallery()
    }
    footer.append(voteBtn, revBtn)
    card.append(footer)
    return card
  }))
}

function renderQa() {
  const grid = document.getElementById('qa-grid')
  const runs = (state.data.runs || []).filter(r => r.qa)
  if (!runs.length) {
    const p = document.createElement('p')
    p.className = 'muted'
    p.textContent = 'No Planted-Defect Multimodal QA runs published yet.'
    grid.replaceChildren(p)
    return
  }

  grid.replaceChildren(...runs.map(r => {
    const card = document.createElement('article')
    card.className = 'card'
    const q = r.qa
    const title = document.createElement('h3')
    title.textContent = `${r.modelLabel} · QA Score ${fmt(q.score)}`
    const summary = document.createElement('p')
    summary.className = 'muted'
    summary.textContent = `Caught ${q.truePositives}/${q.plantedCount} planted bugs · Precision ${(q.precision * 100).toFixed(0)}% · Trap Avoidance ${(q.trapAvoidance * 100).toFixed(0)}%`
    card.append(title, summary)

    for (const medium of ['text', 'audio', 'comic', 'video']) {
      const total = q.totalByMedium?.[medium] || 0
      if (!total) continue
      const caught = q.caughtByMedium?.[medium] || 0
      const pct = Math.round((caught / total) * 100)
      const row = document.createElement('div')
      row.style.marginTop = '10px'
      row.innerHTML = `<div class="meta-row"><span>${medium.toUpperCase()}</span><span>${caught}/${total} (${pct}%)</span></div>
        <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>`
      card.append(row)
    }
    return card
  }))
}

function bindEvents() {
  document.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab
      document.querySelectorAll('.tab').forEach(b => {
        b.classList.toggle('active', b === btn)
        b.setAttribute('aria-selected', String(b === btn))
      })
      document.querySelectorAll('.panel').forEach(p => { p.hidden = p.id !== `panel-${tab}` })
    })
  })
  document.querySelectorAll('th.sortable').forEach(th => {
    th.addEventListener('click', () => {
      state.sortKey = th.dataset.sort
      document.querySelectorAll('th.sortable').forEach(h => h.classList.toggle('active-sort', h === th))
      renderMatrix()
    })
  })
  document.getElementById('track-filter').addEventListener('change', e => {
    state.track = e.target.value
    renderMatrix()
  })
  document.getElementById('toggle-blind').addEventListener('click', e => {
    state.blind = !state.blind
    if (state.blind) state.revealed.clear()
    e.target.textContent = `Blind Mode: ${state.blind ? 'ON' : 'OFF'}`
    e.target.setAttribute('aria-pressed', String(state.blind))
    renderGallery()
  })
  document.getElementById('reveal-all').addEventListener('click', () => {
    for (const r of state.data.runs || []) state.revealed.add(r.runId)
    renderGallery()
  })
}

async function init() {
  bindEvents()
  try {
    const res = await fetch('data/leaderboard.json', { cache: 'no-store' })
    state.data = await res.json()
    renderKpis(state.data)
    renderMatrix()
    renderDecayChart()
    renderGallery()
    renderQa()
  } catch (err) {
    document.getElementById('matrix-body').innerHTML = `<tr><td colspan="13" class="muted">Could not load data/leaderboard.json (${err.message}).</td></tr>`
  }
}

init()
