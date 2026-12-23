// Teal Darts stats site: loads stats.json and renders per-game leaderboards + player pages (hash routing).
(() => {
  const app = document.getElementById('app');
  let S = null;
  let period = localStorage.getItem('period') || 'all';
  let game = 'home';
  let sort = { key: null, asc: false };
  let achAll = false; // achievements feed expanded?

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
  // Elo is shown greyed out with a ? until the player has S.minMatchesForRating matches of that game.
  const ratingText = (v, rated) => (v == null ? '–' : rated ? v : `<span class="provisional" title="Provisional: fewer than ${S.minMatchesForRating ?? 20} matches of this game">${v}?</span>`);
  const link = (key, name) => (key ? `<a class="player-link" href="#/player/${encodeURIComponent(key)}">${esc(name)}</a>` : esc(name));
  // Link to the match page (matches/<id>.json is loaded when it opens).
  const mlink = (id, html, title = 'Match details') => (id ? `<a class="match-link" href="#/match/${encodeURIComponent(id)}" title="${title}">${html}</a>` : html);
  const form = (f) => `<span class="form" aria-label="Recent form">${(f || []).slice(-5).map((r) => `<span class="${r}" title="${r === 'W' ? 'Win' : 'Loss'}">${r}</span>`).join('')}</span>`;

  // ------------------------------------------------------------ per-game definitions

  const COMMON = [
    { key: 'rating', label: 'Rating', fmt: (v, row) => ratingText(v, row.rated), title: 'Elo rating for this game (all-time). Greyed out = provisional: too few matches to mean much yet' },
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

  // ------------------------------------------------------------ fun & achievements

  const ACH = {
    180: ['🎯', () => 'threw a 180'],
    bigFish: ['🐟', () => 'checked out 170, the Big Fish'],
    tonOut: ['💯', (a) => `checked out ${a.value}`],
    shanghaiOut: ['🔥', (a) => `checked out ${a.value} with a Shanghai`],
    bullFinish: ['🐂', () => 'finished on the bull'],
    madhouse: ['🏚️', () => 'won a leg on Madhouse (D1)'],
    nineDarter: ['👑', () => 'threw a nine-darter!'],
    shanghai: ['🔥', (a) => `hit a Shanghai on ${a.value}`],
    doubleClassic: ['✌️', () => 'hit a double classic'],
    tripleClassic: ['🤯', () => 'hit a triple classic'],
    hatTrick: ['🎩', () => 'hit a hat trick (3 bulls)'],
    nineMarks: ['🐴', () => 'scored 9 marks in one round'],
    bermudaClean: ['🧹', (a) => `played Bermuda without a single halving (${a.value} pts)`],
  };

  function achievementList(list, n) {
    if (!list?.length) return '<p class="muted">No achievements yet.</p>';
    return `<div class="card feed">${list.slice(0, n).map((a) => {
      const [icon, text] = ACH[a.type] ?? ['⭐', () => a.type];
      return `<div class="ach"><span class="ach-icon" aria-hidden="true">${icon}</span><div>
        <div>${link(a.key, a.name)} ${esc(text(a))}</div>
        <div class="sub muted">${a.detail ? `${esc(a.detail)} · ` : ''}${esc(a.variant)} · ${mlink(a.matchId, ago(a.date))}</div>
      </div></div>`;
    }).join('')}</div>`;
  }

  const FUN_COLS = [
    { key: 'darts', label: 'Darts', fmt: num, title: 'Darts thrown (all game types)' },
    { key: 'misses', label: 'Misses', fmt: num, title: 'Darts that missed the board, including bounce-outs' },
    { key: 'missPct', label: 'Miss %', fmt: pct },
    { key: 'bounces', label: 'Bounce-outs', fmt: num },
    { key: 't1', label: 'T1', fmt: num, title: 'Treble 1s' },
    { key: 'classics', label: 'Classics', fmt: num, title: 'S20, S1 and S5 in one turn' },
    { key: 'doubleClassics', label: 'Dbl classics', fmt: num, title: 'D20, D1 and D5 in one turn' },
    { key: 'tripleClassics', label: 'Tpl classics', fmt: num, title: 'T20, T1 and T5 in one turn' },
    { key: 'shanghais', label: 'Shanghais', fmt: num, title: 'Single, double and treble of one number in one turn' },
    { key: 't180', label: '180s', fmt: num },
    { key: 'tonOuts', label: '100+ outs', fmt: num, title: 'Checkouts of 100 or more' },
    { key: 'bullFinishes', label: 'Bull outs', fmt: num, title: 'Legs finished on the bullseye' },
    { key: 'achievements', label: 'Achievements', fmt: num, title: 'Total achievements (see the feed above)' },
  ];

  const CT_COLS = [
    { key: 'games', label: 'Games', fmt: num, title: 'Cut-throat games played' },
    { key: 'wins', label: 'W', fmt: num },
    { key: 'highScore', label: 'Highest score', fmt: num, title: 'Most points taken in one cut-throat leg' },
    { key: 'avgScore', label: 'Avg score', fmt: num, title: 'Average points taken per game' },
    { key: 'given', label: 'Points dealt', fmt: num, title: 'Points this player gave to opponents' },
    { key: 'avgGiven', label: 'Dealt / game', fmt: num },
  ];

  /** Sorts by the clicked column when it belongs to this table; empty values last. */
  function sortRows(rows, cols, keepRanked = false) {
    rows = [...rows];
    if (sort.key && cols.some((c) => c.key === sort.key)) {
      const dir = sort.asc ? 1 : -1;
      const cmp = (av, bv) => (av == null ? (bv == null ? 0 : 1) : bv == null ? -1 : (av - bv) * dir);
      rows.sort((a, b) => (keepRanked ? b.ranked - a.ranked : 0) || cmp(a[sort.key], b[sort.key]));
    }
    return rows;
  }
  const headCells = (cols) => cols.map((c) => `<th data-sort="${c.key}" title="${esc(c.title || '')}" class="${sort.key === c.key ? 'sorted' + (sort.asc ? ' asc' : '') : ''}">${c.label}</th>`).join('');
  function bindSort(cols, rerender) {
    app.querySelectorAll('th[data-sort]').forEach((th) => th.addEventListener('click', () => {
      const col = cols.find((c) => c.key === th.dataset.sort);
      if (!col) return;
      sort = sort.key === col.key ? { key: col.key, asc: !sort.asc } : { key: col.key, asc: !!col.asc };
      rerender();
    }));
  }
  function simpleTable(cols, rows, empty) {
    return `<div class="card table-wrap"><table>
      <thead><tr><th class="l">Player</th>${headCells(cols)}</tr></thead>
      <tbody>${rows.map((p) => `<tr><td class="l">${link(p.key, p.name)}</td>${cols.map((c) => `<td>${c.fmt(p[c.key], p)}</td>`).join('')}</tr>`).join('')
        || `<tr><td colspan="${cols.length + 1}" class="l muted">${empty}</td></tr>`}</tbody>
    </table></div>`;
  }

  // Legs per game type in the last 7 days. Each game type keeps its own colour (never re-assigned by rank).
  const TYPE_SLICES = [
    ['x01', 'X01', 'var(--c1)'],
    ['cricket', 'Cricket', 'var(--c2)'],
    ['bermuda', 'Bermuda', 'var(--c3)'],
    ['other', 'Other games', 'var(--c4)'],
  ];

  function activitySection() {
    const a = S.activity;
    if (!a) return '';
    const head = `<div class="section-head"><h2>Last ${a.days} days</h2></div>`;
    if (!a.matches) return `${head}<p class="muted">No matches in the last ${a.days} days.</p>`;
    const slices = TYPE_SLICES.map(([k, label, color]) => ({ k, label, color, ...a.byType[k] })).filter((x) => x.legs > 0);
    const total = slices.reduce((n, x) => n + x.legs, 0);
    const R = 66, C = 2 * Math.PI * R, gap = slices.length > 1 ? 3 : 0;
    let offset = 0;
    const arcs = slices.map((x) => {
      const len = (x.legs / total) * C;
      const arc = `<circle class="slice" data-k="${x.k}" r="${R}" cx="90" cy="90" stroke="${x.color}"
        stroke-dasharray="${Math.max(0.5, len - gap)} ${C}" stroke-dashoffset="${-offset}"/>`;
      offset += len;
      return arc;
    }).join('');
    const legend = slices.map((x) => `<div class="legend-row" data-k="${x.k}">
        <span class="swatch" style="background:${x.color}"></span><span class="l-name">${x.label}</span>
        <span class="l-val">${x.legs} legs</span><span class="l-pct muted">${Math.round((x.legs / total) * 100)}%</span>
        <span class="l-sub muted">${x.matches} match${x.matches === 1 ? '' : 'es'}</span></div>`).join('');
    return `${head}
      <div class="tiles">
        <div class="card tile"><div class="label">Matches played</div><div class="value">${a.matches}</div><div class="sub">last ${a.days} days</div></div>
        <div class="card tile"><div class="label">Legs played</div><div class="value">${a.legs}</div><div class="sub">all game types</div></div>
        <div class="card tile"><div class="label">Players</div><div class="value">${a.players}</div><div class="sub">threw at least one dart</div></div>
      </div>
      <div class="card donut-card" id="donut">
        <div class="donut-wrap">
          <svg viewBox="0 0 180 180" role="img" aria-label="Legs per game type, last ${a.days} days: ${slices.map((x) => `${x.label} ${x.legs}`).join(', ')}">
            <g transform="rotate(-90 90 90)">${arcs}</g>
            <text x="90" y="88" text-anchor="middle" class="donut-total">${total}</text>
            <text x="90" y="106" text-anchor="middle" class="donut-unit">legs</text>
          </svg>
          <div class="tooltip" hidden></div>
        </div>
        <div class="legend"><div class="legend-title muted">Legs per game type</div>${legend}</div>
      </div>`;
  }

  function bindDonut() {
    const card = document.getElementById('donut');
    if (!card) return;
    const tip = card.querySelector('.tooltip');
    const wrap = card.querySelector('.donut-wrap');
    const show = (k, e) => {
      const x = TYPE_SLICES.find(([key]) => key === k);
      const d = S.activity.byType[k];
      card.querySelectorAll('[data-k]').forEach((el) => el.classList.toggle('dim', el.dataset.k !== k));
      if (!e) return;
      const r = wrap.getBoundingClientRect();
      tip.innerHTML = `<b>${x[1]}</b><br>${d.legs} legs · ${d.matches} match${d.matches === 1 ? '' : 'es'}`;
      tip.hidden = false;
      tip.style.left = `${Math.min(e.clientX - r.left + 12, r.width - tip.offsetWidth)}px`;
      tip.style.top = `${e.clientY - r.top + 12}px`;
    };
    const clear = () => { tip.hidden = true; card.querySelectorAll('.dim').forEach((el) => el.classList.remove('dim')); };
    card.querySelectorAll('.slice').forEach((el) => {
      el.addEventListener('mousemove', (e) => show(el.dataset.k, e));
      el.addEventListener('mouseleave', clear);
    });
    card.querySelectorAll('.legend-row').forEach((el) => {
      el.addEventListener('mouseenter', () => show(el.dataset.k));
      el.addEventListener('mouseleave', clear);
    });
  }

  function renderOverview() {
    const feed = S.fun?.achievements ?? [];
    const top = (S.leaderboard.x01?.[period] ?? [])
      .filter((p) => p.ranked && p.avg != null)
      .sort((a, b) => b.avg - a.avg)
      .slice(0, 5);
    const goto = (g, text) => `<a href="#/" class="goto" data-goto="${g}">${text} →</a>`;
    app.innerHTML = `
      <div id="live">${liveSection()}</div>
      <div class="join-box"></div>
      ${recapSection()}
      <div class="section-head"><h2>Latest achievements</h2>${goto('fun', 'All achievements')}</div>
      ${achievementList(feed, 3)}
      <div class="section-head"><h2>Recent matches</h2></div>
      ${matchTable(S.recentMatches.slice(0, 10))}
      <div class="section-head"><h2>Top 5 X01 averages · ${period === 'all' ? 'all time' : 'last 30 days'}</h2>${goto('x01', 'Full X01 leaderboard')}</div>
      <div class="card table-wrap"><table>
        <thead><tr><th class="rank">#</th><th class="l">Player</th><th class="l">Form</th><th>Avg</th><th>First 9</th><th>CO %</th><th>P</th><th>Win %</th></tr></thead>
        <tbody>${top.map((p, i) => `<tr>
          <td class="rank">${i + 1}</td><td class="l">${link(p.key, p.name)}</td><td class="l">${form(p.form)}</td>
          <td><b>${fmt(p.avg, 2)}</b></td><td>${fmt(p.first9, 2)}</td><td>${pct(p.checkoutPct)}</td><td>${p.matches}</td><td>${pct(p.winRate)}</td>
        </tr>`).join('') || `<tr><td colspan="8" class="l muted">Nobody has played ${S.minMatchesForRanking} X01 matches${period === 'd30' ? ' in the last 30 days' : ''} yet.</td></tr>`}</tbody>
      </table></div>
      ${activitySection()}`;
    bindDonut();
    app.querySelectorAll('[data-goto]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      setGame(a.dataset.goto);
    }));
  }

  function renderFun() {
    const F = S.fun ?? { leaderboard: {}, achievements: [] };
    const rows = sortRows(F.leaderboard[period] ?? [], FUN_COLS);
    const feed = F.achievements ?? [];
    app.innerHTML = `
      <h1>Fun &amp; achievements</h1>
      <div class="muted">Counted over every game type: X01, Cricket, Bermuda and the rest.</div>
      <h2>Latest achievements</h2>
      ${achievementList(feed, achAll ? 100 : 5)}
      ${feed.length > 5 ? `<button class="more" id="more">${achAll ? 'Show fewer' : `Show more (${feed.length})`}</button>` : ''}
      <h2>Hall of fame &amp; shame · ${period === 'all' ? 'all time' : 'last 30 days'}</h2>
      ${simpleTable(FUN_COLS, rows, 'No darts thrown in this period.')}`;
    document.getElementById('more')?.addEventListener('click', () => { achAll = !achAll; renderFun(); });
    bindSort(FUN_COLS, renderFun);
  }

  function cutThroatSection() {
    const rows = S.fun?.cutthroat?.[period] ?? [];
    if (!rows.length) return '';
    return `
      <h2>Cut-throat: highest scores</h2>
      <p class="muted" style="margin-top:-4px">In cut-throat your extra marks give points to your opponents, so the lowest score wins.
        This table shows who took the most points.</p>
      ${simpleTable(CT_COLS, sortRows(rows, CT_COLS), '')}`;
  }

  // ------------------------------------------------------------ leaderboard

  function leaderboardRows(cols) {
    const rows = [...(S.leaderboard[game]?.[period] ?? [])];
    if (sort.key && cols.some((c) => c.key === sort.key)) {
      const dir = sort.asc ? 1 : -1;
      const cmp = (av, bv) => (av == null ? (bv == null ? 0 : 1) : bv == null ? -1 : (av - bv) * dir); // empty values last
      // Provisional ratings sort below established ones, whichever direction.
      const rated = (a, b) => (sort.key === 'rating' ? (b.rated ?? true) - (a.rated ?? true) : 0);
      rows.sort((a, b) => (b.ranked - a.ranked) || rated(a, b) || cmp(a[sort.key], b[sort.key]));
    }
    return rows;
  }

  function recordTiles(G) {
    const r = S.records[game] ?? {};
    return G.records.map(([id, label, unit]) => {
      const rec = r[id];
      return `<div class="card tile"><div class="label">${label}</div>
        <div class="value">${rec ? esc(rec.value) + unit : '–'}</div>
        <div class="sub">${rec ? `${link(rec.key, rec.name)} · ${mlink(rec.matchId, date(rec.date))}` : 'not set yet'}</div></div>`;
    }).join('');
  }

  function renderHome() {
    if (game === 'home') return renderOverview();
    if (game === 'fun') return renderFun();
    if (game === 'office') return renderOffice();
    if (game === 'tournament') return renderTournament();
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
      ${game === 'cricket' ? cutThroatSection() : ''}
      <h2>Recent ${G.label} matches</h2>
      ${matchTable(recent)}`;

    bindSort([...cols, ...(game === 'cricket' ? CT_COLS : [])], renderHome);
  }

  function matchTable(list) {
    if (!list.length) return '<p class="muted">No matches yet.</p>';
    const head = list.every((m) => m.type === list[0].type) && GAMES[list[0].type] ? GAMES[list[0].type].matchHead : 'Players';
    return `<div class="card table-wrap"><table class="matches">
      <thead><tr><th class="l">Date</th><th class="l">Game</th><th class="l">${head}</th></tr></thead>
      <tbody>${list.map((m) => {
        const G = GAMES[m.type];
        return `<tr class="clickable" data-match="${esc(m.id)}">
        <td class="l muted">${mlink(m.id, date(m.date))}</td>
        <td class="l">${esc(m.variant)}</td>
        <td class="l">${m.players.map((p, i) => `<span class="${i === m.winner ? 'winner' : ''}">${link(p.key, p.name)} ${G ? G.matchStat(p) : ''}</span>`).join('<span class="vs">vs</span>')}</td>
      </tr>`;
      }).join('')}</tbody></table></div>`;
  }

  // ------------------------------------------------------------ player page

  function renderPlayer(key) {
    const p = S.players[key];
    if (!p) { app.innerHTML = '<a class="back" href="#/">← Leaderboard</a><p>Player not found.</p>'; return; }
    if (game === 'fun') return renderPlayerFun(p);
    const view = GAMES[game] ? game : 'x01'; // Home and Office have no game of their own: show X01
    const G = GAMES[view];
    const g = p.games[view];
    const o = p.overall[period];
    const tile = ([label, value, sub = '']) => `<div class="card tile"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;
    const played = Object.keys(p.games).map((t) => GAMES[t]?.label).filter(Boolean).join(', ');

    let body;
    if (!g || !g[period].matches) {
      body = `<p class="muted">No ${G.label} matches${period === 'd30' ? ' in the last 30 days' : ''}. Plays: ${esc(played) || '–'}.</p>`;
    } else {
      const st = g[period];
      const matches = S.recentMatches.filter((m) => m.type === view && m.players.some((x) => x.key === key));
      body = `
        <div class="muted">${G.label} rating ${ratingText(g.rating, g.rated)}${g.rated === false ? ` (provisional until ${S.minMatchesForRating} matches, now ${g.all.matches})` : ''} · ${form(g.form)}</div>
        <div class="tiles">
          ${tile(['Win rate', pct(st.winRate), `${st.wins} W · ${st.losses} L`])}
          ${G.tiles(st).map(tile).join('')}
        </div>
        ${progressSection(view)}
        ${view === 'x01' ? x01Extras(p) : ''}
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
              <tbody>${[...g.history].reverse().slice(0, 50).map((h) => `<tr class="clickable" data-match="${esc(h.matchId)}"><td class="l muted">${mlink(h.matchId, date(h.date))}</td>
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
      ${playerTop(p)}
      <h2 style="margin-top:18px">${G.label}</h2>
      ${body}`;
    if (g) bindProgress(view, g.history.filter((h) => period !== 'd30' || Date.parse(h.date) >= Date.parse(S.generatedAt) - 30 * 86400000));
  }

  // ------------------------------------------------------------ progression chart

  // What can be charted per game. A per-match value is num/den × mul from the match's raw totals
  // (history[].s), so the smoothed line is a true average over several matches, not an average of averages.
  const PROGRESS = {
    x01: [
      { id: 'avg', label: '3-dart average', num: 'pts', den: 'darts', mul: 3, d: 2 },
      { id: 'first9', label: 'First 9', num: 'f9p', den: 'f9d', mul: 3, d: 2 },
      { id: 'co', label: 'Checkout %', num: 'co', den: 'att', mul: 100, d: 1, unit: '%' },
      { id: 'rating', label: 'Rating', d: 0 },
    ],
    cricket: [
      { id: 'mpr', label: 'Marks per round', num: 'marks', den: 'rounds', mul: 1, d: 2 },
      { id: 'triples', label: 'Triples per round', num: 'triples', den: 'rounds', mul: 1, d: 2 },
      { id: 'rating', label: 'Rating', d: 0 },
    ],
    bermuda: [
      { id: 'score', label: 'Final score', num: 'score', d: 0 },
      { id: 'hit', label: 'Hit %', num: 'hits', den: 'darts', mul: 100, d: 1, unit: '%' },
      { id: 'rating', label: 'Rating', d: 0 },
    ],
  };
  const SMOOTH = 10; // smoothed line = average of the last 10 matches
  const progressPick = JSON.parse(localStorage.getItem('progress') || '{}'); // chosen metric per game

  /** Per-match value of metric M, or null when the match has nothing to measure (e.g. no darts at a double). */
  function metricValue(h, M) {
    if (M.id === 'rating') return h.rating;
    const s = h.s || {};
    if (!M.den) return s[M.num] ?? null;
    return s[M.den] ? (s[M.num] / s[M.den]) * M.mul : null;
  }

  /** Average over the last SMOOTH matches up to i: summed totals for ratios, plain mean otherwise. */
  function smoothed(pts, i, M) {
    const win = pts.slice(Math.max(0, i - SMOOTH + 1), i + 1);
    if (M.id === 'rating') return pts[i].v; // a rating is already a running number
    if (!M.den) return win.reduce((t, p) => t + p.v, 0) / win.length;
    const n = win.reduce((t, p) => t + p.h.s[M.num], 0), d = win.reduce((t, p) => t + p.h.s[M.den], 0);
    return (n / d) * M.mul;
  }

  /** Least-squares straight line through the per-match values (x = match number). */
  function trendLine(pts) {
    const n = pts.length, mx = (n - 1) / 2, my = pts.reduce((t, p) => t + p.v, 0) / n;
    let sxy = 0, sxx = 0;
    pts.forEach((p, i) => { sxy += (i - mx) * (p.v - my); sxx += (i - mx) ** 2; });
    const slope = sxx ? sxy / sxx : 0;
    return (i) => my + slope * (i - mx);
  }

  function progressSection(view) {
    const metrics = PROGRESS[view];
    const id = metrics.some((M) => M.id === progressPick[view]) ? progressPick[view] : metrics[0].id;
    return `
      <div class="prog-head">
        <h2>Progression</h2>
        <div class="seg small" id="prog-metric" role="group" aria-label="Stat to chart">
          ${metrics.map((M) => `<button data-metric="${M.id}" class="${M.id === id ? 'on' : ''}">${M.label}</button>`).join('')}
        </div>
      </div>
      <div class="card chart" id="chart"></div>`;
  }

  function bindProgress(view, history) {
    const el = document.getElementById('chart');
    if (!el) return;
    const draw = () => {
      const metrics = PROGRESS[view];
      const M = metrics.find((x) => x.id === progressPick[view]) ?? metrics[0];
      document.querySelectorAll('#prog-metric button').forEach((b) => b.classList.toggle('on', b.dataset.metric === M.id));
      progressChart(el, history, M);
    };
    document.querySelectorAll('#prog-metric button').forEach((b) => b.addEventListener('click', () => {
      progressPick[view] = b.dataset.metric;
      localStorage.setItem('progress', JSON.stringify(progressPick));
      draw();
    }));
    draw();
  }

  // Dots = each match, solid line = average of the last 10 matches, dashed line = overall trend.
  function progressChart(el, history, M) {
    const f = (v) => (v == null ? '–' : `${Number(v).toFixed(M.d)}${M.unit || ''}`);
    const pts = history.map((h) => ({ h, v: metricValue(h, M) })).filter((p) => p.v != null);
    if (pts.length < 2) { el.innerHTML = `<p class="muted">Not enough matches with a ${esc(M.label.toLowerCase())} for a chart yet.</p>`; return; }
    pts.forEach((p, i) => { p.s = smoothed(pts, i, M); });
    const trend = pts.length >= 3 ? trendLine(pts) : null;
    const isRating = M.id === 'rating';

    const W = el.clientWidth - 32, H = 280, m = { l: 44, r: 10, t: 10, b: 24 };
    const vals = pts.map((p) => p.v);
    const min = Math.min(...vals), max = Math.max(...vals);
    const span = max - min || 1;
    const mag = 10 ** Math.floor(Math.log10(span / 4));
    const step = mag * [1, 2, 5, 10].find((k) => span / 4 / mag <= k);
    const lo = isRating ? Math.floor(min / step) * step : Math.max(0, Math.floor(min / step) * step);
    const hi = Math.ceil(max / step) * step || step;
    const x = (i) => m.l + (i / (pts.length - 1)) * (W - m.l - m.r);
    const y = (v) => m.t + (1 - (v - lo) / (hi - lo || 1)) * (H - m.t - m.b);
    const ticks = [];
    for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);
    const path = (fn) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(fn(p, i)).toFixed(1)}`).join('');
    const mid = Math.floor((pts.length - 1) / 2);

    let summary = '';
    if (trend) {
      const a = trend(0), b = trend(pts.length - 1), d = b - a;
      const cls = Math.abs(d) < 10 ** -M.d ? '' : d > 0 ? 'up' : 'down';
      summary = `Trend over ${pts.length} matches: <b>${f(a)}</b> → <b>${f(b)}</b>
        <span class="delta ${cls}">${d >= 0 ? '+' : '−'}${f(Math.abs(d))}</span>`;
      if (!isRating) summary += ` · last ${Math.min(SMOOTH, pts.length)} matches: <b>${f(pts[pts.length - 1].s)}</b>`;
    }

    el.innerHTML = `
      <div class="legend">
        ${isRating ? '' : '<span><i class="sw dots"></i>Each match</span>'}
        <span><i class="sw line"></i>${isRating ? 'Rating' : `Average of last ${SMOOTH} matches`}</span>
        ${trend ? '<span><i class="sw trend"></i>Trend</span>' : ''}
      </div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(M.label)} per match, ${pts.length} matches">
        <g class="grid">${ticks.map((t) => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/>`).join('')}</g>
        <g class="axis">${ticks.map((t) => `<text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end">${t}${M.unit || ''}</text>`).join('')}
          <text x="${m.l}" y="${H - 4}">${date(pts[0].h.date)}</text>
          ${pts.length > 6 ? `<text x="${x(mid)}" y="${H - 4}" text-anchor="middle">${date(pts[mid].h.date)}</text>` : ''}
          <text x="${W - m.r}" y="${H - 4}" text-anchor="end">${date(pts[pts.length - 1].h.date)}</text></g>
        ${isRating ? '' : `<g class="dots">${pts.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="4"/>`).join('')}</g>`}
        <path class="line" d="${path((p) => p.s)}"/>
        ${trend ? `<path class="trend" d="M${x(0)},${y(trend(0))}L${x(pts.length - 1)},${y(trend(pts.length - 1))}"/>` : ''}
        <line class="cross" y1="${m.t}" y2="${H - m.b}" visibility="hidden"/>
        <circle class="hover-dot" r="5" visibility="hidden"/>
        <rect x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent"/>
      </svg>
      <div class="tooltip" hidden></div>
      ${summary ? `<div class="trend-sum muted">${summary}</div>` : ''}`;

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
      dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(p.v)); dot.setAttribute('visibility', 'visible');
      tip.innerHTML = `${date(p.h.date)} · ${p.h.won ? 'Won' : 'Lost'}<br>${esc(M.label)} <b>${f(p.v)}</b>`
        + (isRating ? '' : `<br><span class="muted">Last ${Math.min(SMOOTH, i + 1)}:</span> ${f(p.s)}`)
        + (trend ? `<br><span class="muted">Trend:</span> ${f(trend(i))}` : '');
      tip.hidden = false;
      const tx = (x(i) / W) * r.width + 16;
      tip.style.left = `${Math.max(0, Math.min(tx + 12, r.width - tip.offsetWidth))}px`;
      tip.style.top = `${(y(p.v) / H) * r.height + 20}px`;
    });
  }

  function renderPlayerFun(p) {
    const f = p.fun?.[period];
    const o = p.overall[period];
    const tile = ([label, value, sub = '']) => `<div class="card tile"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;
    app.innerHTML = `
      <a class="back" href="#/">← Leaderboard</a>
      <h1>${esc(p.name)}</h1>
      <div class="muted">All games: ${o.matches} played · ${o.wins} won (${pct(o.winRate)}) · last played ${ago(p.lastPlayed)}</div>
      <h2 style="margin-top:18px">Fun</h2>
      ${f && f.darts ? `<div class="tiles">
        ${tile(['Misses', f.misses, `${pct(f.missPct)} of ${f.darts} darts`])}
        ${tile(['Bounce-outs', f.bounces])}
        ${tile(['T1s', f.t1, 'treble 1s'])}
        ${tile(['Classics', f.classics, `${f.doubleClassics} double · ${f.tripleClassics} triple`])}
        ${tile(['Shanghais', f.shanghais])}
        ${tile(['Achievements', f.achievements, `${f.t180} × 180 · ${f.tonOuts} × 100+ out · ${f.bullFinishes} bull out`])}
      </div>` : '<p class="muted">No darts thrown in this period.</p>'}
      ${p.cutthroat ? `<h2>Cut-throat</h2><div class="tiles">
        ${tile(['Highest score', p.cutthroat[period].highScore ?? '–', 'most points taken in one leg'])}
        ${tile(['Points dealt', p.cutthroat[period].given, `${p.cutthroat[period].games} games`])}
      </div>` : ''}
      <h2>Achievements</h2>
      ${achievementList(p.fun?.achievements, 50)}`;
  }

  // ------------------------------------------------------------ extras: recap, office tab, player extras, compare

  const monthName = (ym) => new Date(`${ym}-01T12:00:00Z`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const who = (x) => (x ? link(x.key, x.name) : '<span class="muted">–</span>');
  const tileHtml = ([label, value, sub = '']) => `<div class="card tile"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;

  /** "This week" on Home: who did what in the last 7 days. */
  function recapSection() {
    const r = S.office?.recap;
    if (!r) return '';
    const head = `<div class="section-head first"><h2>This week</h2><span class="muted small">${r.matches} matches · ${r.players} players · ${r.darts.toLocaleString()} darts</span></div>`;
    if (!r.items.length) return `${head}<p class="muted">No matches in the last 7 days.</p>`;
    return `${head}<div class="tiles recap">${r.items.map((x) => tileHtml([x.label, who(x), esc(x.value)])).join('')}</div>`;
  }

  // ---- Office tab

  function renderOffice() {
    const o = S.office;
    if (!o) { app.innerHTML = '<p class="muted">No data yet.</p>'; return; }
    const cur = o.monthly.find((m) => m.current);
    const monthTable = cur?.table?.length ? `<div class="card table-wrap"><table>
        <thead><tr><th class="rank">#</th><th class="l">Player</th><th>X01 avg</th><th>X01 matches</th><th>Matches</th><th>Wins</th></tr></thead>
        <tbody>${cur.table.map((x, i) => `<tr class="${x.x01 >= 5 ? '' : 'unranked'}"><td class="rank">${x.x01 >= 5 ? i + 1 : ''}</td>
          <td class="l">${link(x.key, x.name)}</td><td><b>${fmt(x.avg, 2)}</b></td><td>${x.x01}</td><td>${x.matches}</td><td>${x.wins}</td></tr>`).join('')}</tbody>
      </table></div><p class="muted small">Ranked from 5 X01 matches this month. The month's best average becomes champion.</p>`
      : '<p class="muted">No matches this month yet.</p>';

    const champs = `<div class="card table-wrap"><table>
        <thead><tr><th class="l">Month</th><th class="l">🏆 Champion (X01 avg)</th><th class="l">Most wins</th><th class="l">Most active</th><th>Matches</th><th>Darts</th></tr></thead>
        <tbody>${o.monthly.map((m) => `<tr><td class="l">${monthName(m.month)}${m.current ? ' <span class="muted small">(so far)</span>' : ''}</td>
          <td class="l">${m.champion ? `${who(m.champion)} <span class="muted">${fmt(m.champion.value, 2)}</span>` : '<span class="muted">–</span>'}</td>
          <td class="l">${m.mostWins ? `${who(m.mostWins)} <span class="muted">${m.mostWins.value}</span>` : '–'}</td>
          <td class="l">${m.mostActive ? `${who(m.mostActive)} <span class="muted">${m.mostActive.value}</span>` : '–'}</td>
          <td>${m.matches}</td><td>${m.darts.toLocaleString()}</td></tr>`).join('')}</tbody>
      </table></div>`;

    const small = (rows, cols, empty) => `<div class="card table-wrap"><table>
        <thead><tr><th class="l">Player</th>${cols.map(([l]) => `<th>${l}</th>`).join('')}</tr></thead>
        <tbody>${rows.map((x) => `<tr><td class="l">${link(x.key, x.name)}</td>${cols.map(([, f]) => `<td>${f(x)}</td>`).join('')}</tr>`).join('')
          || `<tr><td class="l muted" colspan="${cols.length + 1}">${empty}</td></tr>`}</tbody></table></div>`;
    const signed = (v, d = 2) => (v == null ? '–' : `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(d)}`);

    const rivals = o.rivalries.length ? `<div class="card table-wrap"><table>
        <thead><tr><th class="l">Rivalry</th><th>Score</th><th>Games</th><th class="l">On a run</th><th class="l">Last game</th></tr></thead>
        <tbody>${o.rivalries.map((r) => `<tr>
          <td class="l">${link(r.a.key, r.a.name)} <span class="vs">vs</span> ${link(r.b.key, r.b.name)}</td>
          <td><b>${r.a.wins} – ${r.b.wins}</b></td><td>${r.games}</td>
          <td class="l">${r.streak.n >= 2 ? `${esc(r.streak.name)} ${r.streak.n}× 🔥` : '<span class="muted">–</span>'}</td>
          <td class="l muted">${ago(r.last.date)}</td></tr>`).join('')}</tbody></table></div>
        <p class="muted small">1-on-1 matches, all game types, from 3 games together. <a href="#/compare">Compare any two players →</a></p>`
      : '<p class="muted">No pair has played 3 matches against each other yet.</p>';

    app.innerHTML = `
      <div class="section-head first"><h2>${cur ? monthName(cur.month) : 'This month'}</h2></div>
      ${monthTable}
      <h2>Monthly champions</h2>
      ${champs}
      <div class="two-col">
        <div><h2>Most improved</h2>
          ${small(o.improved, [['Now', (x) => fmt(x.now, 2)], ['Before', (x) => fmt(x.before, 2)], ['Change', (x) => `<b>${signed(x.delta)}</b>`]], 'Needs 5 X01 matches in the last 30 days and 5 before.')}
          <p class="muted small">X01 average, last 30 days vs. everything before.</p></div>
        <div><h2>Biggest rating gain</h2>
          ${small(o.eloGain30.filter((x) => x.delta > 0), [['Change', (x) => `<b>${signed(x.delta, 0)}</b>`], ['Matches', (x) => x.matches]], 'No X01 matches in the last 30 days.')}
          <p class="muted small">X01 rating change over the last 30 days.</p></div>
      </div>
      <h2>Rivalries</h2>
      ${rivals}
      <div class="two-col">
        <div><h2>Unluckiest</h2>
          ${small(o.unlucky, [['Losses', (x) => x.value]], 'Nobody yet.')}
          <p class="muted small">X01 matches lost while throwing a higher average than the winner.</p></div>
        <div><h2>When do we play?</h2>${activityGrid(o.activity)}</div>
      </div>`;
  }

  /** Matches per weekday × hour, one hue light→dark (sequential). Only hours that ever had a match. */
  function activityGrid(a) {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const used = [...Array(24).keys()].filter((h) => a.grid.some((row) => row[h]));
    if (!used.length) return '<p class="muted">No matches yet.</p>';
    const hours = [...Array(used[used.length - 1] - used[0] + 1).keys()].map((k) => k + used[0]);
    const max = Math.max(...a.grid.flat());
    return `<div class="card heatgrid" style="--cols:${hours.length}">
      <div></div>${hours.map((h) => `<div class="hh">${h}</div>`).join('')}
      ${a.grid.map((row, d) => `<div class="dd">${days[d]}</div>${hours.map((h) => `<div class="cell" title="${days[d]} ${h}:00–${h + 1}:00 · ${row[h]} match${row[h] === 1 ? '' : 'es'}"
        style="--v:${row[h] ? 0.15 + 0.85 * (row[h] / max) : 0}"></div>`).join('')}`).join('')}
    </div><p class="muted small">Matches by start hour (${esc(a.timeZone)}). Stronger colour = more matches.</p>`;
  }

  // ---- player extras

  const BADGE_ORDER = ['nineDarter', 'bigFish', '180', 'shanghaiOut', 'tonOut', 'bullFinish', 'madhouse', 'tripleClassic', 'doubleClassic', 'shanghai', 'hatTrick', 'nineMarks', 'bermudaClean'];
  const BADGE_NAMES = {
    nineDarter: 'Nine-darter', bigFish: 'Big Fish (170)', 180: '180', shanghaiOut: 'Shanghai checkout', tonOut: '100+ checkout',
    bullFinish: 'Bull finish', madhouse: 'Madhouse', tripleClassic: 'Triple classic', doubleClassic: 'Double classic',
    shanghai: 'Shanghai', hatTrick: 'Hat trick', nineMarks: '9-mark round', bermudaClean: 'Clean Bermuda',
  };

  function playerTop(p) {
    const x = p.x;
    if (!x) return '';
    const st = x.streak;
    const chips = [];
    if (st.current) chips.push(`<span class="chip ${st.current.won ? 'good' : ''}">${st.current.won ? `🔥 ${st.current.n} win${st.current.n > 1 ? 's' : ''} in a row` : `${st.current.n} loss${st.current.n > 1 ? 'es' : ''} in a row`}</span>`);
    if (st.longestWin > 1) chips.push(`<span class="chip">Longest win streak: ${st.longestWin}</span>`);
    if (x.unlucky) chips.push(`<span class="chip" title="X01 matches lost while throwing a higher average than the winner">🍀 Unlucky losses: ${x.unlucky}</span>`);
    chips.push(`<a class="chip link" href="#/compare/${encodeURIComponent(p.key)}">Compare with… →</a>`);
    const badges = BADGE_ORDER.filter((k) => x.badges[k]).map((k) => {
      const b = x.badges[k];
      return `<div class="badge" title="${esc(BADGE_NAMES[k])}: ${b.count}× · first ${date(b.first)}"><span class="b-icon">${ACH[k][0]}</span>
        <span class="b-name">${esc(BADGE_NAMES[k])}</span><span class="b-n">${b.count}×</span></div>`;
    }).join('');
    return `<div class="chips">${chips.join('')}</div>${badges ? `<div class="badges">${badges}</div>` : ''}`;
  }

  // Dartboard geometry (radius 1 = outer edge of the double ring), 20 on top, clockwise.
  const BOARD = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  const RING = { bull: 6.35 / 170, outerBull: 15.9 / 170, tIn: 99 / 170, tOut: 107 / 170, dIn: 162 / 170 };
  const pt = (r, deg) => [r * Math.cos((deg * Math.PI) / 180), -r * Math.sin((deg * Math.PI) / 180)].map((v) => v.toFixed(4));
  function wedge(r1, r2, a1, a2) {
    const [x1, y1] = pt(r2, a1), [x2, y2] = pt(r2, a2), [x3, y3] = pt(r1, a2), [x4, y4] = pt(r1, a1);
    return `M${x1},${y1}A${r2},${r2} 0 0 1 ${x2},${y2}L${x3},${y3}A${r1},${r1} 0 0 0 ${x4},${y4}Z`;
  }
  /**
   * Board with every bed. bedStyle(key) gives the inline style of bed "n-m" (its fill), title(key) its tooltip.
   * overlay goes above the beds; with wiresOnTop the wires are drawn again above the overlay (for the heatmap).
   */
  function boardSvg(bedStyle, title, overlay = '', wiresOnTop = false) {
    const beds = [];
    BOARD.forEach((n, i) => {
      const mid = 90 - i * 18, a1 = mid + 9, a2 = mid - 9;
      for (const [r1, r2, m] of [[RING.outerBull, RING.tIn, 1], [RING.tIn, RING.tOut, 3], [RING.tOut, RING.dIn, 1], [RING.dIn, 1, 2]]) {
        beds.push([`path d="${wedge(r1, r2, a1, a2)}"`, `${n}-${m}`, 'path']);
      }
    });
    beds.push([`circle r="${RING.outerBull}"`, '25-1', 'circle'], [`circle r="${RING.bull}"`, '25-2', 'circle']);
    const filled = beds.map(([tag, k, el]) => `<${tag} class="bed" style="${bedStyle(k)}"><title>${esc(title(k))}</title></${el}>`).join('');
    const wires = wiresOnTop ? `<g class="wires">${beds.map(([tag, , el]) => `<${tag}></${el}>`).join('')}</g>` : '';
    const nums = BOARD.map((n, i) => { const [x, y] = pt(1.1, 90 - i * 18); return `<text x="${x}" y="${y}" dy="0.035">${n}</text>`; }).join('');
    return `<svg class="board" viewBox="-1.22 -1.22 2.44 2.44" role="img">${filled}${overlay}${wires}<g class="nums">${nums}</g></svg>`;
  }
  const segLabel = (k) => { const [n, m] = k.split('-').map(Number); return n === 25 ? (m === 2 ? 'Bullseye' : 'Outer bull (25)') : `${'SDT'[m - 1]}${n}`; };

  // Heat colours like Autodarts: green where few darts land, through yellow and orange, to dark red where most land.
  const HEAT_STOPS = [[0, [0, 160, 70]], [0.3, [120, 200, 40]], [0.5, [250, 215, 0]], [0.72, [245, 120, 0]], [0.88, [215, 30, 20]], [1, [130, 0, 0]]];
  function heatRgb(v) {
    const i = HEAT_STOPS.findIndex(([s]) => s >= v);
    if (i <= 0) return HEAT_STOPS[0][1];
    const [s0, c0] = HEAT_STOPS[i - 1], [s1, c1] = HEAT_STOPS[i];
    const t = (v - s0) / (s1 - s0);
    return c0.map((c, k) => Math.round(c + (c1[k] - c) * t));
  }
  const HEAT_GRADIENT = `linear-gradient(90deg, ${HEAT_STOPS.map(([s, c]) => `rgb(${c.join(',')}) ${s * 100}%`).join(', ')})`;

  /**
   * Smooth density of dart positions (each dart spread as a small Gaussian, about 7 mm), coloured green → dark red,
   * transparent where nothing lands. Returns a PNG data URL covering the board's viewBox.
   */
  function heatImage(coords) {
    const N = 240, span = 2.44, cell = span / N, sigma = 0.04, reach = Math.ceil((3 * sigma) / cell);
    const grid = new Float32Array(N * N);
    const kernel = [];
    for (let d = -reach; d <= reach; d++) kernel.push(Math.exp(-((d * cell) ** 2) / (2 * sigma ** 2)));
    for (const [x, y] of coords) {
      const cx = Math.round((x + 1.22) / cell), cy = Math.round((-y + 1.22) / cell);
      for (let dy = -reach; dy <= reach; dy++) {
        const yy = cy + dy;
        if (yy < 0 || yy >= N) continue;
        const ky = kernel[dy + reach];
        for (let dx = -reach; dx <= reach; dx++) {
          const xx = cx + dx;
          if (xx >= 0 && xx < N) grid[yy * N + xx] += ky * kernel[dx + reach];
        }
      }
    }
    let max = 0;
    for (const v of grid) if (v > max) max = v;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = N;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(N, N);
    for (let i = 0; i < grid.length; i++) {
      const v = max ? grid[i] / max : 0;
      if (v < 0.02) continue; // nothing here: leave the board visible
      const [r, g, b] = heatRgb(Math.min(1, v ** 0.8));
      img.data.set([r, g, b, Math.round(255 * Math.min(0.88, 0.25 + 0.75 * Math.sqrt(v)))], i * 4);
    }
    ctx.putImageData(img, 0, 0);
    return canvas.toDataURL('image/png');
  }

  const heatMode = () => localStorage.getItem('heatMode') || 'heat';

  const HEAT_LEGEND = `<div class="heat-legend"><span class="muted small">fewer</span><span class="bar" style="background:${HEAT_GRADIENT}"></span><span class="muted small">more</span></div>`;
  const heatToggle = () => `<div class="seg small heat-toggle" role="group" aria-label="Dartboard view">
        <button data-heatmode="heat" class="${heatMode() === 'heat' ? 'on' : ''}">Heatmap</button>
        <button data-heatmode="dots" class="${heatMode() === 'dots' ? 'on' : ''}">Dots</button></div>`;

  /**
   * A player's dartboard views: heatmap (and dots, when Autodarts sent positions). The legend goes under the heatmap
   * unless legend is false (the compare page shows one legend for both boards). Null when there are no X01 darts.
   */
  function heatBoards(p, legend = true) {
    const h = p.x?.heat;
    if (!h) return null;
    const total = Object.values(h.seg).reduce((a, b) => a + b, 0);
    if (!total) return null;
    const useXY = S.office?.hasCoords && h.coords.length >= 30;
    const plain = () => '--v:0';
    const leg = legend ? HEAT_LEGEND : '';
    let boards, note;
    if (useXY) {
      const heat = `<image href="${heatImage(h.coords)}" x="-1.22" y="-1.22" width="2.44" height="2.44" preserveAspectRatio="none"/>`;
      const dots = `<g class="hits">${h.coords.map(([x, y]) => `<circle cx="${x}" cy="${-y}" r="0.022"/>`).join('')}</g>`;
      boards = `<div class="heat-view" data-view="heat">${boardSvg(plain, segLabel, heat, true)}${leg}</div>
        <div class="heat-view" data-view="dots">${boardSvg(plain, segLabel, dots)}</div>`;
      note = `Last ${h.coords.length} X01 darts, where they landed.`;
    } else {
      // No positions from Autodarts: colour each bed by how many darts hit it (also shown in Dots mode).
      const max = Math.max(...Object.entries(h.seg).filter(([k]) => k !== 'miss').map(([, v]) => v));
      const style = (k) => {
        if (!h.seg[k]) return '--v:0';
        const v = (h.seg[k] / max) ** 0.75;
        return `fill:rgb(${heatRgb(v).join(',')});fill-opacity:${(0.35 + 0.6 * v).toFixed(2)}`;
      };
      boards = `<div class="heat-view" data-view="heat" data-always>${boardSvg(style, (k) => `${segLabel(k)}: ${h.seg[k] ?? 0} darts (${(((h.seg[k] ?? 0) / total) * 100).toFixed(1)}%)`)}${leg}</div>`;
      note = `All ${total.toLocaleString()} X01 darts per bed. Hover a bed for the numbers.`;
    }
    return { h, total, useXY, boards, note };
  }

  function heatSection(p) {
    const b = heatBoards(p);
    if (!b) return '';
    const { h, total, useXY, boards, note } = b;
    const top = Object.entries(h.seg).filter(([k]) => k !== 'miss').sort((a, b) => b[1] - a[1]).slice(0, 5)
      .map(([k, v]) => `<li><b>${segLabel(k)}</b> <span class="muted">${((v / total) * 100).toFixed(1)}%</span></li>`).join('');
    return `<div class="card heat" data-mode="${useXY ? heatMode() : 'heat'}">
      <div class="heat-boards">${useXY ? heatToggle() : ''}${boards}</div>
      <div class="heat-side">
        <div class="muted small">${note}</div>
        <div class="muted small" style="margin-top:10px">Most hit</div><ol class="tight">${top}</ol>
        <div class="muted small">Off the board: <b>${h.seg.miss ?? 0}</b> (${(((h.seg.miss ?? 0) / total) * 100).toFixed(1)}%)</div>
      </div></div>`;
  }

  /** Both players' dartboards side by side, one Heatmap/Dots switch and one legend for both. */
  function compareHeat(ps) {
    const list = ps.map((p) => [p, heatBoards(p, false)]);
    if (!list.some(([, b]) => b)) return '';
    const anyXY = list.some(([, b]) => b?.useXY);
    const cols = list.map(([p, b], i) => `<div class="cmp-board">
        <div class="cmp-board-name"><span class="c${i + 1}-dot"></span>${link(p.key, p.name)}</div>
        ${b ? `${b.boards}<div class="muted small">${b.note}</div>` : '<p class="muted">No X01 darts yet.</p>'}</div>`).join('');
    return `<h2>Dartboard</h2>
      <div class="card heat cmp-heat${list.every(([, b]) => !b || b.useXY) ? '' : ' mixed'}" data-mode="${anyXY ? heatMode() : 'heat'}">
        <div class="cmp-heat-head">${anyXY ? heatToggle() : ''}${HEAT_LEGEND}</div>
        <div class="cmp-boards">${cols}</div></div>`;
  }

  // Dots / Heatmap switch: both are on the page, the card's data-mode picks one (no redraw needed).
  app.addEventListener('click', (e) => {
    const b = e.target.closest('[data-heatmode]');
    if (!b) return;
    localStorage.setItem('heatMode', b.dataset.heatmode);
    const card = b.closest('.heat');
    card.dataset.mode = b.dataset.heatmode;
    card.querySelectorAll('[data-heatmode]').forEach((x) => x.classList.toggle('on', x === b));
  });

  function doublesSection(p) {
    const d = p.x?.doubles;
    if (!d?.list.length) return '<p class="muted">No darts at a double yet.</p>';
    const fav = d.favourite, nem = d.nemesis;
    return `<div class="tiles two">
        ${tileHtml(['💚 Favourite double', fav ? fav.target : '–', fav ? `${fav.hit} checkouts · ${pct(fav.pct)} of ${fav.att} darts` : ''])}
        ${tileHtml(['💔 Nemesis double', nem ? nem.target : '–', nem ? `${pct(nem.pct)} of ${nem.att} darts` : 'needs 5 darts at one double'])}
      </div>
      <div class="card table-wrap" style="max-height:300px;overflow-y:auto;margin-top:12px"><table>
        <thead><tr><th class="l">Double</th><th>Darts at it</th><th>Hit</th><th>Hit %</th></tr></thead>
        <tbody>${d.list.map((x) => `<tr><td class="l">${x.target}</td><td>${x.att}</td><td>${x.hit}</td><td>${pct(x.pct)}</td></tr>`).join('')}</tbody>
      </table></div>`;
  }

  function scoringSection(p) {
    const b = p.x?.bands;
    if (!b?.all.visits) return '';
    const cols = [['All time', b.all], ['Last 30 days', b.d30], ['30 days before', b.prev30]];
    const row = (label, k, f) => `<tr><td class="l">${label}</td>${cols.map(([, B]) => `<td>${B.visits ? f(B[k]) : '–'}</td>`).join('')}</tr>`;
    const ph = p.x.phase;
    return `<div class="card table-wrap"><table>
        <thead><tr><th class="l">Visits (3 darts)</th>${cols.map(([l]) => `<th>${l}</th>`).join('')}</tr></thead>
        <tbody>${row('60+', 'p60', pct)}${row('100+', 'p100', pct)}${row('140+', 'p140', pct)}${row('180s', 'n180', num)}${row('Visits', 'visits', num)}</tbody>
      </table></div>
      ${ph.early != null && ph.late != null ? `<p class="muted small">Scoring while more than 170 left: first half of the leg <b>${fmt(ph.early, 2)}</b>, second half <b>${fmt(ph.late, 2)}</b>
        ${ph.late < ph.early - 3 ? '· fades a bit later in the leg' : ph.late > ph.early + 3 ? '· gets going later in the leg' : '· steady'}.</p>` : ''}`;
  }

  /** Checkout % per remaining score 2–170, one cell per score; empty = never had that score left. */
  function checkoutSection(p) {
    const list = p.x?.checkout ?? [];
    if (!list.length) return '';
    const by = new Map(list.map((c) => [c.score, c]));
    const cells = [];
    for (let s = 2; s <= 170; s++) {
      const c = by.get(s);
      const r = c ? c.outs / c.visits : 0;
      cells.push(`<div class="cell ${c ? '' : 'none'}" style="--v:${c ? 0.1 + 0.9 * r : 0}" title="${s} left: ${c ? `checked out ${c.outs} of ${c.visits} times (${Math.round(r * 100)}%)` : 'never had it'}">${s}</div>`);
    }
    const tried = list.filter((c) => c.visits >= 3).sort((a, b) => b.outs / b.visits - a.outs / a.visits);
    const bestFin = tried[0], worstFin = tried[tried.length - 1];
    return `<div class="card co-grid">${cells.join('')}</div>
      <p class="muted small">Each square is a score left at the start of a visit; stronger colour = checked out more often. Hover for the numbers.
      ${bestFin ? ` Best finish: <b>${bestFin.score}</b> (${bestFin.outs}/${bestFin.visits}).` : ''}${worstFin && worstFin !== bestFin ? ` Worst: <b>${worstFin.score}</b> (${worstFin.outs}/${worstFin.visits}).` : ''}</p>`;
  }

  function pbSection(p) {
    const list = p.x?.pbs ?? [];
    if (!list.length) return '';
    return `<div class="card feed" style="max-height:300px;overflow-y:auto">${list.map((b) => `<div class="ach"><span class="ach-icon" aria-hidden="true">📈</span><div>
        <div><b>${esc(b.stat)}</b>: ${esc(b.value)} <span class="muted">(was ${esc(b.prev)})</span></div>
        <div class="sub muted">${date(b.date)}</div></div></div>`).join('')}</div>`;
  }

  function x01Extras(p) {
    if (!p.x) return '';
    return `
      <div class="two-col">
        <div><h2>Dartboard</h2>${heatSection(p) || '<p class="muted">No X01 darts yet.</p>'}</div>
        <div><h2>Doubles</h2>${doublesSection(p)}</div>
      </div>
      <div class="two-col">
        <div><h2>Scoring</h2>${scoringSection(p) || '<p class="muted">No full visits yet.</p>'}</div>
        <div><h2>Personal bests</h2>${pbSection(p) || '<p class="muted">No new bests yet.</p>'}</div>
      </div>
      <h2>Checkout by score</h2>${checkoutSection(p) || '<p class="muted">No checkout chances yet.</p>'}`;
  }

  // ---- compare two players

  const CMP_ROWS = [
    ['x01', 'X01', [['Rating', (g) => g.rating, 0], ['Matches', (g) => g.all.matches, 0, null], ['Win %', (g) => g.all.winRate, 1], ['3-dart average', (g) => g.all.avg, 2],
      ['First 9', (g) => g.all.first9, 2], ['Checkout %', (g) => g.all.checkoutPct, 1], ['Highest checkout', (g) => g.all.highestCheckout, 0], ['180s', (g) => g.all.t180, 0]]],
    ['cricket', 'Cricket', [['Rating', (g) => g.rating, 0], ['Matches', (g) => g.all.matches, 0, null], ['Win %', (g) => g.all.winRate, 1], ['Marks per round', (g) => g.all.mpr, 2]]],
    ['bermuda', 'Bermuda', [['Rating', (g) => g.rating, 0], ['Matches', (g) => g.all.matches, 0, null], ['Win %', (g) => g.all.winRate, 1], ['Average score', (g) => g.all.avgScore, 0]]],
  ];

  function renderCompare(ka, kb) {
    const all = Object.values(S.players).sort((a, b) => a.name.localeCompare(b.name));
    const opts = (sel) => `<option value="">Pick a player…</option>${all.map((p) => `<option value="${esc(p.key)}" ${p.key === sel ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}`;
    const A = S.players[ka], B = S.players[kb];
    let body = '<p class="muted">Pick two players to compare.</p>';
    if (A && B && A !== B) {
      const h2h = Object.keys(GAMES).map((t) => A.games[t]?.h2h.find((h) => h.key === B.key)).filter(Boolean);
      const w = h2h.reduce((s, h) => s + h.wins, 0), l = h2h.reduce((s, h) => s + h.losses, 0);
      const rows = CMP_ROWS.filter(([t]) => A.games[t] || B.games[t]).map(([t, label, list]) => `
        <tr class="grp"><td class="l" colspan="3">${label}</td></tr>
        ${list.map(([name, f, d, better = 'high']) => {
          const va = A.games[t] ? f(A.games[t]) : null, vb = B.games[t] ? f(B.games[t]) : null;
          const win = better && va != null && vb != null && va !== vb ? (va > vb ? 'a' : 'b') : '';
          const show = (v) => (v == null ? '–' : Number(v).toFixed(d));
          return `<tr><td class="${win === 'a' ? 'better' : ''}">${show(va)}</td><td class="l mid">${name}</td><td class="l ${win === 'b' ? 'better' : ''}">${show(vb)}</td></tr>`;
        }).join('')}`).join('');
      body = `
        <div class="card cmp-h2h"><span class="c1-dot"></span>${link(A.key, A.name)} <b>${w} – ${l}</b> ${link(B.key, B.name)}<span class="c2-dot"></span>
          <div class="muted small">${w + l ? 'Head to head, all game types' : 'Never played each other'}</div></div>
        ${compareHeat([A, B])}
        <div class="card table-wrap"><table class="cmp">
          <thead><tr><th>${esc(A.name)}</th><th class="l mid"></th><th class="l">${esc(B.name)}</th></tr></thead>
          <tbody>${rows}</tbody></table></div>
        <div class="prog-head"><h2>X01 progression</h2>
          <div class="seg small" id="cmp-metric">${PROGRESS.x01.map((M) => `<button data-metric="${M.id}">${M.label}</button>`).join('')}</div></div>
        <div class="card chart" id="cmp-chart"></div>`;
    }
    app.innerHTML = `
      <a class="back" href="#/">← Leaderboard</a>
      <h1>Compare</h1>
      <div class="cmp-pick"><select id="cmp-a" aria-label="First player">${opts(ka)}</select><span class="vs">vs</span><select id="cmp-b" aria-label="Second player">${opts(kb)}</select></div>
      ${body}`;
    const go = () => { location.hash = `#/compare/${encodeURIComponent(document.getElementById('cmp-a').value)}/${encodeURIComponent(document.getElementById('cmp-b').value)}`; };
    document.getElementById('cmp-a').addEventListener('change', go);
    document.getElementById('cmp-b').addEventListener('change', go);
    if (A && B && A !== B) {
      const draw = () => {
        const M = PROGRESS.x01.find((x) => x.id === progressPick.cmp) ?? PROGRESS.x01[0];
        document.querySelectorAll('#cmp-metric button').forEach((b) => b.classList.toggle('on', b.dataset.metric === M.id));
        compareChart(document.getElementById('cmp-chart'), [A, B], M);
      };
      document.querySelectorAll('#cmp-metric button').forEach((b) => b.addEventListener('click', () => {
        progressPick.cmp = b.dataset.metric;
        localStorage.setItem('progress', JSON.stringify(progressPick));
        draw();
      }));
      draw();
    }
  }

  /** Two players' last-10 averages over time (time axis, since they played different matches). */
  function compareChart(el, ps, M) {
    const f = (v) => (v == null ? '–' : `${Number(v).toFixed(M.d)}${M.unit || ''}`);
    const series = ps.map((p) => {
      const pts = (p.games.x01?.history ?? []).map((h) => ({ h, v: metricValue(h, M) })).filter((x) => x.v != null);
      pts.forEach((x, i) => { x.s = smoothed(pts, i, M); x.t = Date.parse(x.h.date); });
      return pts;
    });
    if (series.some((s) => s.length < 2)) { el.innerHTML = '<p class="muted">Both players need at least 2 X01 matches for a chart.</p>'; return; }
    const W = el.clientWidth - 32, H = 280, m = { l: 44, r: 10, t: 10, b: 24 };
    const vals = series.flat().map((x) => x.s);
    const t0 = Math.min(...series.map((s) => s[0].t)), t1 = Math.max(...series.map((s) => s[s.length - 1].t));
    const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
    const mag = 10 ** Math.floor(Math.log10(span / 4)), step = mag * [1, 2, 5, 10].find((k) => span / 4 / mag <= k);
    const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step || step;
    const x = (t) => m.l + ((t - t0) / (t1 - t0 || 1)) * (W - m.l - m.r);
    const y = (v) => m.t + (1 - (v - lo) / (hi - lo || 1)) * (H - m.t - m.b);
    const ticks = [];
    for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);
    const colors = ['var(--c1)', 'var(--c2)'];
    el.innerHTML = `
      <div class="legend">${ps.map((p, i) => `<span><i class="sw" style="border-top-color:${colors[i]}"></i>${esc(p.name)}</span>`).join('')}
        <span class="muted">${M.id === 'rating' ? 'rating after each match' : `average of last ${SMOOTH} matches`}</span></div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(M.label)}: ${ps.map((p) => esc(p.name)).join(' vs ')}">
        <g class="grid">${ticks.map((t) => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/>`).join('')}</g>
        <g class="axis">${ticks.map((t) => `<text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end">${t}${M.unit || ''}</text>`).join('')}
          <text x="${m.l}" y="${H - 4}">${date(new Date(t0).toISOString())}</text>
          <text x="${W - m.r}" y="${H - 4}" text-anchor="end">${date(new Date(t1).toISOString())}</text></g>
        ${series.map((s, i) => `<path class="line" style="stroke:${colors[i]}" d="${s.map((p, k) => `${k ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.s).toFixed(1)}`).join('')}"/>`).join('')}
        <line class="cross" y1="${m.t}" y2="${H - m.b}" visibility="hidden"/>
        <rect x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent"/>
      </svg>
      <div class="tooltip" hidden></div>`;
    const svg = el.querySelector('svg'), cross = svg.querySelector('.cross'), tip = el.querySelector('.tooltip');
    svg.addEventListener('mouseleave', () => { cross.setAttribute('visibility', 'hidden'); tip.hidden = true; });
    svg.addEventListener('mousemove', (e) => {
      const r = svg.getBoundingClientRect();
      const t = t0 + (((e.clientX - r.left) / r.width) * W - m.l) / (W - m.l - m.r) * (t1 - t0);
      const at = series.map((s) => [...s].reverse().find((p) => p.t <= t)); // value as it stood at that date
      cross.setAttribute('x1', x(t)); cross.setAttribute('x2', x(t)); cross.setAttribute('visibility', 'visible');
      tip.innerHTML = `${date(new Date(t).toISOString())}${ps.map((p, i) => `<br><i class="sw" style="border-top-color:${colors[i]}"></i>${esc(p.name)} <b>${at[i] ? f(at[i].s) : '–'}</b>`).join('')}`;
      tip.hidden = false;
      tip.style.left = `${Math.max(0, Math.min(((e.clientX - r.left) + 16), r.width - tip.offsetWidth))}px`;
      tip.style.top = '30px';
    });
  }

  // ------------------------------------------------------------ tournament

  let tournamentId = null; // which tournament is shown (default: the newest)

  function renderTournament() {
    const list = S.tournaments ?? [];
    if (!list.length) { app.innerHTML = '<p class="muted">No tournaments yet.</p>'; return; }
    const T = list.find((t) => t.id === tournamentId) ?? list[0];
    const statusText = { upcoming: 'Coming up', groups: 'Group stage', knockout: 'Knockout stage', finished: 'Finished' }[T.status];
    const nm = (s) => (s?.key ? link(s.key, s.name) : s?.name ? esc(s.name) : `<span class="muted">${esc(s?.label ?? 'TBD')}</span>`);

    const groups = T.groups.map((g) => `<div class="card group">
        <div class="group-head"><b>Group ${esc(g.name)}</b><span class="muted small">${g.played}/${g.fixtures.length} played</span></div>
        <table><thead><tr><th class="rank">#</th><th class="l">Player</th><th title="Played">P</th><th title="Won">W</th><th title="Lost">L</th><th title="Legs won – legs lost">Legs</th><th title="Leg difference">+/−</th></tr></thead>
        <tbody>${g.table.map((r, i) => `<tr class="${r.q ? 'q' : i < T.advance ? 'q-maybe' : ''}"><td class="rank">${i + 1}</td><td class="l">${link(r.key, r.name)}${r.q ? ' <span class="qtag" title="Through to the knockout">Q</span>' : ''}</td>
          <td>${r.p}</td><td><b>${r.w}</b></td><td>${r.l}</td><td>${r.lf}–${r.la}</td><td>${r.diff > 0 ? '+' : ''}${r.diff}</td></tr>`).join('')}</tbody></table>
        <div class="fixtures">${g.fixtures.map((f) => {
          const r = f.result;
          return `<div class="fx ${r ? '' : 'todo'}"><span class="${r?.winner === f.a.key ? 'win' : ''}">${link(f.a.key, f.a.name)}</span>
            <span class="score">${r ? mlink(r.matchId, `${r.legs[0] ?? (r.winner === f.a.key ? 'W' : 'L')} – ${r.legs[1] ?? (r.winner === f.b.key ? 'W' : 'L')}`) : 'vs'}</span>
            <span class="${r?.winner === f.b.key ? 'win' : ''}">${link(f.b.key, f.b.name)}</span></div>`;
        }).join('')}</div>
      </div>`).join('');

    const bracket = T.knockout.length ? `<div class="bracket">${T.knockout.map((rd) => `<div class="round"><div class="round-name muted small">${esc(rd.name)}</div>
        <div class="ties">${rd.ties.map((t) => `<div class="tie card ${t.winner ? 'done' : ''} ${t.result?.matchId ? 'clickable' : ''}" ${t.result?.matchId ? `data-match="${esc(t.result.matchId)}" title="Match details"` : ''}>
          ${[['a', 0], ['b', 1]].map(([s, i]) => `<div class="side ${t.winner && t[s]?.key === t.winner ? 'win' : ''}">
            <span class="who">${t[s] ? nm(t[s]) : '<span class="muted">bye</span>'}</span>
            <span class="lg">${t.result?.legs?.[i] ?? (t.bye && t[s] ? '–' : '')}</span></div>`).join('')}
        </div>`).join('')}</div></div>`).join('')}</div>` : '';

    const st = T.stats;
    const statTiles = st.matches ? `<div class="tiles">
        ${tileHtml(['Best match average', st.bestAvg ? fmt(st.bestAvg.value, 2) : '–', st.bestAvg ? who(st.bestAvg) : ''])}
        ${tileHtml(['Highest checkout', st.highCo?.value ?? '–', st.highCo ? who(st.highCo) : ''])}
        ${tileHtml(['180s', st.t180, 'in tournament matches'])}
        ${tileHtml(['Matches played', st.matches, T.uncounted ? `${T.uncounted} other match${T.uncounted === 1 ? '' : 'es'} in this period didn't count` : 'on the board'])}
      </div>
      <div class="card table-wrap" style="margin-top:12px"><table>
        <thead><tr><th class="rank">#</th><th class="l">Player</th><th>Avg</th><th>Matches</th><th>180s</th><th>Best checkout</th></tr></thead>
        <tbody>${st.players.map((p, i) => `<tr><td class="rank">${i + 1}</td><td class="l">${link(p.key, p.name)}</td><td><b>${fmt(p.avg, 2)}</b></td><td>${p.matches}</td><td>${p.t180}</td><td>${num(p.co)}</td></tr>`).join('')}</tbody>
      </table></div>` : '<p class="muted">No tournament matches played yet.</p>';

    app.innerHTML = `
      ${list.length > 1 ? `<div class="seg small" id="t-pick" style="margin-bottom:12px">${list.map((t) => `<button data-t="${esc(t.id)}" class="${t.id === T.id ? 'on' : ''}">${esc(t.name)}</button>`).join('')}</div>` : ''}
      <h1 style="margin-bottom:2px">${esc(T.name)}</h1>
      <div class="muted">${date(T.from)} – ${date(T.to)} · ${T.game === 'x01' ? esc(T.variant ?? 'X01') : esc(GAMES[T.game]?.label ?? T.game)} · <span class="chip">${statusText}</span></div>
      ${T.champion ? `<div class="card champion">🏆 <span>Champion</span> ${link(T.champion.key, T.champion.name)}</div>` : ''}
      <h2>Groups</h2>
      <div class="groups">${groups}</div>
      <p class="muted small">Top ${T.advance} of each group go through (Q). Order: wins, then leg difference, legs won, head-to-head.
        The first board match between two players of a group counts as their group match.</p>
      <h2>Knockout</h2>
      ${bracket || '<p class="muted">The bracket appears once the groups are set.</p>'}
      <h2>Tournament stats</h2>
      ${statTiles}`;
    app.querySelectorAll('#t-pick button').forEach((b) => b.addEventListener('click', () => { tournamentId = b.dataset.t; renderTournament(); }));
  }

  // ------------------------------------------------------------ live scores (Firebase, see LIVE.md)

  let LIVE = null; // latest live object from the laptop, or null
  const LIVE_STALE = 10 * 60 * 1000; // a match with no update for 10 minutes is over (laptop restarted, …)
  const LIVE_FINISHED_SHOW = 3 * 60 * 1000; // show the final score for 3 minutes

  function liveState() {
    if (!LIVE?.players?.length) return null;
    const age = Date.now() - Date.parse(LIVE.updatedAt);
    if (LIVE.status === 'finished') return age < LIVE_FINISHED_SHOW ? 'finished' : null;
    return age < LIVE_STALE ? 'playing' : null;
  }

  function liveSection() {
    const st = liveState();
    if (!st) return '';
    const L = LIVE;
    const head = st === 'playing'
      ? `<span class="live-badge"><span class="live-dot"></span>LIVE</span> ${esc(L.variant)}${L.leg != null ? ` · leg ${esc(L.leg)}` : ''}${L.round != null ? ` · round ${esc(L.round)}` : ''}`
      : `<span class="live-badge done">FINISHED</span> ${esc(L.variant)}`;
    const rows = L.players.map((p, i) => `<div class="lp ${i === L.current ? 'turn' : ''} ${i === L.winner ? 'won' : ''}">
        <span class="lp-name">${i === L.current ? '<span class="arrow" aria-label="to throw">▶</span>' : ''}${esc(p.name)}${i === L.winner ? ' 🏆' : ''}</span>
        <span class="lp-legs" title="Legs">${p.sets != null && p.sets !== 0 ? `<span class="muted small">sets ${p.sets} · </span>` : ''}${p.legs ?? ''}</span>
        <span class="lp-score">${p.score ?? ''}</span>
        <span class="lp-avg muted small">${p.avg != null ? `avg ${p.avg.toFixed(2)}` : ''}</span>
      </div>`).join('');
    const lt = L.lastTurn;
    const lastTurn = lt?.darts?.length ? `<div class="lt muted small">Last turn${lt.player != null && L.players[lt.player] ? ` (${esc(L.players[lt.player].name)})` : ''}:
      ${lt.darts.map((d) => `<span class="dart">${esc(d)}</span>`).join('')}${lt.points != null ? ` = <b>${esc(lt.points)}</b>` : ''}</div>` : '';
    return `<div class="card live-card">
      <div class="live-head">${head}<a class="goto" href="https://play.autodarts.com/boards/3ef8d26a-5855-4726-8cec-e5782310ca8e/follow" target="_blank" rel="noopener">Watch on Autodarts →</a></div>
      <div class="lp-head muted small"><span>Player</span><span>Legs</span><span>Left</span><span></span></div>
      ${rows}${lastTurn}</div>`;
  }

  function paintLive() {
    const st = liveState();
    const btn = document.querySelector('header .live');
    if (btn) {
      btn.classList.toggle('on', st === 'playing');
      btn.lastChild.textContent = st === 'playing' ? 'LIVE now' : 'Watch live';
    }
    const box = document.getElementById('live');
    if (box) box.innerHTML = liveSection();
  }

  /** Firebase Realtime Database REST streaming: plain EventSource, no SDK. onChange gets the whole value. */
  function firebaseStream(url, onChange) {
    let val = null;
    const es = new EventSource(url);
    const apply = (e, merge) => {
      const { path, data } = JSON.parse(e.data);
      if (path === '/') val = merge && val && data ? { ...val, ...data } : data;
      else if (val) {
        const keys = path.split('/').filter(Boolean);
        let o = val;
        keys.slice(0, -1).forEach((k) => { o = o[k] ??= {}; });
        o[keys[keys.length - 1]] = merge ? { ...o[keys[keys.length - 1]], ...data } : data;
      }
      onChange(val);
    };
    es.addEventListener('put', (e) => apply(e, false));
    es.addEventListener('patch', (e) => apply(e, true));
  }

  function startLive(url) {
    firebaseStream(`${url}/live.json`, (v) => { LIVE = v; paintLive(); });
    firebaseStream(`${url}/lobby.json`, (v) => { LOBBY = v; lobbyLoaded = true; paintJoin(); });
    setInterval(() => { paintLive(); paintJoin(); }, 30 * 1000); // let "finished" / stale states expire on screen
  }

  // ------------------------------------------------------------ join the game (Firebase, see LIVE.md)
  // The laptop publishes the lobby that's open on the board to /lobby. Asking to join writes /join/<key>;
  // the laptop adds the name to the lobby and answers in /joinResult/<key>.

  let LOBBY = null;
  let lobbyLoaded = false;
  let joinMsg = null; // { ok, message } | { pending: true }
  const LOBBY_STALE = 3 * 60 * 1000; // the laptop refreshes it every minute
  const lobbyNow = () => (LOBBY?.id && Date.now() - Number(LOBBY.updatedAt ?? 0) < LOBBY_STALE ? LOBBY : null);
  const myName = () => localStorage.getItem('joinName') || '';

  function joinStatus() {
    if (!joinMsg) return '';
    if (joinMsg.pending) return '<div class="join-msg muted">Adding you… (a few seconds)</div>';
    return `<div class="join-msg ${joinMsg.ok ? 'good' : 'bad'}">${esc(joinMsg.message)}</div>`;
  }

  function joinPlayers(L) {
    const list = Object.values(L.players ?? {}); // Firebase may hand arrays back as objects
    return list.length
      ? `In the game: ${list.map((n) => `<span class="chip">${esc(n)}</span>`).join(' ')}`
      : 'Nobody in the game yet.';
  }

  function paintJoin() {
    const L = lobbyNow();
    document.querySelectorAll('.join-box').forEach((box) => {
      const big = box.classList.contains('big');
      if (!L) {
        box.dataset.lobby = '';
        box.innerHTML = !big ? ''
          : !S?.live?.url ? '<p class="muted">Joining from the site isn\'t set up yet (see LIVE.md).</p>'
          : !lobbyLoaded ? '<p class="muted">Checking the board…</p>'
          : '<div class="card join-card"><b>No game open on the board right now.</b><p class="muted">Start a new game on the board; this page updates by itself.</p></div>';
        return;
      }
      if (box.dataset.lobby === L.id) { // same game: update the list, keep what's being typed
        box.querySelector('.join-players').innerHTML = joinPlayers(L);
        box.querySelector('.join-status').innerHTML = joinStatus();
        return;
      }
      box.dataset.lobby = L.id;
      box.innerHTML = `<div class="card join-card">
        <div class="join-head"><b>🎯 A game is waiting on the board${L.variant ? ` · ${esc(L.variant)}` : ''}</b></div>
        <div class="join-players muted small">${joinPlayers(L)}</div>
        <form class="join-form">
          <input name="name" maxlength="24" required autocomplete="nickname" list="player-names" placeholder="Your name" value="${esc(myName())}" aria-label="Your name">
          <button type="submit">Join</button>
        </form>
        <div class="join-status">${joinStatus()}</div>
        <div class="muted small">Adds your name to the game on the board. Your own Autodarts account instead?
          <a href="${esc(L.url)}" target="_blank" rel="noopener">Join with your account →</a></div>
      </div>`;
    });
  }

  async function sendJoin(name) {
    const L = lobbyNow();
    if (!L || !S.live?.url) return;
    localStorage.setItem('joinName', name);
    joinMsg = { pending: true };
    paintJoin();
    try {
      const r = await fetch(`${S.live.url}/join.json`, {
        method: 'POST',
        body: JSON.stringify({ name, lobbyId: L.id, at: { '.sv': 'timestamp' } }),
      });
      if (!r.ok) throw new Error('refused');
      const { name: key } = await r.json();
      for (let i = 0; i < 20; i++) {
        await new Promise((res) => setTimeout(res, 1000));
        const res = await fetch(`${S.live.url}/joinResult/${key}.json`).then((x) => x.json());
        if (res) { joinMsg = res; paintJoin(); return; }
      }
      joinMsg = { ok: false, message: 'No answer from the board laptop. Add your name on the board instead.' };
    } catch {
      joinMsg = { ok: false, message: 'That game has just started or closed.' };
    }
    paintJoin();
  }

  app.addEventListener('submit', (e) => {
    const f = e.target.closest('.join-form');
    if (!f) return;
    e.preventDefault();
    const name = f.elements.name.value.replace(/\s+/g, ' ').trim();
    if (name) sendJoin(name);
  });

  function renderJoin() {
    app.innerHTML = `<a class="back" href="#/">← Home</a><h1>Join the game</h1><div class="join-box big"></div>`;
    paintJoin();
  }

  // ------------------------------------------------------------ match page

  // Rows of the per-player comparison: [label, stat key, format, lower is better?]
  const MATCH_ROWS = {
    x01: [
      ['Legs won', 'legs', num],
      ['3-dart average', 'avg', (v) => fmt(v, 2)],
      ['First 9 average', 'first9', (v) => fmt(v, 2)],
      ['Checkout %', 'checkoutPct', (v, s) => (v == null ? '–' : `${pct(v)} <span class="muted small">${s.checkouts}/${s.attempts}</span>`)],
      ['Highest checkout', 'highestCheckout', num],
      ['Best leg', 'bestLeg', (v) => (v ? `${v} darts` : '–'), true],
      ['180s', 't180', num],
      ['140+', 't140', num],
      ['100+', 't100', num],
      ['Darts thrown', 'darts', num, null],
    ],
    cricket: [
      ['Legs won', 'legs', num],
      ['Marks per round', 'mpr', (v) => fmt(v, 2)],
      ['Marks', 'marks', num],
      ['Triples', 'triples', num],
      ['Bull marks', 'bullMarks', num],
      ['Best round', 'bestRound', (v) => (v ? `${v} marks` : '–')],
      ['5+ mark rounds', 'r5', num],
      ['7+ mark rounds', 'r7', num],
      ['Points', 'points', num, 'cutthroat'],
      ['Darts thrown', 'darts', num, null],
    ],
    bermuda: [
      ['Score', 'score', num],
      ['Hit rate', 'hitRate', pct],
      ['Hits', 'hits', num],
      ['Best round', 'bestRound', num],
      ['Halvings', 'halvings', num, true],
      ['Darts thrown', 'darts', num, null],
    ],
    other: [['Score', 'score', num]],
  };

  const matchCache = new Map();
  let navigated = false; // moved within the site, so ← Back can use the browser history
  // Autodarts logo, for links to their site.
  const AUTODARTS_LOGO = `<svg class="ad-logo" viewBox="0 0 401 347" aria-hidden="true" focusable="false"><path fill="url(#ad-logo-grad)" d="M150.952 235.572C157.442 229.082 184.368 228.487 199.833 228.714C209.372 228.855 241.012 229.759 246.827 235.572H246.832V235.6L247.086 235.854L338.501 345.278C339.064 345.928 338.587 346.913 337.738 346.913H277.905C277.596 346.913 277.309 346.772 277.114 346.545L203.732 256.711C203.45 256.457 201.441 255.58 198.199 255.58C194.956 255.58 192.954 256.457 192.613 256.766L121.687 346.518C121.487 346.772 121.205 346.913 120.897 346.913H62.558C61.7135 346.913 61.232 345.928 61.7679 345.278L150.952 235.572ZM260.679 0.75989C260.961 -0.0575191 262.064 -0.144288 262.487 0.591921L292.406 52.4083C292.546 52.6626 292.574 52.9707 292.46 53.2521L251.341 161.719C251.287 162.114 251.541 164.263 253.149 167.083C254.756 169.903 256.51 171.203 256.959 171.344L370.162 187.881C370.476 187.913 370.758 188.109 370.899 188.363L400.082 238.886C400.51 239.617 399.914 240.521 399.07 240.38L259.477 217.995C250.615 215.597 236.617 192.591 229.081 179.074C224.435 170.738 209.442 143.002 211.513 134.982L211.623 134.652L260.679 0.75989ZM137.721 0.505007C138.149 -0.230797 139.22 -0.144249 139.529 0.645632L189.938 132.731C192.309 141.592 179.355 165.216 171.424 178.511C166.542 186.721 149.951 213.636 141.992 215.79V215.765L141.651 215.852L1.18103 240.32C0.331408 240.461 -0.285614 239.562 0.136108 238.826L30.056 187.01C30.1967 186.756 30.4508 186.583 30.7592 186.528L145.235 167.901C145.571 167.786 147.325 166.488 148.959 163.668C150.594 160.848 150.821 158.671 150.735 158.222L108.484 51.9044C108.37 51.623 108.397 51.2819 108.537 51.0275L137.721 0.505007ZM141.992 215.792H141.987C141.988 215.792 141.99 215.791 141.992 215.79V215.792ZM211.513 134.982L211.51 134.993V134.94L211.526 134.934C211.521 134.95 211.517 134.966 211.513 134.982Z"/>
    <defs><linearGradient id="ad-logo-grad" x1="0" y1="347" x2="400" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="#0075C9"/><stop offset=".4" stop-color="#00B8F0"/><stop offset=".8" stop-color="#28E685"/></linearGradient></defs></svg>`;

  function renderMatch(id) {
    const back = `<a class="back" href="#/" data-back>← Back</a>`;
    const M = matchCache.get(id);
    if (!M) {
      app.innerHTML = `${back}<p class="muted">Loading match…</p>`;
      fetch(`matches/${encodeURIComponent(encodeURIComponent(id))}.json?t=${encodeURIComponent(S.generatedAt ?? '')}`)
        .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then((data) => { matchCache.set(id, data); if (location.hash === `#/match/${encodeURIComponent(id)}`) renderMatch(id); })
        .catch(() => { app.innerHTML = `${back}<p>Match not found. Only matches that count for the stats have a page.</p>`; });
      return;
    }
    const type = MATCH_ROWS[M.type] ? M.type : 'other';
    const G = GAMES[type];
    const ps = M.players;
    const title = type === 'x01' ? `${esc(M.variant)}${M.inMode && M.inMode !== 'Straight' ? ` · ${esc(M.inMode)} in` : ''}${M.outMode ? ` · ${esc(M.outMode)} out` : ''}` : `${esc(M.variant ?? G?.label ?? 'Match')}${M.cutthroat ? ' · Cut-throat' : ''}`;
    const when = M.date ? new Date(M.date).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    const big = (s) => (type === 'bermuda' || type === 'other' ? s.score : s.legs);

    const head = `<div class="card match-head">${ps.map((p, i) => `<div class="mh-player ${i === M.winner ? 'win' : ''}">
        <div class="mh-name">${i === M.winner ? '🏆 ' : ''}${link(p.key, p.name)}</div>
        <div class="mh-big">${num(big(p.stats))}</div>
        <div class="muted small">${type === 'x01' ? `avg ${fmt(p.stats.avg, 2)}` : type === 'cricket' ? `MPR ${fmt(p.stats.mpr, 2)}` : ''}
          ${p.rating ? ` · <span title="${esc(G?.label ?? '')} rating after this match">rating ${p.rating.after} <span class="${p.rating.delta >= 0 ? 'up' : 'down'}">${p.rating.delta >= 0 ? '+' : ''}${p.rating.delta}</span></span>` : ''}</div>
      </div>`).join('<div class="mh-vs muted">vs</div>')}</div>`;

    // Per-player comparison; the best value per row is bold.
    const rows = MATCH_ROWS[type].filter(([, k, , lower]) => !(lower === 'cutthroat' && !ps.some((p) => p.stats[k])));
    const statTable = `<div class="card table-wrap"><table class="match-stats">
        <thead><tr><th class="l"></th>${ps.map((p, i) => `<th class="${i === M.winner ? 'winner' : ''}">${esc(p.name)}</th>`).join('')}</tr></thead>
        <tbody>${rows.map(([label, k, f, lower]) => {
          const lowerWins = lower === true || (lower === 'cutthroat' && M.cutthroat);
          const vals = ps.map((p) => p.stats[k]).filter((v) => v != null && v !== 0);
          const best = lower === null || ps.length < 2 || !vals.length ? null : lowerWins ? Math.min(...vals) : Math.max(...vals);
          return `<tr><td class="l muted">${label}</td>${ps.map((p) => `<td class="${best != null && p.stats[k] === best ? 'best' : ''}">${f(p.stats[k], p.stats)}</td>`).join('')}</tr>`;
        }).join('')}</tbody></table></div>`;

    const ach = M.achievements.length ? `<h2>Highlights</h2><div class="card feed">${M.achievements.map((a) => {
      const [icon, text] = ACH[a.type] ?? ['⭐', () => a.type];
      const p = ps[a.p];
      return `<div class="ach"><span class="ach-icon" aria-hidden="true">${icon}</span><div>
        <div>${link(p?.key, p?.name)} ${esc(text(a))}</div>${a.detail ? `<div class="sub muted">${esc(a.detail)}</div>` : ''}</div></div>`;
    }).join('')}</div>` : '';

    const legs = M.legs.map((leg, li) => legCard(M, type, leg, li)).join('');

    // Matches from Autodarts have a UUID as id; their own match page uses the same one.
    const onAutodarts = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(M.id ?? '')
      ? `<div class="chips"><a class="chip link ext" href="https://play.autodarts.com/history/matches/${encodeURIComponent(M.id)}" target="_blank" rel="noopener"
          title="Open this match on Autodarts (opens in a new tab)">${AUTODARTS_LOGO}View on Autodarts ↗</a></div>` : '';

    app.innerHTML = `${back}
      <h1 class="match-title">${title}</h1>
      <div class="muted">${esc(when)}${M.legs.length > 1 ? ` · ${M.legs.length} legs` : ''}</div>
      ${onAutodarts}
      ${head}
      <h2>Stats</h2>${statTable}
      ${ach}
      <h2>${M.legs.length > 1 ? 'Leg by leg' : 'Throw by throw'}</h2>${legs || '<p class="muted">No throws recorded.</p>'}`;
  }

  // Scoresheet of one leg: a row per round, a column per player.
  function legCard(M, type, leg, li) {
    const ps = M.players;
    const cols = ps.map(() => []);
    for (const t of leg.turns) cols[t.p]?.push(t);
    const n = Math.max(0, ...cols.map((c) => c.length));
    const darts = (t) => `<div class="throw-darts">${t.d.map(esc).join(' ') || '–'}</div>`;
    const cell = (t) => {
      if (!t) return '<td></td>';
      if (type === 'x01') {
        return `<td class="${t.out ? 'out' : t.bust ? 'bust' : ''}"><div><b>${t.bust ? 'Bust' : t.pts}</b> <span class="muted">${t.out ? 'checkout' : t.left}</span></div>${darts(t)}</td>`;
      }
      if (type === 'cricket') return `<td><div><b>${t.marks}</b> <span class="muted">mark${t.marks === 1 ? '' : 's'}</span></div>${darts(t)}</td>`;
      if (type === 'bermuda') return `<td class="${t.pts ? '' : 'bust'}"><div><b>${t.pts ? `+${t.pts}` : '½'}</b> <span class="muted">${t.left}</span></div>${darts(t)}</td>`;
      return `<td>${darts(t)}</td>`;
    };
    const winner = ps[leg.winner];
    const sub = ps.map((p, i) => `${esc(p.name)}: ${leg.players[i].darts} darts${leg.players[i].avg != null ? `, avg ${fmt(leg.players[i].avg, 2)}` : ''}`).join(' · ');
    return `<details class="card leg" ${M.legs.length <= 3 || li === M.legs.length - 1 ? 'open' : ''}>
      <summary><b>${M.legs.length > 1 ? `Leg ${li + 1}` : 'Match'}</b>${winner ? ` · won by ${esc(winner.name)}` : ''} <span class="muted small">${sub}</span></summary>
      <div class="table-wrap"><table class="sheet">
        <thead><tr><th class="l">${type === 'bermuda' ? 'Target' : 'Round'}</th>${ps.map((p, i) => `<th class="l ${i === leg.winner ? 'winner' : ''}">${esc(p.name)}</th>`).join('')}</tr></thead>
        <tbody>${Array.from({ length: n }, (_, r) => `<tr><td class="l muted">${type === 'bermuda' ? esc(cols.find((c) => c[r])?.[r]?.target ?? '') : r + 1}</td>${cols.map((c) => cell(c[r])).join('')}</tr>`).join('')}</tbody>
      </table></div></details>`;
  }

  // Clickable rows/cards that point to a match; links inside them keep their own target.
  app.addEventListener('click', (e) => {
    const backLink = e.target.closest('[data-back]');
    if (backLink && navigated) { e.preventDefault(); history.back(); return; }
    const row = e.target.closest('[data-match]');
    if (!row || e.target.closest('a, button')) return;
    location.hash = `#/match/${encodeURIComponent(row.dataset.match)}`;
  });

  // ------------------------------------------------------------ routing & controls

  function route() {
    if (!S) return;
    route2();
    paintJoin(); // fills the join box on Home / the join page
  }

  function route2() {
    const m = location.hash.match(/^#\/player\/(.+)$/);
    if (location.hash === '#/join') return renderJoin();
    const mt = location.hash.match(/^#\/match\/(.+)$/);
    if (mt) return renderMatch(decodeURIComponent(mt[1]));
    const c = location.hash.match(/^#\/compare(?:\/([^/]*))?(?:\/([^/]*))?$/);
    if (m) renderPlayer(decodeURIComponent(m[1]));
    else if (c) renderCompare(decodeURIComponent(c[1] ?? ''), decodeURIComponent(c[2] ?? ''));
    else renderHome();
  }

  function syncControls() {
    document.querySelectorAll('#games button').forEach((b) => b.classList.toggle('on', b.dataset.game === game));
    document.querySelectorAll('#periods button').forEach((b) => b.classList.toggle('on', b.dataset.period === period));
  }

  function setGame(g, toTop = true) {
    game = g;
    sort = { key: null, asc: false };
    if (location.hash.startsWith('#/match/') || location.hash === '#/join') history.pushState(null, '', '#/'); // no game tabs there
    syncControls();
    if (toTop) window.scrollTo(0, 0);
    route();
  }
  document.querySelectorAll('#games button').forEach((b) => b.addEventListener('click', () => setGame(b.dataset.game, false)));
  document.querySelector('.brand').addEventListener('click', (e) => {
    e.preventDefault();
    if (location.hash && location.hash !== '#/') history.pushState(null, '', '#/');
    setGame('home');
  });
  document.querySelectorAll('#periods button').forEach((b) => b.addEventListener('click', () => {
    period = b.dataset.period;
    localStorage.setItem('period', period);
    syncControls();
    route();
  }));
  // Player search: native autocomplete (datalist); Enter or picking a name opens the player page.
  const searchInput = document.getElementById('search-input');
  function findPlayer(q) {
    q = q.trim().toLowerCase();
    if (!q || !S) return null;
    const all = Object.values(S.players);
    return all.find((p) => p.name.toLowerCase() === q)
      ?? all.find((p) => p.name.toLowerCase().startsWith(q))
      ?? all.find((p) => p.name.toLowerCase().includes(q));
  }
  function openSearch() {
    const p = findPlayer(searchInput.value);
    searchInput.classList.toggle('miss', !p && !!searchInput.value.trim());
    if (!p) return;
    searchInput.value = '';
    searchInput.blur();
    location.hash = `#/player/${encodeURIComponent(p.key)}`;
  }
  document.getElementById('search').addEventListener('submit', (e) => { e.preventDefault(); openSearch(); });
  // Picking from the list fires an input event whose value is an exact name.
  searchInput.addEventListener('input', () => {
    searchInput.classList.remove('miss');
    if (S && Object.values(S.players).some((p) => p.name === searchInput.value)) openSearch();
  });

  syncControls();
  window.addEventListener('hashchange', () => { navigated = true; window.scrollTo(0, 0); route(); });
  window.addEventListener('resize', () => { if (location.hash.startsWith('#/player/')) route(); });

  fetch(`stats.json?t=${Date.now()}`)
    .then((r) => r.json())
    .then((data) => {
      S = data;
      document.querySelector('[data-game=tournament]').hidden = !S.tournaments?.length;
      document.getElementById('player-names').innerHTML = [...new Set(Object.values(S.players).map((p) => p.name))]
        .sort((a, b) => a.localeCompare(b)).map((n) => `<option value="${esc(n)}">`).join('');
      document.getElementById('foot').textContent = `Updated ${new Date(S.generatedAt).toLocaleString()} · data from the office Autodarts board`;
      route();
      document.querySelector('.join-link').hidden = !S.live?.url;
      if (S.live?.url) startLive(S.live.url);
    })
    .catch(() => { app.innerHTML = '<p>Could not load stats.json.</p>'; });
})();
