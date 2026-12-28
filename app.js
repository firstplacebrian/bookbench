import { GENRES, planStudio } from './planner.js'

const $ = id => document.getElementById(id)
const known = v => typeof v === 'number' && Number.isFinite(v)
const score = v => (known(v) ? v.toFixed(1) : 'No evidence')
const percent = v => (known(v) ? `${Math.round(v * 100)}%` : 'Unknown')
const count = v => (known(v) ? v.toLocaleString('en-US') : 'Unknown')
const plural = (n, word) => `${count(n)} ${word}${n === 1 ? '' : 's'}`
const COLORS = ['#ff8a2b', '#6cb6ff', '#5fd07a', '#d9b3ff', '#ff8fc4', '#ffd166', '#7fe0d6']

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else if (key in node) node[key] = value
    else node.setAttribute(key, value)
  }
  node.append(...children.filter(c => c != null && c !== false))
  return node
}
function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value)
  node.append(...children)
  return node
}
const empty = text => el('p', { className: 'empty' }, text)
function table(headers, rows, caption) {
  return el('table', {}, el('caption', {}, caption),
    el('thead', {}, el('tr', {}, ...headers.map(h => el('th', { scope: 'col' }, h)))),
    el('tbody', {}, ...rows.map(row => el('tr', {}, ...row.map((cell, i) => (i ? el('td', {}, cell) : el('th', { scope: 'row' }, cell)))))))
}

let data, campaign

// ------------------------------------------------------------ council or solo

const CALL_TEXT = { ahead: 'Beats the council', behind: 'Loses to the council', too_close: 'Too close to call', untested: 'Not judged yet' }

function contestRow(h) {
  const lane = campaign.lanes.find(l => l.id === h.laneId)
  const bar = known(h.share)
    ? el('div', { className: 'track', role: 'img', 'aria-label': `Preferred ${percent(h.share)} of the time, plausible range ${percent(h.low)} to ${percent(h.high)}` },
      el('i', { className: 'fill', style: `width:${h.share * 100}%` }),
      el('i', { className: 'range', style: `left:${h.low * 100}%;width:${(h.high - h.low) * 100}%` }),
      el('i', { className: 'half' }))
    : null
  return el('li', {},
    el('div', {}, el('strong', {}, lane.label), el('span', { className: 'note' }, lane.kind === 'self-council' ? 'Same number of passes as the council' : lane.members.join(', '))),
    bar || el('div', { className: 'note' }, 'No verdicts'),
    el('div', {}, el('b', {}, known(h.share) ? percent(h.share) : 'None'), el('span', { className: 'note' }, `${CALL_TEXT[h.call]}, ${plural(h.assignments, 'assignment')}`)))
}

const BASIS = {
  'fresh-council': 'The five writers judge in fresh blind sessions. They may still favor a familiar style, including their own.',
  neutral: 'Judges came from outside every competing model family.',
  panel: 'No fully independent judge was available, so one judge from each competing family was seated.',
  mixed: 'Some pairs had an independent judge and the rest used one judge from each family.',
}

