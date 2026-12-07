// Teal Darts stats site: loads stats.json and renders per-game leaderboards + player pages (hash routing).
(() => {
  const app = document.getElementById('app');
  let S = null;
  let period = localStorage.getItem('period') || 'all';
  let game = localStorage.getItem('game') || 'x01';
  let sort = { key: null, asc: false };

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = (v, d = 1) => (v == null ? '–' : Number(v).toFixed(d));
  const pct = (v) => (v == null ? '–' : `${Number(v).toFixed(1)}%`);
  const num = (v) => (v == null ? '–' : v);
  const date = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const ago = (iso) => {
    if (!iso) return '';
    const d = Math.floor((Date.now() - Date.parse(iso)) / 86400000);
    return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
  };
  const link = (key, name) => (key ? `<a class="player-link" href="#/player/${encodeURIComponent(key)}">${esc(name)}</a>` : esc(name));
  const form = (f) => `<span class="form" aria-label="Recent form">${(f || []).slice(-5).map((r) => `<span class="${r}" title="${r === 'W' ? 'Win' : 'Loss'}">${r}</span>`).join('')}</span>`;

  // ------------------------------------------------------------ per-game definitions

  const COMMON = [
    { key: 'rating', label: 'Rating', fmt: num, title: 'Elo rating for this game (all-time)' },
    { key: 'matches', label: 'P', fmt: num, title: 'Matches played' },
    { key: 'wins', label: 'W', fmt: num, title: 'Matches won' },
    { key: 'legsWon', label: 'Legs', fmt: (v, row) => `${num(v)}<span class="muted">/${num(row.legsPlayed)}</span>`, title: 'Legs won / legs played', legsOnly: true },
    { key: 'winRate', label: 'Win %', fmt: pct },
  ];

  const GAMES = {
    x01: {
      label: 'X01',
      legs: true,
      cols: [
        { key: 'avg', label: 'Avg', fmt: (v) => fmt(v, 2), title: '3-dart average' },
        { key: 'first9', label: 'First 9', fmt: (v) => fmt(v, 2), title: 'Average of the first 9 darts of each leg' },
        { key: 'checkoutPct', label: 'CO %', fmt: pct, title: 'Checkout %: checkouts ÷ darts thrown at a double' },
        { key: 'highestCheckout', label: 'High CO', fmt: num, title: 'Highest checkout' },
        { key: 'bestLeg501', label: 'Best leg', fmt: num, title: 'Fewest darts to win a 501 leg', asc: true },
        { key: 't180', label: '180s', fmt: num },
      ],
      records: [
        ['highestCheckout', 'Highest checkout', ''],
        ['bestLeg501', 'Best 501 leg', ' darts'],
        ['bestMatchAvg', 'Best match average', ''],
        ['most180sMatch', 'Most 180s in a match', ''],
      ],
      tiles: (s) => [
        ['3-dart average', fmt(s.avg, 2), `First 9: ${fmt(s.first9, 2)}`],
        ['Checkout %', pct(s.checkoutPct), `${s.checkouts} of ${s.doubleAttempts} darts at a double`],
        ['Highest checkout', num(s.highestCheckout), `Best 501 leg: ${s.bestLeg501 ? s.bestLeg501 + ' darts' : '–'}`],
        ['Scoring', s.t180, `180s · ${s.t140} × 140+ · ${s.t100} × 100+`],
        ['Legs', `${s.legsWon}/${s.legsPlayed}`, `${pct(s.legWinRate)} legs won`],
      ],
      chart: '3-dart average per match',
      chartFmt: (v) => fmt(v, 2),
      matchStat: (p) => `${p.legs}${p.stat != null ? ` <span class="muted">· ${fmt(p.stat)}</span>` : ''}`,
      matchHead: 'Players (legs · avg)',
    },
    cricket: {
      label: 'Cricket',
      legs: true,
      cols: [
        { key: 'mpr', label: 'MPR', fmt: (v) => fmt(v, 2), title: 'Marks per round (3 darts)' },
        { key: 'legWinRate', label: 'Leg %', fmt: pct, title: 'Legs won' },
        { key: 'r5', label: '5+', fmt: num, title: 'Rounds with 5 or more marks' },
        { key: 'r7', label: '7+', fmt: num, title: 'Rounds with 7 or more marks' },
        { key: 'r9', label: '9', fmt: num, title: '9-mark rounds (three triples)' },
        { key: 'triples', label: 'Triples', fmt: num, title: 'Triples hit on 15–20' },
        { key: 'bullMarks', label: 'Bull marks', fmt: num, title: 'Marks on the bull (outer 1, bullseye 2)' },
        { key: 'bestMatchMpr', label: 'Best MPR', fmt: (v) => fmt(v, 2), title: 'Best MPR in a single match' },
      ],
      records: [
        ['bestMatchMpr', 'Best match MPR', ''],
        ['most9MarkRounds', 'Most 9-mark rounds in a match', ''],
        ['mostTriplesMatch', 'Most triples in a match', ''],
      ],
      tiles: (s) => [
        ['Marks per round', fmt(s.mpr, 2), `Best match: ${fmt(s.bestMatchMpr, 2)}`],
        ['Big rounds', s.r5, `5+ marks · ${s.r7} × 7+ · ${s.r9} × 9`],
        ['Triples', s.triples, `${s.bullMarks} bull marks`],
        ['Best round', s.bestRound ? `${s.bestRound} marks` : '–', `${s.marks} marks in ${s.rounds} rounds`],
        ['Legs', `${s.legsWon}/${s.legsPlayed}`, `${pct(s.legWinRate)} legs won`],
      ],
      chart: 'Marks per round per match',
      chartFmt: (v) => fmt(v, 2),
      matchStat: (p) => `${p.legs}${p.stat != null ? ` <span class="muted">· ${fmt(p.stat, 2)}</span>` : ''}`,
      matchHead: 'Players (legs · MPR)',
    },
    bermuda: {
      label: 'Bermuda',
      cols: [
        { key: 'avgScore', label: 'Avg score', fmt: num, title: 'Average final score' },
        { key: 'bestScore', label: 'Best', fmt: num, title: 'Best final score' },
        { key: 'hitRate', label: 'Hit %', fmt: pct, title: 'Darts that hit the round’s target' },
        { key: 'halvingsPerGame', label: 'Halvings', fmt: (v) => fmt(v, 1), title: 'Rounds without a hit (score halved), per game', asc: true },
        { key: 'bestRound', label: 'Best round', fmt: num, title: 'Most points in one round' },
      ],
      records: [
        ['bestScore', 'Best Bermuda score', ''],
        ['bestRound', 'Best single round', ' pts'],
      ],
      tiles: (s) => [
        ['Average score', num(s.avgScore), `Best: ${num(s.bestScore)}`],
        ['Hit rate', pct(s.hitRate), `${s.hits} of ${s.darts} darts on target`],
        ['Halvings per game', fmt(s.halvingsPerGame, 1), 'Rounds without a hit'],
        ['Best round', num(s.bestRound), 'points in one round'],
      ],
      chart: 'Final score per match',
      chartFmt: (v) => fmt(v, 0),
      matchStat: (p) => `${p.stat ?? '–'} <span class="muted">pts</span>`,
      matchHead: 'Players (points)',
    },
  };

  // ------------------------------------------------------------ leaderboard

  function leaderboardRows(cols) {
    const rows = [...(S.leaderboard[game]?.[period] ?? [])];
    if (sort.key && cols.some((c) => c.key === sort.key)) {
      const dir = sort.asc ? 1 : -1;
      const cmp = (av, bv) => (av == null ? (bv == null ? 0 : 1) : bv == null ? -1 : (av - bv) * dir); // empty values last
      rows.sort((a, b) => (b.ranked - a.ranked) || cmp(a[sort.key], b[sort.key]));
    }
    return rows;
  }

  function recordTiles(G) {
    const r = S.records[game] ?? {};
    return G.records.map(([id, label, unit]) => {
      const rec = r[id];
      return `<div class="card tile"><div class="label">${label}</div>
        <div class="value">${rec ? esc(rec.value) + unit : '–'}</div>
        <div class="sub">${rec ? `${link(rec.key, rec.name)} · ${date(rec.date)}` : 'not set yet'}</div></div>`;
    }).join('');
  }

  function renderHome() {
    const G = GAMES[game];
    const cols = [...COMMON.filter((c) => !c.legsOnly || G.legs), ...G.cols]; // Bermuda is a single game, no legs
    const rows = leaderboardRows(cols);
    const nCols = cols.length + 3;

    let body = '';
    let shownSep = false;
    let rank = 0;
    for (const p of rows) {
      if (!p.ranked && !shownSep) {
        body += `<tr class="sep"><td colspan="${nCols}">Not ranked yet: fewer than ${S.minMatchesForRanking} ${G.label} matches${period === 'd30' ? ' in the last 30 days' : ''}</td></tr>`;
        shownSep = true;
      }
      body += `<tr class="${p.ranked ? '' : 'unranked'}">
        <td class="rank">${p.ranked ? ++rank : ''}</td>
        <td class="l">${link(p.key, p.name)}</td>
        <td class="l">${form(p.form)}</td>
        ${cols.map((c) => `<td>${c.fmt(p[c.key], p)}</td>`).join('')}
      </tr>`;
    }

    const recent = S.recentMatches.filter((m) => m.type === game).slice(0, 15);
    app.innerHTML = `
      <h1>${G.label} leaderboard</h1>
      <div class="muted">${S.totals.byType[game] ?? 0} ${G.label} matches · ${S.totals.matches} matches in total</div>
      <div class="tiles">${recordTiles(G)}</div>
      <h2>${period === 'all' ? 'All time' : 'Last 30 days'}</h2>
      <div class="card table-wrap"><table>
        <thead><tr><th class="rank">#</th><th class="l">Player</th><th class="l">Form</th>
          ${cols.map((c) => `<th data-sort="${c.key}" title="${esc(c.title || '')}" class="${sort.key === c.key ? 'sorted' + (sort.asc ? ' asc' : '') : ''}">${c.label}</th>`).join('')}
        </tr></thead>
        <tbody>${body || `<tr><td colspan="${nCols}" class="l muted">No ${G.label} matches in this period.</td></tr>`}</tbody>
      </table></div>
      <h2>Recent ${G.label} matches</h2>
      ${matchTable(recent)}`;

    app.querySelectorAll('th[data-sort]').forEach((th) => th.addEventListener('click', () => {
      const col = cols.find((c) => c.key === th.dataset.sort);
      sort = sort.key === col.key ? { key: col.key, asc: !sort.asc } : { key: col.key, asc: !!col.asc };
      renderHome();
    }));
  }

  function matchTable(list) {
    if (!list.length) return '<p class="muted">No matches yet.</p>';
    const head = list.every((m) => m.type === list[0].type) && GAMES[list[0].type] ? GAMES[list[0].type].matchHead : 'Players';
    return `<div class="card table-wrap"><table class="matches">
      <thead><tr><th class="l">Date</th><th class="l">Game</th><th class="l">${head}</th></tr></thead>
      <tbody>${list.map((m) => {
        const G = GAMES[m.type];
        return `<tr>
        <td class="l muted">${date(m.date)}</td>
        <td class="l">${esc(m.variant)}</td>
        <td class="l">${m.players.map((p, i) => `<span class="${i === m.winner ? 'winner' : ''}">${link(p.key, p.name)} ${G ? G.matchStat(p) : ''}</span>`).join('<span class="vs">vs</span>')}</td>
      </tr>`;
      }).join('')}</tbody></table></div>`;
  }

  // ------------------------------------------------------------ player page

  function renderPlayer(key) {
    const p = S.players[key];
    if (!p) { app.innerHTML = '<a class="back" href="#/">← Leaderboard</a><p>Player not found.</p>'; return; }
    const G = GAMES[game];
    const g = p.games[game];
    const o = p.overall[period];
    const tile = ([label, value, sub = '']) => `<div class="card tile"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;
    const played = Object.keys(p.games).map((t) => GAMES[t]?.label).filter(Boolean).join(', ');

    let body;
    if (!g || !g[period].matches) {
      body = `<p class="muted">No ${G.label} matches${period === 'd30' ? ' in the last 30 days' : ''}. Plays: ${esc(played) || '–'}.</p>`;
    } else {
      const st = g[period];
      const matches = S.recentMatches.filter((m) => m.type === game && m.players.some((x) => x.key === key));
      body = `
        <div class="muted">${G.label} rating ${g.rating} · ${form(g.form)}</div>
        <div class="tiles">
          ${tile(['Win rate', pct(st.winRate), `${st.wins} W · ${st.losses} L`])}
          ${G.tiles(st).map(tile).join('')}
        </div>
        <h2>${G.chart}</h2>
        <div class="card chart" id="chart"></div>
        <div class="two-col">
          <div>
            <h2>Head to head</h2>
            <div class="card table-wrap"><table>
              <thead><tr><th class="l">Opponent</th><th>W</th><th>L</th><th>Win %</th></tr></thead>
              <tbody>${g.h2h.map((h) => `<tr><td class="l">${link(h.key, h.name)}</td><td>${h.wins}</td><td>${h.losses}</td>
                <td>${pct(h.wins + h.losses ? (h.wins / (h.wins + h.losses)) * 100 : null)}</td></tr>`).join('') || '<tr><td class="l muted" colspan="4">No opponents yet</td></tr>'}</tbody>
            </table></div>
          </div>
          <div>
            <h2>Results</h2>
            <div class="card table-wrap" style="max-height:420px;overflow-y:auto"><table>
              <thead><tr><th class="l">Date</th><th class="l">Result</th><th>${G === GAMES.bermuda ? 'Score' : G === GAMES.cricket ? 'MPR' : 'Avg'}</th><th>Rating</th></tr></thead>
              <tbody>${[...g.history].reverse().slice(0, 50).map((h) => `<tr><td class="l muted">${date(h.date)}</td>
                <td class="l">${form([h.won ? 'W' : 'L'])}</td><td>${h.value == null ? '–' : G.chartFmt(h.value)}</td><td>${h.rating}</td></tr>`).join('')}</tbody>
            </table></div>
          </div>
        </div>
        ${matches.length ? `<h2>Latest ${G.label} matches</h2>${matchTable(matches.slice(0, 10))}` : ''}`;
    }

    app.innerHTML = `
      <a class="back" href="#/">← Leaderboard</a>
      <h1>${esc(p.name)}</h1>
      <div class="muted">All games: ${o.matches} played · ${o.wins} won (${pct(o.winRate)}) · last played ${ago(p.lastPlayed)}</div>
      <h2 style="margin-top:18px">${G.label}</h2>
      ${body}`;
    const el = document.getElementById('chart');
    if (el) lineChart(el, g.history.filter((h) => h.value != null), G);
  }

  // Single-series line chart with crosshair + tooltip. No legend: the heading names the series.
  function lineChart(el, pts, G) {
    if (pts.length < 2) { el.innerHTML = '<p class="muted">Not enough matches for a chart yet.</p>'; return; }
    const W = el.clientWidth - 32, H = 260, m = { l: 40, r: 8, t: 10, b: 24 };
    const vals = pts.map((p) => p.value);
    const span = Math.max(...vals) - Math.min(...vals) || 1;
    const step = 10 ** Math.floor(Math.log10(span / 4)) * ([1, 2, 5, 10].find((f) => (span / 4) / 10 ** Math.floor(Math.log10(span / 4)) <= f));
    const lo = Math.max(0, Math.floor(Math.min(...vals) / step) * step);
    const hi = Math.ceil(Math.max(...vals) / step) * step || step;
    const x = (i) => m.l + (i / (pts.length - 1)) * (W - m.l - m.r);
    const y = (v) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b);
    const ticks = [];
    for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);
    const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
    el.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(G.chart)}, ${pts.length} matches">
        <g class="grid">${ticks.map((t) => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/>`).join('')}</g>
        <g class="axis">${ticks.map((t) => `<text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end">${t}</text>`).join('')}
          <text x="${m.l}" y="${H - 4}">${date(pts[0].date)}</text>
          <text x="${W - m.r}" y="${H - 4}" text-anchor="end">${date(pts[pts.length - 1].date)}</text></g>
        <path class="line" d="${path}"/>
        <line class="cross" y1="${m.t}" y2="${H - m.b}" visibility="hidden"/>
        <circle class="hover-dot" r="5" visibility="hidden"/>
        <rect x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent"/>
      </svg>
      <div class="tooltip" hidden></div>`;
    const svg = el.querySelector('svg');
    const cross = svg.querySelector('.cross'), dot = svg.querySelector('.hover-dot'), tip = el.querySelector('.tooltip');
    const hide = () => { cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); tip.hidden = true; };
    svg.addEventListener('mouseleave', hide);
    svg.addEventListener('mousemove', (e) => {
      const r = svg.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * W;
      const i = Math.max(0, Math.min(pts.length - 1, Math.round(((px - m.l) / (W - m.l - m.r)) * (pts.length - 1))));
      const p = pts[i];
      cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
      dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(p.value)); dot.setAttribute('visibility', 'visible');
      tip.innerHTML = `${date(p.date)} · ${p.won ? 'Won' : 'Lost'}<br>${esc(G.chart.replace(/ per match$/, ''))} <b>${G.chartFmt(p.value)}</b>`;
      tip.hidden = false;
      const tx = (x(i) / W) * r.width + 16;
      tip.style.left = `${Math.min(tx + 12, r.width - tip.offsetWidth)}px`;
      tip.style.top = `${(y(p.value) / H) * r.height - 10}px`;
    });
  }

  // ------------------------------------------------------------ routing & controls

  function route() {
    if (!S) return;
    const m = location.hash.match(/^#\/player\/(.+)$/);
    if (m) renderPlayer(decodeURIComponent(m[1]));
    else renderHome();
  }

  function syncControls() {
    document.querySelectorAll('#games button').forEach((b) => b.classList.toggle('on', b.dataset.game === game));
    document.querySelectorAll('#periods button').forEach((b) => b.classList.toggle('on', b.dataset.period === period));
  }

  document.querySelectorAll('#games button').forEach((b) => b.addEventListener('click', () => {
    game = b.dataset.game;
    sort = { key: null, asc: false };
    localStorage.setItem('game', game);
    syncControls();
    route();
  }));
  document.querySelectorAll('#periods button').forEach((b) => b.addEventListener('click', () => {
    period = b.dataset.period;
    localStorage.setItem('period', period);
    syncControls();
    route();
  }));
  if (!GAMES[game]) game = 'x01';
  syncControls();
  window.addEventListener('hashchange', () => { window.scrollTo(0, 0); route(); });
  window.addEventListener('resize', () => { if (location.hash.startsWith('#/player/')) route(); });

  fetch(`stats.json?t=${Date.now()}`)
    .then((r) => r.json())
    .then((data) => {
      S = data;
      document.getElementById('foot').textContent = `Updated ${new Date(S.generatedAt).toLocaleString()} · data from the office Autodarts board`;
      route();
    })
    .catch(() => { app.innerHTML = '<p>Could not load stats.json.</p>'; });
})();
