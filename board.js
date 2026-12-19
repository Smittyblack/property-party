/* Shared board renderer for the TV view and the desktop player view.
   Works for both boards: Classic 40 (11x11 grid) and Mega 52 (14x14,
   13 spaces per side). Cells carry data-space for the inspector. */
(function () {
  'use strict';
  var PP = window.PropertyParty;

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function cellPos(i, boardLength) {
    var side = boardLength / 4;      // spaces per side segment (10 or 13)
    var dim = side + 1;              // grid dimension (11 or 14)
    if (i <= side) return { row: dim, col: dim - i };
    if (i <= side * 2) return { row: dim - (i - side), col: 1 };
    if (i <= side * 3) return { row: 1, col: i - side * 2 + 1 };
    return { row: i - side * 3 + 1, col: dim };
  }

  function buildingIcons(pr) {
    if (!pr) return '';
    if (pr.skyscraper) return '<span class="hotel" title="Skyscraper">🌆</span>';
    if (pr.hotel) return '<span class="hotel" title="Hotel">🏨</span>';
    if (pr.houses > 0)
      return '<span class="houses">' + '🏠'.repeat(pr.houses) + '</span>';
    return '';
  }

  function renderBoard(el, game, centerHtml, boardId) {
    var board = game ? PP.boardOf(game) : PP.BOARDS[boardId || 'classic'];
    var side = board.length / 4, dim = side + 1;
    el.style.gridTemplateColumns = 'repeat(' + dim + ', 1fr)';
    el.style.gridTemplateRows = 'repeat(' + dim + ', 1fr)';
    el.classList.toggle('mega', board.length > 40);
    var html = '<div class="board-center" style="grid-row:2/' + dim +
      ';grid-column:2/' + dim + '">' + (centerHtml || '') + '</div>';
    board.forEach(function (s, i) {
      var pos = cellPos(i, board.length);
      var pr = game && game.properties[i];
      var owner = pr && game ? PP.playerById(game, pr.owner) : null;
      var tokens = game ? game.players.filter(function (p) {
        return p.pos === i && !p.bankrupt;
      }) : [];
      html += '<div class="cell' + (pr && pr.mortgaged ? ' mortgaged' : '') +
        '" data-space="' + i + '" style="grid-row:' + pos.row +
        ';grid-column:' + pos.col +
        (owner ? ';box-shadow:inset 0 0 0 3px ' + owner.color : '') + '">' +
        (s.group ? '<div class="colorbar" style="background:' +
          PP.GROUP_COLORS[s.group] + '"></div>' : '') +
        '<div class="cell-name">' + esc(s.name) + '</div>' +
        (s.price ? '<div class="cell-price">$' + s.price + '</div>' : '') +
        buildingIcons(pr) +
        (tokens.length ? '<div class="tokens">' + tokens.map(function (p) {
          return '<span class="token" style="background:' + p.color +
            '" title="' + esc(p.name) + '">' + p.token + '</span>';
        }).join('') + '</div>' : '') +
        '</div>';
    });
    el.innerHTML = html;
  }

  function inspectorHtml(game, spaceIndex) {
    if (!game || spaceIndex === null || spaceIndex === undefined)
      return '<div class="empty">Tap a space or deed to inspect it.</div>';
    var info = PP.propertyInfo(game, spaceIndex);
    if (!info) return '';
    var rows = [];
    if (info.group) rows.push(['District', info.group]);
    if (info.price) rows.push(['Price', '$' + info.price]);
    rows.push(['Owner', info.ownerName || '—']);
    if (info.price) {
      rows.push(['Tier', info.tier]);
      rows.push(['Current rent', info.rent === null ? '—' : '$' + info.rent]);
      if (info.rentLadder && info.rentLadder.length > 1)
        rows.push(['Rent ladder', info.rentLadder.map(function (r) {
          return '$' + r;
        }).join(' / ')]);
      if (info.houseCost) rows.push(['Build cost', '$' + info.houseCost]);
      rows.push(['Mortgage value', '$' + info.mortgage]);
      rows.push(['Unmortgage', '$' + info.unmortgageCost]);
    }
    if (info.immunities)
      rows.push(['Rent immunities active', String(info.immunities)]);
    if (info.future)
      rows.push(['Future', info.future.holderName + ' collects rent (' +
        info.future.landings + ' left)']);
    return '<div class="insp-name">' +
      (info.group ? '<span class="swatch" style="background:' +
        PP.GROUP_COLORS[info.group] + '"></span>' : '') + esc(info.name) + '</div>' +
      rows.map(function (r) {
        return '<div class="insp-row"><span>' + esc(r[0]) + '</span><b>' +
          esc(r[1]) + '</b></div>';
      }).join('');
  }

  function rulesSummaryHtml(rules) {
    var r = PP.normalizeRules(rules);
    var items = [
      ['Board', r.board === 'mega' ? 'Mega (52)' : 'Classic (40)'],
      ['Starting cash', '$' + r.startingCash],
      ['GO salary', '$' + r.goSalary + (r.doubleForLandingOnGo ? ' (double on GO)' : '')],
      ['Free Parking', r.freeParking === 'zero' ? 'nothing' :
        r.freeParking === 'taxes' ? 'tax pot' : '$' + r.freeParking],
      ['Jail', r.maxJailTurns + ' turns, $' + r.jailFee + ' bail'],
      ['Mortgage interest', r.mortgageInterest + '%'],
      ['Dealt at start', r.dealProperties],
      ['Income tax', r.incomeTaxMode === 'percent'
        ? r.incomeTaxRate + '% of worth' : '$' + r.incomeTaxAmount],
      ['Luxury tax', '$' + r.luxuryTaxAmount],
      ['Houses per hotel', String(r.housesPerHotel)],
      ['Bank supply', (r.totalHouses >= 999 ? '∞' : r.totalHouses) + ' houses, ' +
        (r.totalHotels >= 999 ? '∞' : r.totalHotels) + ' hotels'],
      ['Even build', r.evenBuild ? 'on' : 'off'],
      ['Turn limit', r.turnLimit ? r.turnLimit + ' rounds' : 'off'],
      ['End condition', r.endCondition],
      ['Decline rule', r.declineRule],
      ['Trade immunity', r.tradeImmunity ? 'on' : 'off'],
      ['Trade futures', r.tradeFutures ? 'on' : 'off']
    ];
    return items.map(function (it) {
      return '<div class="insp-row"><span>' + esc(it[0]) + '</span><b>' +
        esc(it[1]) + '</b></div>';
    }).join('');
  }

  window.PartyBoard = {
    renderBoard: renderBoard, esc: esc,
    inspectorHtml: inspectorHtml, rulesSummaryHtml: rulesSummaryHtml
  };
})();