function renderCouncil() {
  if (!campaign) {
    $('contest').replaceChildren(empty('The first comparison has not been run. No approach is ranked until real passages have been written and judged.'))
    $('judging').replaceChildren()
    $('heatmap').replaceChildren(empty('Assignment results will appear here.'))
    return
  }
  const ranked = [...campaign.headToHead].sort((a, b) => (b.share ?? -1) - (a.share ?? -1))
  $('contest').replaceChildren(el('p', { className: 'lead' }, campaign.answer.text), el('ul', { className: 'contest' }, ...ranked.map(contestRow)))
  const j = campaign.judging
  $('judging').replaceChildren(el('details', { open: true }, el('summary', {}, 'How far to trust these verdicts'),
    el('ul', {},
      j.basis && el('li', {}, `${BASIS[j.basis]} Judges were ${campaign.judges.join(' and ')}.`),
      el('li', {}, `Judges kept the same choice when the sides were swapped ${percent(j.orderConsistency)} of the time.`),
      el('li', {}, `The longer passage won ${percent(j.longerPassageWon)} of decided verdicts. A figure far above half suggests judges are rewarding length.`),
      el('li', {}, `Judges picked their own family ${percent(j.ownFamilyPreferred)} of the time where that choice existed.`),
      el('li', {}, campaign.reader.judgeAgreementPairs > 0
        ? `A human reader and the judges agreed ${percent(campaign.reader.judgeAgreement)} of the time across ${plural(campaign.reader.judgeAgreementPairs, 'pair')}. Reader votes do not change the ranking.`
        : 'No human reader has checked these verdicts yet.'),
      j.incompletePanels > 0 && el('li', {}, `${plural(j.incompletePanels, 'pairing')} left out because the panel was incomplete.`))))

  const categories = [...new Set(campaign.lanes.flatMap(l => l.categories.map(c => c.category)))]
  $('heatmap').replaceChildren(table(['Assignment', ...campaign.lanes.map(l => l.label)],
    categories.map(category => [category, ...campaign.lanes.map(l => {
      const c = l.categories.find(x => x.category === category)
      if (!c) return el('span', { className: 'note' }, 'Not run')
      return el('span', {}, el('b', { className: known(c.checkScore) ? (c.checkScore >= 90 ? 'good' : c.checkScore >= 60 ? 'fair' : 'poor') : '' }, score(c.checkScore)),
        el('span', { className: 'note' }, known(c.judgedShare) ? `Preferred ${Math.round(c.judgedShare)}%` : 'Checks only'))
    })]), 'Objective check score out of 100, with judge preference underneath'))
}

// --------------------------------------------------------------- report cards

function renderCards() {
  if (!campaign) return $('cards').replaceChildren(empty('Report cards appear after the first comparison.'))
  $('cards').replaceChildren(...campaign.lanes.map(l => {
    const measured = l.categories.filter(c => known(c.checkScore)).sort((a, b) => b.checkScore - a.checkScore)
    const spread = measured.length > 1 && measured[0].checkScore !== measured.at(-1).checkScore
    return el('article', { className: 'card' },
      el('h3', {}, l.label), el('p', { className: 'note' }, l.members.join(', ')),
      el('dl', {},
        el('dt', {}, 'Strength'), el('dd', {}, l.ranked && known(l.strength) ? `${l.strength.toFixed(1)}, where 100 is average` : `Unranked, ${l.judgedAssignments} of 6 judged assignments`),
        el('dt', {}, 'Objective checks'), el('dd', {}, score(l.checkScore)),
        el('dt', {}, 'Best at'), el('dd', {}, spread ? measured[0].category : 'No clear strength yet'),
        el('dt', {}, 'Weakest at'), el('dd', {}, spread ? measured.at(-1).category : 'No clear weakness yet'),
        el('dt', {}, 'Model calls'), el('dd', {}, count(l.calls)),
        el('dt', {}, 'Compute time'), el('dd', {}, known(l.computeMinutes) ? `${l.computeMinutes} minutes` : 'Unknown'),
        el('dt', {}, 'Retries'), el('dd', {}, count(l.retries)),
        el('dt', {}, 'Finished'), el('dd', {}, `${l.completed} of ${l.expected}`)))
  }), el('p', { className: 'note wide' }, `Times a person had to step in during this campaign: ${campaign.humanInterventions}.`))
}

// --------------------------------------------------------------- nested echoes

const ECHO_SKILLS = [
  ['spark', 'Spark', 'Does the model spot a fresh possibility?'],
  ['nag', 'Nag', 'Does it pursue an unexplained detail?'],
  ['collision', 'Collision', 'Do separate story threads change each other?'],
  ['crystallization', 'Crystallization', 'Does one insight reshape several moments?'],
  ['echo', 'Echo', 'Does a detail gain new meaning when it returns?'],
  ['nested', 'Nested echo', 'Does a second meaning depend on the first?'],
  ['restraint', 'Restraint', 'Does the story trust the reader to make the connection?'],
  ['reread', 'Reread', 'Does the opening read differently afterward?'],
]

function echoCount(n, total) {
  return total > 0 && known(n) ? `${count(n)} of ${count(total)}` : el('span', { className: 'note' }, 'No evidence')
}

