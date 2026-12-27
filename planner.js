// Studio planner. Pure functions shared by the page and the tests.
// It costs a book in model calls and recommends an approach only from evidence.

export const CALLS_PER_PIECE = { solo: 1, specialist: 3, council: 7, 'self-council': 7 }
// Below this gap, in points out of 100, the cheaper approach is recommended.
export const MEANINGFUL_GAP = 5

export const GENRES = {
  mystery: { label: 'Mystery or thriller', weights: { 'Fair technical puzzle': 3, 'Delayed payoff': 3, 'Contradiction recovery': 2, 'Character voice': 1 } },
  character: { label: 'Character driven', weights: { 'Character voice': 3, 'Quiet scene': 2, 'Emotional continuity': 3, 'Betrayal and motive': 2 } },
  series: { label: 'Long series', weights: { 'Series endurance': 4, 'Contradiction recovery': 3, 'Knowledge isolation': 2, 'Character voice': 2 } },
  commission: { label: 'Written to a strict brief', weights: { 'Author instructions': 4, 'Surgical revision': 3, 'Contradiction recovery': 2 } },
  audio: { label: 'Audiobook first', weights: { 'Audio adaptation': 4, 'Character voice': 3, 'Emotional continuity': 1 } },
}

const known = v => typeof v === 'number' && Number.isFinite(v)

// Averages whichever of the two measurements exist, and reports how much of what
// this kind of book needs was actually tested.
export function laneFit(lane, weights) {
  let sum = 0, covered = 0, total = 0
  for (const [category, weight] of Object.entries(weights)) {
    total += weight
    const found = (lane.categories || []).find(c => c.category === category)
    const scores = [found?.checkScore, found?.judgedShare].filter(known)
    if (!scores.length) continue
    sum += (scores.reduce((a, b) => a + b, 0) / scores.length) * weight
    covered += weight
  }
  return { fit: covered ? Math.round((sum / covered) * 10) / 10 : null, coverage: total ? covered / total : 0 }
}

// The chapters readers judge a book by come first. Opening, ending, midpoint.
export function keyChapters(count, chapters) {
  const order = [1, chapters, Math.ceil(chapters / 2), 2, chapters - 1]
  for (let i = 1; i <= chapters; i++) order.push(i)
  return [...new Set(order.filter(n => n >= 1 && n <= chapters))].slice(0, count).sort((a, b) => a - b)
}

export function planStudio({ lanes, genre, chapters, budget }) {
  const weights = GENRES[genre].weights
  const options = lanes.map(lane => {
    const calls = CALLS_PER_PIECE[lane.kind] * chapters
    return { id: lane.id, label: lane.label, kind: lane.kind, calls, affordable: calls <= budget, ...laneFit(lane, weights) }
  }).sort((a, b) => a.calls - b.calls || (b.fit ?? -1) - (a.fit ?? -1))

  const proven = options.filter(o => o.affordable && o.fit != null && o.coverage >= 0.5)
  const best = Math.max(...proven.map(o => o.fit))
  const pick = proven.filter(o => o.fit >= best - MEANINGFUL_GAP).sort((a, b) => a.calls - b.calls || b.fit - a.fit)[0] || null

  // A budget between one pass and a full council can still buy a council where it shows.
  const extra = CALLS_PER_PIECE.council - CALLS_PER_PIECE.solo
  const councilChapters = Math.max(0, Math.min(chapters, Math.floor((budget - chapters) / extra)))
  const mix = councilChapters > 0 && councilChapters < chapters
    ? { council: keyChapters(councilChapters, chapters), calls: chapters + councilChapters * extra }
    : null
  return { options, pick, mix, minimumCalls: chapters }
}
