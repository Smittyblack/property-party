/* Player view — the QR-code target. Same room state as the TV, totally
   different layout: big controller buttons + deed wallet + trade builder
   on a phone, board + sidebar on a desktop (Discord/remote play). */
(function () {
  'use strict';
  var PP = window.PropertyParty, PB = window.PartyBoard, esc = PB.esc;
  var DICE_FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
  var $ = function (id) { return document.getElementById(id); };

  var params = new URLSearchParams(location.search);
  var room = (params.get('room') || '').toUpperCase();
  var token = localStorage.getItem('pp-token');
  if (!token) {
    token = 'p-' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem('pp-token', token);
  }
  var name = localStorage.getItem('pp-name') || '';
  var myColor = localStorage.getItem('pp-color') || PP.COLORS[0];
  var lobby = [], settings = null, game = null, lastError = '';
  var inspected = null, dismissedCardSeq = 0;
  var tradeOpen = false, tradeDraft = null, tradePanelSig = '';

  function intent(action, args) {
    window.PartyRelay.send(room, {
      from: token, to: 'host', type: 'intent', token: token,
      action: action, args: args || {}
    });
  }
  function join() {
    window.PartyRelay.send(room, {
      from: token, to: 'host', type: 'join', token: token,
      name: name, color: myColor
    });
  }
  function me() { return game ? PP.playerById(game, token) : null; }
  function myTurn() {
    return game && game.phase === 'playing' && PP.current(game).id === token;
  }
  function board() { return game ? PP.boardOf(game) : PP.BOARDS[(settings && settings.board) || 'classic']; }

  function render() {
    var banner = $('turn-banner');
    if (!room) banner.textContent = 'No room code — scan the QR on the TV';
    else if (!game) banner.textContent = 'Room ' + room + ' — waiting for host to start (' + lobby.length + ' joined)';
    else if (game.phase === 'gameover') {
      var w = PP.playerById(game, game.winner);
      banner.textContent = '🏆 ' + (w ? w.name : '') + ' wins!';
    } else if (game.turnPhase === 'order') {
      banner.textContent = game.orderRolls[token]
        ? 'Rolled for order — waiting for everyone…'
        : '🎲 Roll for order!';
    } else if (game.turnPhase === 'auction' && game.auction) {
      var bidder = PP.auctionBidder(game);
      banner.textContent = '🔨 Auction: ' + board()[game.auction.space].name +
        (bidder && bidder.id === token ? ' — your bid!' :
          bidder ? ' — ' + bidder.name + ' bidding' : '');
    } else {
      banner.textContent = (myTurn() ? '⭐ Your turn!' :
        PP.current(game).token + ' ' + PP.current(game).name + "'s turn") +
        ' · round ' + game.round;
    }
    if (lastError) banner.textContent += ' · ' + lastError;

    var center = '<div class="title">Property Party</div>';
    if (game && game.dice)
      center += '<div class="dice">' + DICE_FACES[game.dice[0] - 1] +
        DICE_FACES[game.dice[1] - 1] + '</div>';
    if (game && game.phase === 'gameover' && game.standings)
      center += '<div class="sub">' + game.standings.map(function (s) {
        return esc(s.name) + ' $' + s.netWorth;
      }).join(' · ') + '</div>';
    PB.renderBoard($('board'), game, center, settings && settings.board);

    var m = me();
    $('me-card').innerHTML = m
      ? '<span class="token" style="background:' + m.color +
        ';width:38px;height:38px;font-size:22px">' + m.token + '</span>' +
        '<div><div class="cash">$' + m.cash + '</div><div class="where">' +
        esc(m.name) + ' · ' + esc(board()[m.pos].name) +
        (m.inJail ? ' (in Jail)' : '') +
        ' · net worth $' + PP.netWorth(game, m) +
        (m.jailCards.length ? ' · 🎟️×' + m.jailCards.length : '') +
        rightsText(m) + '</div></div>'
      : '<div class="where">' + esc(name || 'Player') + ' — ' +
        (game ? 'watching (game in progress)' : 'in the lobby, waiting for the host') + '</div>';

    renderCardModal();
    renderActions(m);
    renderTradePanel(m);
    renderPlayers();
    renderWallet(m);
    $('inspector').innerHTML = PB.inspectorHtml(game, inspected);
    $('rules-summary').innerHTML =
      PB.rulesSummaryHtml(game ? game.rules : (settings || {}));
    $('log').innerHTML = game
      ? game.log.slice().reverse().map(function (l) {
          return '<div>' + esc(l) + '</div>';
        }).join('')
      : '<div>Waiting in the lobby…</div>';
  }

  function rightsText(m) {
    var bits = [];
    m.immunities.forEach(function (im) {
      bits.push('🛡️ ' + board()[im.space].name + ' ×' + im.landings);
    });
    m.futures.forEach(function (f) {
      bits.push('📈 rent from ' + board()[f.space].name + ' ×' + f.landings);
    });
    return bits.length ? '<br>' + bits.map(esc).join(' · ') : '';
  }

  function renderCardModal() {
    var el = $('card-modal');
    if (!game || !game.lastCard || game.lastCard.seq <= dismissedCardSeq) {
      el.innerHTML = '';
      return;
    }
    var c = game.lastCard;
    var who = PP.playerById(game, c.playerId);
    el.innerHTML = '<div class="buy-card card-draw"><div class="bname">' +
      (c.deck === 'fortune' ? '🔮 Fortune' : '🏛️ Civic Fund') + '</div>' +
      '<div class="bprice">' + esc(c.text) + '</div>' +
      '<div class="hint">Drawn by ' + esc(who ? who.name : '') + '</div>' +
      '<button class="btn primary" id="card-ok">OK</button></div>';
    $('card-ok').onclick = function () {
      dismissedCardSeq = c.seq;
      renderCardModal();
    };
  }

  function renderActions(m) {
    var el = $('actions');
    if (!game || !m || m.bankrupt) {
      el.innerHTML = m && m.bankrupt
        ? '<div class="buy-card"><div class="bname">💸 Bankrupt</div>' +
          '<div class="bprice">Watch the rest from here</div></div>' : '';
      return;
    }
    if (game.phase === 'gameover') { el.innerHTML = ''; return; }
    var html = '';
    var b = board();
    if (game.turnPhase === 'order') {
      var eligible = !game.orderTieIds || game.orderTieIds.indexOf(token) >= 0;
      html += game.orderRolls[token]
        ? '<div class="buy-card"><div class="bprice">You rolled ' +
          (game.orderRolls[token][0] + game.orderRolls[token][1]) +
          '. Waiting for the rest…</div></div>'
        : eligible
          ? '<button class="btn primary" data-act="rollOrder">🎲 Roll for order</button>'
          : '<div class="buy-card"><div class="bprice">Tie-break roll in progress…</div></div>';
    } else if (game.turnPhase === 'auction' && game.auction) {
      var a = game.auction, bidder = PP.auctionBidder(game);
      html += '<div class="buy-card"><div class="colorbar" style="background:' +
        PP.GROUP_COLORS[b[a.space].group] + '"></div>' +
        '<div class="bname">🔨 ' + esc(b[a.space].name) + '</div>' +
        '<div class="bprice">List $' + b[a.space].price + ' · high bid $' + a.highBid +
        (a.highBidder ? ' by ' + esc(PP.playerById(game, a.highBidder).name) : ' (none yet)') +
        '</div></div>';
      if (bidder && bidder.id === token) {
        html += '<div class="row"><button class="btn primary" data-act="auctionBid" ' +
          (m.cash < a.highBid + 10 ? 'disabled' : '') + '>Bid $' + (a.highBid + 10) +
          '</button><button class="btn" data-act="auctionPass">Pass</button></div>';
      } else {
        html += '<div class="buy-card"><div class="bprice">' +
          (a.passed.indexOf(token) >= 0 ? 'You dropped out.' :
            'Waiting for ' + esc(bidder ? bidder.name : '') + ' to bid…') + '</div></div>';
      }
    } else if (game.turnPhase === 'debt' && game.debt && game.debt.playerId === token) {
      html += '<div class="buy-card"><div class="bname">⚠️ You owe $' + game.debt.amount +
        '</div><div class="bprice">Cash: $' + m.cash +
        ' — mortgage/sell deeds below, then settle.</div></div>' +
        '<button class="btn primary" data-act="settleDebt" ' +
        (m.cash < game.debt.amount ? 'disabled' : '') + '>Pay $' + game.debt.amount + '</button>' +
        '<button class="btn danger" data-act="bankrupt">Declare bankruptcy</button>';
    } else if (myTurn() && game.turnPhase === 'buy') {
      var s = b[game.pendingBuy];
      html += '<div class="buy-card"><div class="colorbar" style="background:' +
        PP.GROUP_COLORS[s.group] + '"></div>' +
        '<div class="bname">' + esc(s.name) + '</div>' +
        '<div class="bprice">$' + s.price + ' · base rent $' +
        (s.rent && s.rent.length ? s.rent[0] : '—') + '</div></div>' +
        '<div class="row"><button class="btn primary" data-act="buy" ' +
        (m.cash < s.price ? 'disabled' : '') + '>Buy $' + s.price + '</button>' +
        '<button class="btn" data-act="pass">' +
        (game.rules.declineRule === 'familyStyle' ? 'Pass' : 'Pass → auction') +
        '</button></div>';
    } else if (myTurn() && game.turnPhase === 'roll') {
      if (m.inJail) {
        html += '<button class="btn primary" data-act="roll">🎲 Roll for doubles</button>' +
          '<div class="row"><button class="btn" data-act="payJail">Pay $' +
          game.rules.jailFee + ' bail</button>' +
          (m.jailCards.length
            ? '<button class="btn" data-act="useJailCard">Use 🎟️ card</button>' : '') +
          '</div>';
      } else {
        html += '<button class="btn primary" data-act="roll">🎲 Roll dice</button>';
      }
    } else if (myTurn() && game.turnPhase === 'action') {
      if (game.trade && game.trade.proposerId === token) {
        html += '<div class="buy-card"><div class="bprice">Trade proposed to ' +
          esc(PP.playerById(game, game.trade.partnerId).name) + ' — waiting…</div></div>' +
          '<button class="btn" data-act="cancelTrade">Cancel trade</button>';
      } else {
        html += '<button class="btn primary" data-act="endTurn">End turn ➜</button>' +
          '<button class="btn" id="open-trade">🤝 Propose a trade</button>';
      }
    } else if (game.trade && game.trade.partnerId === token) {
      html += '<div class="buy-card"><div class="bname">🤝 Trade offer</div>' +
        PP.tradeSummary(game, game.trade).map(function (line) {
          return '<div class="bprice" style="text-align:left">' + esc(line) + '</div>';
        }).join('') + '</div>' +
        '<div class="row"><button class="btn primary" data-act="acceptTrade">Accept</button>' +
        '<button class="btn danger" data-act="declineTrade">Decline</button></div>';
    } else {
      html += '<div class="buy-card"><div class="bprice">' +
        (game.turnPhase === 'debt' ? 'Someone is settling a debt…' :
          game.trade ? 'A trade is being negotiated…' :
          'Waiting for ' + esc(PP.current(game).name) + '…') + '</div></div>';
    }
    el.innerHTML = html;
    el.querySelectorAll('[data-act]').forEach(function (btn) {
      btn.onclick = function () {
        lastError = '';
        intent(btn.getAttribute('data-act'));
      };
    });
    var openTrade = $('open-trade');
    if (openTrade) openTrade.onclick = function () {
      tradeOpen = true;
      tradeDraft = null;
      tradePanelSig = '';
      render();
    };
  }

  /* ---- Trade builder (phone-usable; draft survives state broadcasts) - */
  function defaultDraft(m) {
    var partners = game.players.filter(function (p) {
      return p.id !== token && !p.bankrupt;
    });
    return {
      partnerId: partners.length ? partners[0].id : null,
      offerCash: 0, offerSpace: '', offerCard: false,
      immunitySpace: '', immunityLandings: 5,
      futureSpace: '', futureLandings: 5,
      requestCash: 0, requestSpace: '', requestCard: false
    };
  }
  function spaceOptions(indexes, selected, includeNoneLabel) {
    var b = board();
    return '<option value="">' + includeNoneLabel + '</option>' +
      indexes.map(function (i) {
        return '<option value="' + i + '"' +
          (String(selected) === String(i) ? ' selected' : '') + '>' +
          esc(b[i].name) + ' ($' + b[i].price + ')</option>';
      }).join('');
  }
  function renderTradePanel(m) {
    var el = $('trade-panel');
    var canTrade = game && m && !m.bankrupt && myTurn() &&
      game.turnPhase === 'action' && !game.trade;
    if (!tradeOpen || !canTrade) {
      if (el.innerHTML) el.innerHTML = '';
      tradePanelSig = '';
      if (!canTrade) tradeOpen = false;
      return;
    }
    if (!tradeDraft) tradeDraft = defaultDraft(m);
    var d = tradeDraft;
    var partner = PP.playerById(game, d.partnerId);
    // Re-render only when the partner (and thus their deed list) changes,
    // so typing/stepping in the form is never wiped by a broadcast.
    var sig = 'trade:' + d.partnerId + ':' +
      PP.tradeableProps(game, token).join(',') + ':' +
      (partner ? PP.tradeableProps(game, partner.id).join(',') : '');
    if (sig === tradePanelSig && el.innerHTML) return;
    tradePanelSig = sig;
    var partners = game.players.filter(function (p) {
      return p.id !== token && !p.bankrupt;
    });
    var myTradeable = PP.tradeableProps(game, token);
    var theirTradeable = partner ? PP.tradeableProps(game, partner.id) : [];
    var myOwned = PP.ownedBy(game, token);
    var myFutureCandidates = myOwned.filter(function (i) {
      return !game.properties[i].mortgaged && !PP.activeFutureOn(game, i);
    });
    function cashRow(label, key, max) {
      return '<label class="rule-row"><span>' + label + ' (max $' + max + ')</span>' +
        '<span class="stepper"><button class="btn small" data-step="' + key + ':-50">−50</button>' +
        '<input type="number" min="0" step="10" data-draft="' + key + '" value="' + d[key] + '">' +
        '<button class="btn small" data-step="' + key + ':50">+50</button></span></label>';
    }
    el.innerHTML = '<div class="wallet-card trade-card">' +
      '<div class="log-title">Propose a trade</div>' +
      '<label class="rule-row"><span>Partner</span><select data-draft="partnerId">' +
      partners.map(function (p) {
        return '<option value="' + p.id + '"' +
          (p.id === d.partnerId ? ' selected' : '') + '>' + esc(p.name) +
          (p.isBot ? ' 🤖' : '') + ' ($' + p.cash + ')</option>';
      }).join('') + '</select></label>' +
      '<div class="trade-head give">You give</div>' +
      cashRow('Cash', 'offerCash', m.cash) +
      '<label class="rule-row"><span>Property</span><select data-draft="offerSpace">' +
      spaceOptions(myTradeable, d.offerSpace, 'None') + '</select></label>' +
      (m.jailCards.length
        ? '<label class="rule-row"><span>Get Out of Jail card</span>' +
          '<input type="checkbox" data-draft="offerCard"' + (d.offerCard ? ' checked' : '') + '></label>'
        : '') +
      (game.rules.tradeImmunity
        ? '<label class="rule-row"><span>Rent immunity on</span>' +
          '<select data-draft="immunitySpace">' +
          spaceOptions(myOwned, d.immunitySpace, 'None') + '</select></label>' +
          '<label class="rule-row"><span>…for landings (1–99)</span>' +
          '<input type="number" min="1" max="99" data-draft="immunityLandings" value="' +
          d.immunityLandings + '"></label>'
        : '') +
      (game.rules.tradeFutures
        ? '<label class="rule-row"><span>Future (they collect rent) on</span>' +
          '<select data-draft="futureSpace">' +
          spaceOptions(myFutureCandidates, d.futureSpace, 'None') + '</select></label>' +
          '<label class="rule-row"><span>…for landings (1–99)</span>' +
          '<input type="number" min="1" max="99" data-draft="futureLandings" value="' +
          d.futureLandings + '"></label>'
        : '') +
      '<div class="trade-head get">You get</div>' +
      cashRow('Cash', 'requestCash', partner ? partner.cash : 0) +
      '<label class="rule-row"><span>Property</span><select data-draft="requestSpace">' +
      spaceOptions(theirTradeable, d.requestSpace, 'None') + '</select></label>' +
      (partner && partner.jailCards.length
        ? '<label class="rule-row"><span>Get Out of Jail card</span>' +
          '<input type="checkbox" data-draft="requestCard"' + (d.requestCard ? ' checked' : '') + '></label>'
        : '') +
      '<div class="row" style="display:flex;gap:10px;margin-top:10px">' +
      '<button class="btn primary" id="send-trade" style="flex:1">Propose trade</button>' +
      '<button class="btn" id="close-trade">Cancel</button></div></div>';

    el.querySelectorAll('[data-draft]').forEach(function (input) {
      input.onchange = input.oninput = function () {
        var key = input.getAttribute('data-draft');
        tradeDraft[key] = input.type === 'checkbox' ? input.checked : input.value;
        if (key === 'partnerId') { tradePanelSig = ''; render(); }
      };
    });
    el.querySelectorAll('[data-step]').forEach(function (btn) {
      btn.onclick = function () {
        var parts = btn.getAttribute('data-step').split(':');
        var key = parts[0], delta = Number(parts[1]);
        tradeDraft[key] = Math.max(0, (Number(tradeDraft[key]) || 0) + delta);
        var input = el.querySelector('[data-draft="' + key + '"]');
        if (input) input.value = tradeDraft[key];
      };
    });
    $('close-trade').onclick = function () {
      tradeOpen = false;
      tradeDraft = null;
      render();
    };
    $('send-trade').onclick = function () {
      var d2 = tradeDraft;
      function num(v) { return Math.max(0, parseInt(v, 10) || 0); }
      function space(v) { return v === '' || v === null ? null : Number(v); }
      lastError = '';
      intent('proposeTrade', {
        partnerId: d2.partnerId,
        offer: {
          cash: num(d2.offerCash), space: space(d2.offerSpace), card: !!d2.offerCard,
          immunitySpace: space(d2.immunitySpace),
          immunityLandings: space(d2.immunitySpace) === null ? 0 : num(d2.immunityLandings),
          futureSpace: space(d2.futureSpace),
          futureLandings: space(d2.futureSpace) === null ? 0 : num(d2.futureLandings)
        },
        request: {
          cash: num(d2.requestCash), space: space(d2.requestSpace), card: !!d2.requestCard
        }
      });
      tradeOpen = false;
      tradeDraft = null;
      render();
    };
  }

  function renderPlayers() {
    var list = game ? game.players : lobby;
    $('players').innerHTML = list.map(function (p) {
      var isTurn = game && game.phase === 'playing' &&
        game.turnPhase !== 'order' && PP.current(game).id === p.id;
      return '<div class="player-card' + (isTurn ? ' turn' : '') +
        (p.bankrupt ? ' bankrupt' : '') +
        '" style="border-left-color:' + (p.color || '#ccc') + '">' +
        '<span class="token" style="background:' + (p.color || '#ccc') + '">' +
        (p.token || '👤') + '</span>' +
        '<div class="who"><div class="name">' + esc(p.name) +
        (p.id === token ? ' (you)' : '') + (p.isBot ? ' 🤖' : '') + '</div>' +
        (game ? '<div class="where">' + esc(board()[p.pos].name) +
          ' · net worth $' + PP.netWorth(game, p) + '</div>' : '') + '</div>' +
        (game ? '<div class="cash">$' + p.cash + '</div>' : '') + '</div>';
    }).join('');
  }

  function renderWallet(m) {
    var el = $('wallet');
    if (!game || !m) { el.innerHTML = '<div class="empty">No deeds yet.</div>'; return; }
    var deeds = PP.ownedBy(game, token);
    if (!deeds.length) {
      el.innerHTML = '<div class="empty">No deeds yet — land on something unowned!</div>';
      return;
    }
    var b = board();
    el.innerHTML = deeds.map(function (i) {
      var s = b[i], pr = game.properties[i];
      var info = PP.propertyInfo(game, i);
      var buildErr = PP.canBuild(game, token, i);
      var btns = '';
      if (s.type === 'property' && !buildErr) {
        var label = pr.hotel ? 'Build skyscraper' :
          (pr.houses >= game.rules.housesPerHotel ? 'Build hotel' : 'Build house');
        btns += '<button class="btn primary" data-w="build" data-space="' + i + '">' +
          label + ' $' + s.houseCost + '</button>';
      }
      if (PP.hasBuildings(pr))
        btns += '<button class="btn" data-w="sellHouse" data-space="' + i +
          '">Sell building +$' + Math.floor(s.houseCost / 2) + '</button>';
      if (!pr.mortgaged)
        btns += '<button class="btn" data-w="mortgage" data-space="' + i +
          '">Mortgage +$' + s.mortgage + '</button>';
      if (pr.mortgaged)
        btns += '<button class="btn" data-w="unmortgage" data-space="' + i +
          '">Unmortgage $' + PP.unmortgageCost(game, i) + '</button>';
      return '<div class="deed" data-inspect="' + i + '"><div class="dhead">' +
        '<span class="swatch" style="background:' + PP.GROUP_COLORS[s.group] + '"></span>' +
        esc(s.name) +
        (pr.skyscraper ? ' 🌆' : pr.hotel ? ' 🏨' :
          pr.houses ? ' ' + '🏠'.repeat(pr.houses) : '') +
        (pr.mortgaged ? ' (mortgaged)' : '') + '</div>' +
        '<div class="dmeta">' + esc(info.tier) + ' · rent $' + info.rent +
        ' · value $' + s.price +
        (info.immunities ? ' · 🛡️×' + info.immunities : '') +
        (info.future ? ' · 📈 ' + esc(info.future.holderName) + ' collects (' +
          info.future.landings + ')' : '') +
        (buildErr && s.type === 'property' && !pr.mortgaged
          ? ' · ' + esc(buildErr) : '') + '</div>' +
        (btns ? '<div class="dbtns">' + btns + '</div>' : '') + '</div>';
    }).join('');
    el.querySelectorAll('[data-w]').forEach(function (btn) {
      btn.onclick = function (ev) {
        ev.stopPropagation();
        lastError = '';
        intent(btn.getAttribute('data-w'),
          { space: Number(btn.getAttribute('data-space')) });
      };
    });
    el.querySelectorAll('[data-inspect]').forEach(function (deed) {
      deed.onclick = function () {
        inspected = Number(deed.getAttribute('data-inspect'));
        render();
      };
    });
  }

  $('board').addEventListener('click', function (ev) {
    var cell = ev.target.closest('[data-space]');
    if (cell) { inspected = Number(cell.getAttribute('data-space')); render(); }
  });
  $('toggle-board').onclick = function () {
    $('board-wrap').classList.toggle('show');
  };

  function renderColorPick() {
    $('color-pick').innerHTML = PP.COLORS.map(function (c) {
      return '<button class="color-dot' + (c === myColor ? ' picked' : '') +
        '" data-color="' + c + '" style="background:' + c + '" aria-label="color"></button>';
    }).join('');
    $('color-pick').querySelectorAll('[data-color]').forEach(function (btn) {
      btn.onclick = function () {
        myColor = btn.getAttribute('data-color');
        localStorage.setItem('pp-color', myColor);
        renderColorPick();
      };
    });
  }

  function connect() {
    if (!room) { render(); return; }
    window.PartyRelay.connect(room, token, 'player', function (msg) {
      if (msg.type === 'state') {
        lobby = msg.lobby || [];
        settings = msg.settings || settings;
        game = msg.game || null;
        render();
      } else if (msg.type === 'error') {
        lastError = msg.error;
        render();
      }
    }, function () { if (name) join(); });
  }

  if (!name) {
    $('join-screen').hidden = false;
    $('join-room-label').textContent = room ? 'Joining room ' + room : 'No room code in the link';
    renderColorPick();
    $('join-btn').onclick = function () {
      name = $('name-input').value.trim() || 'Player';
      localStorage.setItem('pp-name', name);
      $('join-screen').hidden = true;
      join();
      render();
    };
  }
  connect();
  render();
})();