function echoDetails(rows) {
  const skills = ECHO_SKILLS.map(([key, name, question]) => [
    el('span', {}, name, el('span', { className: 'note' }, question)),
    ...rows.map(r => echoCount(r.hits[key], r.assessed)),
  ])
  return el('details', {}, el('summary', {}, 'All eight capabilities'),
    rows.length
      ? el('div', { className: 'scroll', tabIndex: 0, role: 'region', 'aria-label': 'Capabilities by approach' },
        table(['Capability', ...rows.map(r => r.label)], [...skills, ['Disputed nesting', ...rows.map(r => echoCount(r.disputed, r.assessed))]],
          'Cases earning credit out of cases assessed for each approach. The last row shows unresolved judgments.'))
      : el('dl', { className: 'echo-guide' }, ...ECHO_SKILLS.flatMap(([, name, question]) => [el('dt', {}, name), el('dd', {}, question)])))
}

const outcomes = [['improved', 'Improved', 'good'], ['kept', 'Kept'], ['weakened', 'Weakened', 'fair'], ['lost', 'Lost'], ['disputed', 'Disputed']]

function echoSummary(changes) {
  const totals = new Map()
  const ideas = c => outcomes.reduce((sum, [key]) => sum + c[key], 0)
  for (const c of changes) {
    const key = JSON.stringify([c.source, c.team])
    if (!totals.has(key)) totals.set(key, { source: c.source, team: c.team, all: 0, nested: 0, improved: 0, lost: 0, innerLost: 0 })
    const row = totals.get(key)
    row.all += ideas(c)
    row.improved += c.improved
    row.lost += c.lost
    if (c.nested && known(c.innerLost)) {
      row.nested += ideas(c.nested)
      row.innerLost += c.innerLost
    }
  }
  return el('div', { className: 'scroll', tabIndex: 0, role: 'region', 'aria-label': 'Revision outcomes by source' },
    table(['Source model', 'Improved', 'Lost', 'Inner meaning dropped'],
      [...totals.values()].map(r => [
        el('span', {}, r.source, el('span', { className: 'note' }, r.team)),
        echoCount(r.improved, r.all), echoCount(r.lost, r.all), echoCount(r.innerLost, r.nested),
      ]), 'Across all assignments and trials, improved and lost use all tracked ideas, including disputed ones. The last column uses only nested ideas.'))
}

function echoChanges(changes) {
  const cases = new Map()
  for (const change of changes) {
    const key = `${change.caseNo}/${change.trial}`
    if (!cases.has(key)) cases.set(key, [])
    cases.get(key).push(change)
  }
  return [...cases.values()].map(group => {
    const { caseNo, genre, trial } = group[0]
    return el('article', { className: 'card echo-case' },
      el('h4', {}, `Assignment ${caseNo} · ${genre} · Trial ${trial}`),
      ...group.map(c => el('div', { className: 'echo-review' },
        el('div', {}, el('strong', {}, c.source), el('span', { className: 'note' }, c.team),
          c.nested && outcomes.some(([k]) => c.nested[k]) && el('span', { className: 'note' }, 'Nested · ' + outcomes.filter(([k]) => c.nested[k]).map(([k]) => c.nested[k] + ' ' + k).join(', ')),
          c.innerLost > 0 && el('span', { className: 'note' }, 'Inner meaning dropped from ' + plural(c.innerLost, 'idea') + '.')),
        outcomes.some(([key]) => c[key] > 0)
          ? el('dl', {}, ...[['reviewed', 'Reviewed'], ...outcomes].map(([key, label, color]) =>
            el('div', {}, el('dt', {}, label), el('dd', { className: color && c[key] > 0 ? color : '' }, count(c[key])))))
          : el('p', { className: 'note' }, 'No ideas identified for comparison.'))))
  })
}

