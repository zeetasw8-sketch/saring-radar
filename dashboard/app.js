// Saring Radar dashboard: static, offline, reads window.RADAR from ../data.js.
(function () {
  var D = window.RADAR;
  var app = document.getElementById('app');
  var state = { q: '', cat: 'All', chain: 'All', watch: false, sort: 'rank', dir: 1, tab: 'board', open: null };
  var money = function (n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + n;
  };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var cats = ['All'].concat(Array.from(new Set(D.rows.map(function (r) { return r.category; }))).sort());
  var chains = ['All'].concat(Array.from(new Set(D.rows.flatMap(function (r) { return r.chains; }))).sort());
  var maxVal = Math.max.apply(null, D.rows.map(function (r) { return r.implied_value_usd; }));
  var totalVal = D.rows.reduce(function (a, r) { return a + r.implied_value_usd; }, 0);

  function filtered() {
    var rows = D.rows.filter(function (r) {
      return (!state.watch || r.watchlist)
        && (state.cat === 'All' || r.category === state.cat)
        && (state.chain === 'All' || r.chains.indexOf(state.chain) >= 0)
        && (r.name.toLowerCase().indexOf(state.q) >= 0 || r.slug.indexOf(state.q) >= 0);
    });
    rows.sort(function (a, b) {
      var k = state.sort, x = a[k], y = b[k];
      return (typeof x === 'string' ? x.localeCompare(y) : x - y) * state.dir;
    });
    return rows;
  }

  function detail(r) {
    if (!r) return '';
    var formula = money(r.tvl_usd) + ' TVL x ' + r.multiple.toFixed(3) + 'x peer multiple (' + r.comps
      + ' traded comps) x ' + r.growth_mult + ' growth x ' + r.maturity_mult + ' maturity x '
      + r.confidence + ' confidence = ' + money(r.implied_value_usd);
    return '<section class="detail"><h2>#' + r.rank + ' ' + esc(r.name) + '</h2>'
      + '<div>' + (r.watchlist ? '<span class="tag w">watchlist</span>' : '<span class="tag">early radar</span>')
      + '<span class="tag">' + esc(r.category) + '</span>' + r.chains.map(function (c) { return '<span class="tag">' + esc(c) + '</span>'; }).join('') + '</div>'
      + '<div class="grid">'
      + '<div><small>Implied value</small><b>' + money(r.implied_value_usd) + '</b></div>'
      + '<div><small>TVL</small><b>' + money(r.tvl_usd) + '</b></div>'
      + '<div><small>7d TVL change</small><b>' + (r.change_7d === null ? 'n/a' : r.change_7d.toFixed(1) + '%') + '</b></div>'
      + '<div><small>Age tracked</small><b>' + (r.age_days === null ? 'unknown' : r.age_days + ' days') + '</b></div>'
      + '<div><small>Peer multiple</small><b>' + r.multiple.toFixed(3) + 'x</b></div>'
      + '<div><small>Confidence</small><b>' + Math.round(r.confidence * 100) + '%</b></div></div>'
      + '<p><code>' + esc(formula) + '</code></p>'
      + '<h3>Farm plan</h3><ol class="steps">' + r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>'
      + '<p class="note">This protocol records no token in the snapshot. No launch is promised; farming is speculation.</p></section>';
  }

  function render() {
    var rows = filtered();
    var openRow = D.rows.find(function (r) { return r.slug === state.open; });
    var head = '<div class="wrap"><header><h1>Saring <span>Radar</span></h1>'
      + '<p class="sub">Pre-token protocols ranked by what a launch could be worth, priced from traded peers in the same category. '
      + 'Snapshot ' + esc(D.as_of) + ' - ' + D.total_protocols + ' protocols tracked, watchlist floor ' + money(D.floor_usd)
      + '. Model <code>' + esc(D.model) + '</code>: TVL x peer mcap/TVL multiple x growth x maturity x confidence.</p></header>'
      + '<div class="stats">'
      + '<div class="stat"><small>On the board</small><b>' + D.rows.length + '</b></div>'
      + '<div class="stat"><small>Watchlist covered</small><b>' + D.watchlist_size + '/' + D.watchlist_size + '</b></div>'
      + '<div class="stat"><small>Total implied value</small><b>' + money(totalVal) + '</b></div>'
      + '<div class="stat"><small>Top of the radar</small><b>' + esc(D.rows[0].name) + '</b></div></div>'
      + '<div class="tabs"><button data-tab="board" class="' + (state.tab === 'board' ? 'on' : '') + '">Launch board</button>'
      + '<button data-tab="live" class="' + (state.tab === 'live' ? 'on' : '') + '">Already trading (set aside)</button></div>';

    if (state.tab === 'live') {
      app.innerHTML = head + '<table><thead><tr><th>Protocol</th><th>Category</th><th>Symbol</th><th>Market cap</th><th>TVL</th></tr></thead><tbody>'
        + D.live.map(function (r) {
          return '<tr><td>' + esc(r.name) + '</td><td>' + esc(r.category) + '</td><td>' + esc(r.symbol || '-') + '</td><td class="val">'
            + money(r.mcap_usd) + '</td><td>' + money(r.tvl_usd) + '</td></tr>';
        }).join('')
        + '</tbody></table><p class="note">These tokens already trade, so they price the board as peers and are never ranked on it.</p></div>';
    } else {
      app.innerHTML = head
        + '<div class="bar"><input id="q" type="search" placeholder="Search protocol..." value="' + esc(state.q) + '">'
        + '<select id="cat">' + cats.map(function (c) { return '<option' + (c === state.cat ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>'
        + '<select id="chain">' + chains.map(function (c) { return '<option' + (c === state.chain ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>'
        + '<label><input id="watch" type="checkbox"' + (state.watch ? ' checked' : '') + '> watchlist only</label>'
        + '<span class="note">' + rows.length + ' shown</span></div>'
        + detail(openRow)
        + '<table><thead><tr>'
        + [['rank', '#'], ['name', 'Protocol'], ['category', 'Category'], ['tvl_usd', 'TVL'], ['change_7d', '7d'], ['implied_value_usd', 'Implied value'], ['confidence', 'Confidence']]
          .map(function (h) { return '<th data-sort="' + h[0] + '">' + h[1] + (state.sort === h[0] ? (state.dir > 0 ? ' ^' : ' v') : '') + '</th>'; }).join('')
        + '<th>Signal</th></tr></thead><tbody>'
        + rows.map(function (r) {
          var chg = r.change_7d === null ? '<span class="note">n/a</span>'
            : '<span class="' + (r.change_7d >= 0 ? 'pos' : 'neg') + '">' + (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(1) + '%</span>';
          return '<tr data-slug="' + esc(r.slug) + '"><td class="rank">' + r.rank + '</td><td><b>' + esc(r.name) + '</b> '
            + (r.watchlist ? '<span class="tag w">watchlist</span>' : '') + '<br><span class="note">' + esc(r.chains.join(', ')) + '</span></td>'
            + '<td>' + esc(r.category) + '</td><td>' + money(r.tvl_usd) + '</td><td>' + chg + '</td>'
            + '<td class="val">' + money(r.implied_value_usd) + '</td><td>' + Math.round(r.confidence * 100) + '%</td>'
            + '<td><div class="meter"><i style="width:' + Math.max(2, Math.round(Math.sqrt(r.implied_value_usd / maxVal) * 100)) + '%"></i></div></td></tr>';
        }).join('')
        + '</tbody></table>'
        + '<p class="note">How to read this: implied value = TVL x the median market-cap/TVL of traded peers in the same category '
        + '(shrunk toward the global median when a category is thin), adjusted for 7-day TVL growth, age tracked without a token, '
        + 'chain breadth, and a confidence haircut that only lowers values. Wrapped, staked, bridged and exchange products are excluded '
        + 'as subjects. Click any row for the full breakdown and farm plan. Source: sealed DefiLlama snapshot, ' + esc(D.source) + '.</p></div>';
    }
    app.setAttribute('aria-busy', 'false');
    bind();
  }

  function bind() {
    app.querySelectorAll('[data-tab]').forEach(function (b) {
      b.onclick = function () { state.tab = b.getAttribute('data-tab'); render(); };
    });
    var q = document.getElementById('q');
    if (q) q.oninput = function () { state.q = q.value.toLowerCase(); render(); var n = document.getElementById('q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
    var cat = document.getElementById('cat');
    if (cat) cat.onchange = function () { state.cat = cat.value; render(); };
    var chain = document.getElementById('chain');
    if (chain) chain.onchange = function () { state.chain = chain.value; render(); };
    var watch = document.getElementById('watch');
    if (watch) watch.onchange = function () { state.watch = watch.checked; render(); };
    app.querySelectorAll('th[data-sort]').forEach(function (th) {
      th.onclick = function () {
        var k = th.getAttribute('data-sort');
        if (state.sort === k) state.dir *= -1; else { state.sort = k; state.dir = 1; }
        render();
      };
    });
    app.querySelectorAll('tr[data-slug]').forEach(function (tr) {
      tr.onclick = function () {
        var slug = tr.getAttribute('data-slug');
        state.open = state.open === slug ? null : slug;
        render();
        var d = app.querySelector('.detail');
        if (d) d.scrollIntoView({ block: 'start' });
      };
    });
  }

  // Deep links for screenshots: #detail=<slug> opens a protocol, #cat=<name> filters.
  var hash = location.hash.slice(1);
  hash.split('&').forEach(function (part) {
    var kv = part.split('=');
    if (kv[0] === 'detail') state.open = decodeURIComponent(kv[1] || '');
    if (kv[0] === 'cat') state.cat = decodeURIComponent(kv[1] || 'All');
    if (kv[0] === 'watch') state.watch = kv[1] === '1';
  });
  render();
})();
