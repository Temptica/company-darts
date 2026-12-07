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
        <div class="sub muted">${a.detail ? `${esc(a.detail)} · ` : ''}${esc(a.variant)} · ${ago(a.date)}</div>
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
      <div class="section-head first"><h2>Latest achievements</h2>${goto('fun', 'All achievements')}</div>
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
        <div class="sub">${rec ? `${link(rec.key, rec.name)} · ${date(rec.date)}` : 'not set yet'}</div></div>`;
    }).join('');
  }

  function renderHome() {
    if (game === 'home') return renderOverview();
    if (game === 'fun') return renderFun();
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
    if (game === 'fun') return renderPlayerFun(p);
    const view = game === 'home' ? 'x01' : game; // Home has no game of its own: show X01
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

  function setGame(g, toTop = true) {
    game = g;
    sort = { key: null, asc: false };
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
  window.addEventListener('hashchange', () => { window.scrollTo(0, 0); route(); });
  window.addEventListener('resize', () => { if (location.hash.startsWith('#/player/')) route(); });

  fetch(`stats.json?t=${Date.now()}`)
    .then((r) => r.json())
    .then((data) => {
      S = data;
      document.getElementById('player-names').innerHTML = [...new Set(Object.values(S.players).map((p) => p.name))]
        .sort((a, b) => a.localeCompare(b)).map((n) => `<option value="${esc(n)}">`).join('');
      document.getElementById('foot').textContent = `Updated ${new Date(S.generatedAt).toLocaleString()} · data from the office Autodarts board`;
      route();
    })
    .catch(() => { app.innerHTML = '<p>Could not load stats.json.</p>'; });
})();