function renderEchoes(e) {
  // An older cached export belongs to a different judging method.
  if (e && (e.version !== '3' || e.basis !== 'fresh-council' || e.judges?.length !== 5)) e = null
  const rows = e?.rows || []
  const solo = rows.filter(r => r.laneId.startsWith('solo-'))
  const changes = rows.length ? e.changes || [] : []
  $('echo-results').replaceChildren(
    e?.simulated && el('p', { className: 'rehearsal' }, 'Rehearsal only. These invented results say nothing about model performance.'),
    el('h3', {}, 'Which models found nested echoes on their own?'),
    rows.length > 0 && el('p', { className: 'note' }, `${plural(e.cases, 'case')} assigned, counting each trial separately. `,
      `${BASIS[e.basis]} Judges · ${e.judges.join(', ')}.`),
    solo.length
      ? el('div', { className: 'scroll', tabIndex: 0, role: 'region', 'aria-label': 'Solo discoveries' },
        table(['Solo model', 'Echo', 'Nested echo', 'Disputed nesting'],
          solo.map(r => [r.label, echoCount(r.hits.echo, r.assessed), el('strong', { className: 'fair' }, echoCount(r.hits.nested, r.assessed)), echoCount(r.disputed, r.assessed)]),
          'Each count is out of cases assessed for that model. Credit requires at least three of five judges to cite the same transformation. Disputed cases stay in the total.'))
      : empty('No solo results yet. Writers get the same opening without clues about what to bring back. Judges read each story in isolation before comparing drafts.'),
    echoDetails(rows),
    el('h3', {}, 'Where did the council improve or lose ideas?'),
    el('p', {}, 'Lost means the whole idea disappeared. A cut can help the story. When the outer idea survives but the inner meaning drops out, the idea counts as weakened.'),
    changes.length > 0 && echoSummary(changes),
    changes.length > 0 && el('h3', {}, 'By assignment'),
    changes.length > 0 && el('p', { className: 'note' }, 'Reviewed counts only ideas mentioned in review. Judges also track ideas the reviewers missed. A verdict stays disputed unless at least three judges agree in both orders.'),
    ...(changes.length ? echoChanges(changes) : [empty('No reviews to compare yet. Judges track whether each idea improved, stayed intact, weakened or disappeared.')]))
}

// ----------------------------------------------------------------- blind read

// Votes stay in this browser. Storage can be unavailable in private windows.
const VOTES = 'bookbench.votes.v1'
let votes = []
try { const saved = JSON.parse(localStorage.getItem(VOTES)); if (Array.isArray(saved)) votes = saved } catch {}
const keepVotes = () => { try { localStorage.setItem(VOTES, JSON.stringify(votes)); return true } catch { return false } }
const laneLabel = id => data.laneCatalog.find(l => l.id === id)?.label || id

function nextPair() {
  const seen = new Set(votes.map(v => v.pairId))
  const left = data.blindPairs.filter(p => !seen.has(p.id))
  if (!left.length) {
    $('reader').replaceChildren(empty(data.blindPairs.length ? 'You have judged every available pair.' : 'Blind pairs appear after the first comparison. Imported excerpts are under Imported books.'))
    return
  }
  const pair = left[Math.floor(Math.random() * left.length)]
  const sides = Math.random() < 0.5 ? pair.passages : [...pair.passages].reverse()
  const passage = (side, i) => el('article', { className: 'passage' }, el('h3', {}, `Passage ${'AB'[i]}`), el('div', { className: 'text', tabIndex: 0, role: 'region', 'aria-label': `Passage ${'AB'[i]}` }, side.text))

  const choose = winner => {
    const vote = { pairId: pair.id, campaignId: pair.campaignId, category: pair.category, at: new Date().toISOString(), winner: winner == null ? 'tie' : sides[winner].laneId, lanes: sides.map(s => s.laneId), readOn: null }
    votes.push(vote)
    const saved = keepVotes()
    renderLedger()
    const readOn = answer => () => { vote.readOn = answer; keepVotes(); renderLedger(); nextPair() }
    foot.replaceChildren(
      el('p', { className: 'lead' }, `Passage A was ${laneLabel(sides[0].laneId)}. Passage B was ${laneLabel(sides[1].laneId)}.`),
      !saved && el('p', { className: 'note' }, 'This browser is not storing votes, so they will be lost when you leave.'),
      el('p', {}, 'Would you keep reading the one you preferred?'),
      el('div', { className: 'buttons' }, el('button', { onclick: readOn(true) }, 'Yes, next pair'), el('button', { onclick: readOn(false) }, 'No, next pair')))
  }
  const foot = el('div', { className: 'vote' }, el('div', { className: 'buttons' },
    el('button', { onclick: () => choose(0) }, 'Passage A is better'), el('button', { onclick: () => choose(1) }, 'Passage B is better'), el('button', { onclick: () => choose(null) }, 'No preference')))
  $('reader').replaceChildren(el('p', {}, el('b', {}, pair.category), ` ${pair.brief}`), el('div', { className: 'pair' }, ...sides.map(passage)), foot)
}

function renderLedger() {
  if (!votes.length) return $('ledger').replaceChildren()
  const lanes = [...new Set(votes.flatMap(v => v.lanes))]
  const rows = lanes.map(id => {
    const met = votes.filter(v => v.lanes.includes(id))
    const won = met.filter(v => v.winner === id)
    return [laneLabel(id), `${won.length} of ${met.length}`, `${won.filter(v => v.readOn === true).length} of ${won.filter(v => v.readOn != null).length}`]
  })
  $('ledger').replaceChildren(el('h3', {}, 'Your verdicts'), table(['Approach', 'Preferred', 'Would keep reading'], rows, 'Stored only in this browser and not added to the published results'),
    el('div', { className: 'buttons' },
      el('button', { onclick: () => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(votes, null, 2)], { type: 'application/json' }))
        el('a', { href: url, download: 'bookbench-votes.json' }).click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      } }, 'Save my verdicts'),
      el('button', { onclick: () => { votes = []; keepVotes(); renderLedger(); nextPair() } }, 'Start over')))
}

// ------------------------------------------------------------------- timeline

function renderTimeline() {
  const series = [
    ...data.runs.map(r => ({ label: r.title, sub: r.modelLabel, decay: r.arcDecay })),
    ...(campaign?.lanes || []).map(l => ({ label: l.label, sub: 'Eight chapter novella', decay: l.endurance })),
  ].filter(s => s.decay?.points.length)
  if (!series.length) { $('chart-key').replaceChildren(); return $('chart').replaceChildren(empty('No chapters have been measured yet.')) }

  const last = Math.max(8, ...series.flatMap(s => s.decay.points.map(p => p.chapterNum)))
  const W = 860, H = 300, L = 40, R = 16, T = 16, B = 34
  const x = n => L + ((n - 1) / (last - 1)) * (W - L - R)
  const y = v => T + ((100 - v) / 100) * (H - T - B)
  const step = Math.ceil(last / 16)
  const chart = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Surface statistics by chapter. The same figures are listed below the chart.' },
    ...[0, 25, 50, 75, 100].flatMap(v => [svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid-line' }), svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, String(v))]),
    ...Array.from({ length: last }, (_, i) => i + 1).filter(n => (n - 1) % step === 0).map(n => svg('text', { x: x(n), y: H - 10, 'text-anchor': 'middle' }, String(n))),
    ...series.flatMap((s, i) => {
      const color = COLORS[i % COLORS.length], points = s.decay.points
      const line = points.length > 1 ? [svg('polyline', { points: points.map(p => `${x(p.chapterNum)},${y(p.craftScore)}`).join(' '), fill: 'none', stroke: color, 'stroke-width': 2.5 })] : []
      return [...line, ...points.map(p => svg('circle', { cx: x(p.chapterNum), cy: y(p.craftScore), r: 4.5, fill: color }))]
    }))
  $('chart').replaceChildren(chart)
  $('chart-key').replaceChildren(...series.map((s, i) => {
    const d = s.decay
    const change = known(d.decayDelta) ? ` Closing chapters moved ${d.decayDelta > 0 ? '+' : ''}${d.decayDelta.toFixed(1)} from the opening.` : ''
    return el('li', { style: `--key:${COLORS[i % COLORS.length]}` }, el('strong', {}, s.label), ` ${s.sub}. Chapter figures ${d.points.map(p => p.craftScore.toFixed(1)).join(', ')}.${change} ${d.reason || `Endurance ${score(d.enduranceScore)}.`}`)
  }))
}

// -------------------------------------------------------------------- planner

function renderPlan() {
  const form = $('plan-form')
  if (!form.checkValidity()) return $('plan').replaceChildren(empty('Enter a chapter count from 1 to 200 and a call budget of at least 1.'))
  const chapters = Number(form.chapters.value), budget = Number(form.budget.value)
  const lanes = data.laneCatalog.map(l => ({ ...l, categories: campaign?.lanes.find(c => c.id === l.id)?.categories || [] }))
  const plan = planStudio({ lanes, genre: form.genre.value, chapters, budget })
  const nodes = []
  if (budget < plan.minimumCalls) nodes.push(el('p', { className: 'lead' }, `This book needs at least ${plan.minimumCalls} calls, one for each chapter.`))
  else if (plan.pick) nodes.push(el('p', { className: 'lead' }, `${plan.pick.label} is the best supported choice at ${count(plan.pick.calls)} calls.`), el('p', { className: 'note' }, 'When two approaches land within 5 points, the cheaper one is recommended.'))
  else nodes.push(el('p', { className: 'lead' }, 'There is not enough evidence to recommend an approach for this kind of book yet.'), el('p', { className: 'note' }, 'The costs below are exact. The quality column fills in as campaigns finish.'))
  if (plan.mix) nodes.push(el('p', {}, `Your budget can also cover a council on ${plan.mix.council.length === 1 ? 'chapter' : 'chapters'} ${plan.mix.council.join(', ')} with one model writing the rest, for ${count(plan.mix.calls)} calls. Those are the opening, ending and midpoint first, then the rest in order. This split is a suggestion and has not been tested.`))
  nodes.push(el('div', { className: 'scroll' }, table(['Approach', 'Calls', 'Within budget', 'Fit for this book', 'Evidence covered'],
    plan.options.map(o => [o.label, count(o.calls), o.affordable ? 'Yes' : 'No', score(o.fit), percent(o.coverage)]), 'Every approach for this book')))
  $('plan').replaceChildren(...nodes)
}

// ------------------------------------------------------------- imported books

const STATUS = { measured: 'Measured', judged: 'Judged', telemetry: 'Statistics only', insufficient: 'Too little evidence', missing: 'Not tested' }

function renderBooks() {
  const track = $('track').value
  const inTrack = r => track === 'all' || r.track === track
  const runs = data.runs.filter(inTrack), rows = data.matrix.filter(inTrack)
  const total = runs.reduce((n, r) => n + r.totalWords, 0)
  $('books-summary').textContent = `${plural(runs.length, 'book')}, ${plural(rows.length, 'model')} and ${plural(total, 'word')} in this view. Listed alphabetically, because this evidence cannot support a ranking.`
  $('matrix').replaceChildren(rows.length
    ? table(['Model', ...data.roles.map(r => r.label), 'Surface statistics', 'Words'], rows.map(row => [
      row.label, ...data.roles.map(({ id }) => {
        const e = row.roles[id]
        return known(e.score) ? el('span', {}, el('b', {}, score(e.score)), el('span', { className: 'note' }, `${STATUS[e.status]}, ${e.n}`)) : el('span', { className: 'note' }, STATUS[e.status])
      }), score(row.proseTelemetry), count(row.totalWords)]), 'What each model has been tested on')
    : empty('Nothing has been imported for this track.'))
  $('excerpts').replaceChildren(...runs.filter(r => r.excerpts.length || r.media.length).map(r => el('article', { className: 'book' },
    el('h3', {}, r.title), el('p', { className: 'note' }, `${r.modelLabel}. ${plural(r.chapterCount, 'chapter')} tested${known(r.chaptersOutlined) ? ` of ${r.chaptersOutlined} outlined` : ''}.`),
    ...r.excerpts.map((e, i) => el('details', { open: i === 0 }, el('summary', {}, `Chapter ${e.chapterNum}. ${e.title}`), el('div', { className: 'text' }, e.text))),
    ...r.media.map(m => el('figure', {},
      m.kind === 'audio' ? el('audio', { controls: true, src: m.src }) : m.kind === 'video' ? el('video', { controls: true, src: m.src }) : el('img', { src: m.src, alt: m.caption || 'Comic panel', loading: 'lazy' }),
      m.caption && el('figcaption', {}, m.caption))))))
}

// -------------------------------------------------------------------- history

function renderHistory() {
  const day = iso => iso.slice(0, 10)
  const entries = [
    ...data.campaigns.map(c => ({ date: day(c.createdAt), title: `Campaign ${c.id}`, text: `${c.answer.text} It used assignment set ${c.suiteVersion} with ${plural(c.trials, 'trial')} and was judged by ${c.judges.join(' and ')}.${c.complete ? '' : ' The campaign is unfinished.'}`, campaign: c })),
    ...data.corrections.map(c => ({ ...c, title: `Correction. ${c.title}` })),
  ].sort((a, b) => b.date.localeCompare(a.date))
  $('log').replaceChildren(el('ol', { className: 'log' }, ...entries.map(e => el('li', {}, el('time', { dateTime: e.date }, e.date), el('div', {}, el('h3', {}, e.title), el('p', {}, e.text),
    e.campaign && el('button', { onclick: () => { pickCampaign(e.campaign.id); openTab('council', true) } }, 'Replay this campaign'))))))
}

// ---------------------------------------------------------------------- shell

function pickCampaign(id) {
  campaign = data.campaigns.find(c => c.id === id) || null
  if (campaign) $('campaign').value = campaign.id
  renderCouncil(); renderCards(); renderTimeline(); renderPlan()
}

const tabs = [...document.querySelectorAll('[role=tab]')]
function openTab(id, focus = false) {
  const target = tabs.find(t => t.getAttribute('aria-controls') === id) || tabs[0]
  for (const t of tabs) {
    const on = t === target
    t.setAttribute('aria-selected', String(on))
    t.tabIndex = on ? 0 : -1
    $(t.getAttribute('aria-controls')).hidden = !on
  }
  if (focus) target.focus()
  target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
tabs.forEach((t, i) => {
  t.addEventListener('click', () => { history.replaceState(null, '', `#${t.getAttribute('aria-controls')}`); openTab(t.getAttribute('aria-controls')) })
  t.addEventListener('keydown', e => {
    const move = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key]
    if (move === undefined) return
    e.preventDefault()
    openTab(tabs[(move + tabs.length) % tabs.length].getAttribute('aria-controls'), true)
  })
})
addEventListener('hashchange', () => openTab(location.hash.slice(1)))

try {
  const response = await fetch('data/leaderboard.json', { cache: 'no-store' })
  if (!response.ok) throw new Error(`the server answered ${response.status}`)
  data = await response.json()
  $('rehearsal').hidden = !data.simulated
  $('answer').textContent = data.answer.text
  $('facts').replaceChildren(...[['Campaigns', data.campaigns.length], ['Blind pairs to read', data.blindPairs.length], ['Imported books', data.runs.length]].flatMap(([k, v]) => [el('div', {}, el('dt', {}, k), el('dd', {}, count(v)))]))
  $('generated').textContent = `Updated ${new Date(data.generatedAt).toLocaleDateString('en-US', { dateStyle: 'long' })}`

  $('campaign').replaceChildren(...data.campaigns.map(c => el('option', { value: c.id }, `${c.id}, ${c.createdAt.slice(0, 10)}`)).reverse())
  $('campaign-pick').hidden = data.campaigns.length < 2
  $('campaign').addEventListener('change', e => pickCampaign(e.target.value))
  $('plan-form').genre.replaceChildren(...Object.entries(GENRES).map(([value, g]) => el('option', { value }, g.label)))
  $('plan-form').addEventListener('input', renderPlan)
  $('plan-form').addEventListener('submit', e => e.preventDefault())
  $('track').append(...[...new Set(data.runs.map(r => r.track))].map(t => el('option', { value: t }, t.replace('_', ' '))))
  $('track').addEventListener('change', renderBooks)

  pickCampaign(data.answer.campaignId || data.campaigns.at(-1)?.id)
  renderBooks(); renderHistory(); renderLedger(); nextPair(); renderEchoes(data.echoes)
} catch (e) {
  $('answer').textContent = `The results could not be loaded because ${e.message}.`
}
openTab(location.hash.slice(1))
