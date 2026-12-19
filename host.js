/* Host / TV view. This page is authoritative: it owns the game state,
   applies player intents via game-logic.js, and broadcasts state through
   the dumb relay. Keep this tab open for the whole game. */
(function () {
  'use strict';
  var PP = window.PropertyParty, PB = window.PartyBoard, esc = PB.esc;
  var DICE_FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
  var $ = function (id) { return document.getElementById(id); };

  var room = null;
  var lobby = [];                 // [{id, name, isBot, color}]
  var settings = PP.normalizeRules({});
  var game = null;
  var botTimer = null;
  var inspected = null;
  var joinOriginOverride = null;  // LAN origin when host page was opened via localhost

  /* House-rules form definition (host sets in lobby; players see summary) */
  var FIELDS = [
    ['board', 'Board', 'select', [['classic', 'Classic (40)'], ['mega', 'Mega (52)']]],
    ['startingCash', 'Starting cash', 'number', 100],
    ['goSalary', 'GO salary', 'number', 50],
    ['doubleForLandingOnGo', 'Double $ landing on GO', 'check'],
    ['freeParking', 'Free Parking', 'select',
      [['zero', 'Nothing'], ['100', '$100'], ['200', '$200'], ['500', '$500'],
       ['1000', '$1,000'], ['2000', '$2,000'], ['taxes', 'Tax pot']]],
    ['maxJailTurns', 'Max jail turns', 'number', 1],
    ['jailFee', 'Jail fee (bail)', 'number', 10],
    ['mortgageInterest', 'Mortgage interest %', 'number', 5],
    ['dealProperties', 'Deal at start', 'select',
      [['none', 'None'], ['two', '2 each'], ['four', '4 each'], ['all', 'All']]],
    ['incomeTaxMode', 'Income tax mode', 'select',
      [['flat', 'Flat'], ['percent', 'Percent']]],
    ['incomeTaxAmount', 'Income tax amount', 'number', 25],
    ['incomeTaxRate', 'Income tax rate %', 'number', 1],
    ['luxuryTaxAmount', 'Luxury tax amount', 'number', 25],
    ['housesPerHotel', 'Houses per hotel', 'select', [['4', '4'], ['5', '5']]],
    ['totalHouses', 'Bank houses (999=∞)', 'select',
      [['12', '12'], ['32', '32'], ['60', '60'], ['88', '88'], ['999', 'Unlimited']]],
    ['totalHotels', 'Bank hotels (999=∞)', 'select',
      [['4', '4'], ['12', '12'], ['16', '16'], ['22', '22'], ['999', 'Unlimited']]],
    ['evenBuild', 'Even build rule', 'check'],
    ['turnLimit', 'Turn limit (rounds, 0=off)', 'number', 5],
    ['endCondition', 'End condition', 'select',
      [['lastStanding', 'Last standing'], ['firstBankruptcy', 'First bankruptcy (scored)'],
       ['allOwned', 'All owned (scored)']]],
    ['declineRule', 'Decline rule', 'select',
      [['official', 'Official (auction)'], ['forcedAuction', 'Forced auction'],
       ['familyStyle', 'Family style (no auction)']]],
    ['tradeImmunity', 'Trade immunity', 'check'],
    ['tradeFutures', 'Trade futures', 'check']
  ];

  function renderSettingsForm() {
    $('settings').innerHTML = FIELDS.map(function (f) {
      var key = f[0], label = f[1], kind = f[2], val = settings[key];
      var control;
      if (kind === 'select') {
        control = '<select data-rule="' + key + '">' + f[3].map(function (o) {
          return '<option value="' + o[0] + '"' +
            (String(val) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
        }).join('') + '</select>';
      } else if (kind === 'check') {
        control = '<input type="checkbox" data-rule="' + key + '"' +
          (val ? ' checked' : '') + '>';
      } else {
        control = '<input type="number" data-rule="' + key + '" value="' + val +
          '" step="' + (f[3] || 1) + '">';
      }
      return '<label class="rule-row"><span>' + label + '</span>' + control + '</label>';
    }).join('') +
    '<div class="hint">Speed Die / Buy Die exist in the C# config but have ' +
    'no mechanics there either — not implemented (see README gaps).</div>';
    $('settings').querySelectorAll('[data-rule]').forEach(function (el) {
      el.onchange = function () {
        var key = el.getAttribute('data-rule');
        var raw = el.type === 'checkbox' ? el.checked : el.value;
        var next = Object.assign({}, settings);
        next[key] = raw;
        settings = PP.normalizeRules(next);
        afterChange();
      };
    });
  }

  function broadcast() {
    if (!room) return;
    window.PartyRelay.send(room, {
      from: 'host', to: 'all', type: 'state',
      lobby: lobby, settings: settings, game: game
    });
  }
  function sendTo(clientId, msg) {
    msg.from = 'host'; msg.to = clientId;
    window.PartyRelay.send(room, msg);
  }
  function joinUrl() {
    if (window.PartyRelay.isTIH()) {
      // TIH's generic join page resolves the room to this app and
      // redirects to /app/<slug>/play.html?room=CODE.
      return location.origin + '/join/?room=' + room;
    }
    var origin = joinOriginOverride || location.origin;
    var base = origin + location.pathname.replace(/index\.html$/, '');
    return base + 'play.html?room=' + room;
  }
  function isLoopbackHost() {
    return ['localhost', '127.0.0.1', '::1', '[::1]'].indexOf(location.hostname) >= 0;
  }
  function renderJoin() {
    var url = joinUrl();
    $('join-url').textContent = url + (isLoopbackHost() && !joinOriginOverride
      ? (window.PartyRelay.isTIH()
        ? '  \u26a0 localhost QR will not work on phones \u2014 reopen this host page via this PC\u2019s LAN address (e.g. http://192.168.x.x:8000/app/property-party/, server bound to 0.0.0.0) so the QR carries that address'
        : '  \u26a0 localhost QR will not work on phones \u2014 open the LAN address server.py printed')
      : '');
    try {
      var qr = window.qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      $('qr').innerHTML = qr.createSvgTag({ cellSize: 5, margin: 8, scalable: true });
    } catch (e) {
      $('qr').textContent = 'QR failed \u2014 type the URL below';
    }
  }

  function phaseText() {
    if (!game) return '';
    var board = PP.boardOf(game);
    if (game.turnPhase === 'order') return 'Rolling for order…';
    if (game.turnPhase === 'buy')
      return PP.current(game).name + ' deciding on ' + board[game.pendingBuy].name;
    if (game.turnPhase === 'auction' && game.auction) {
      var bidder = PP.auctionBidder(game);
      return 'AUCTION: ' + board[game.auction.space].name + ' — high bid $' +
        game.auction.highBid + (game.auction.highBidder
          ? ' by ' + PP.playerById(game, game.auction.highBidder).name : '') +
        (bidder ? ' · ' + bidder.name + ' to bid' : '');
    }
    if (game.turnPhase === 'debt' && game.debt)
      return PP.playerById(game, game.debt.playerId).name +
        ' owes $' + game.debt.amount + '!';
    if (game.trade)
      return 'Trade proposed: ' + PP.playerById(game, game.trade.proposerId).name +
        ' → ' + PP.playerById(game, game.trade.partnerId).name;
    return PP.current(game).name + "'s turn";
  }

  function render() {
    var center = '<div class="title">Property Party</div>';
    if (!game) {
      center += '<div class="sub">' + (lobby.length < 2
        ? 'Scan the QR code to join — need at least 2 players'
        : lobby.length + ' players in. Set house rules, then Start!') + '</div>' +
        '<div class="sub">' + (settings.board === 'mega' ? 'Mega board (52)' : 'Classic board (40)') + '</div>';
      $('turn-banner').textContent = 'Lobby — ' + lobby.length + ' joined';
    } else if (game.phase === 'gameover') {
      var w = PP.playerById(game, game.winner);
      center += '<div class="dice">🏆</div><div class="sub">' +
        (w ? esc(w.name) + ' wins!' : 'Game over') + '</div>' +
        (game.standings ? '<div class="sub">' + game.standings.map(function (s) {
          return esc(s.name) + ' $' + s.netWorth;
        }).join(' · ') + '</div>' : '');
      $('turn-banner').textContent = '🏆 ' + (w ? w.name : '') + ' wins!';
    } else {
      center += (game.dice
        ? '<div class="dice">' + DICE_FACES[game.dice[0] - 1] + DICE_FACES[game.dice[1] - 1] + '</div>'
        : '<div class="dice">🎲</div>') +
        '<div class="sub">Round ' + game.round + ' · ' + esc(phaseText()) + '</div>' +
        (game.rules.freeParking !== 'zero'
          ? '<div class="sub">Free Parking pot: $' + game.freeParkingPot + '</div>' : '') +
        '<div class="sub">Bank: ' + game.bankHouses + ' houses · ' +
        game.bankHotels + ' hotels</div>';
      $('turn-banner').textContent = phaseText();
    }
    PB.renderBoard($('board'), game, center, settings.board);

    var list = game ? game.players : lobby.map(function (p, i) {
      return {
        id: p.id, name: p.name, isBot: p.isBot,
        color: p.color || PP.COLORS[i % PP.COLORS.length],
        token: PP.TOKENS[i % PP.TOKENS.length], cash: null
      };
    });
    $('players').innerHTML = list.map(function (p) {
      var isTurn = game && game.phase === 'playing' &&
        game.turnPhase !== 'order' && PP.current(game).id === p.id;
      return '<div class="player-card' + (isTurn ? ' turn' : '') +
        (p.bankrupt ? ' bankrupt' : '') + '" style="border-left-color:' + p.color + '">' +
        '<span class="token" style="background:' + p.color + '">' + p.token + '</span>' +
        '<div class="who"><div class="name">' + esc(p.name) + (p.isBot ? ' 🤖' : '') +
        (p.connected === false ? ' (disconnected)' : '') + '</div>' +
        '<div class="where">' + (game
          ? esc(PP.boardOf(game)[p.pos].name) + (p.inJail ? ' — in Jail' : '') +
            ' · net worth $' + PP.netWorth(game, p) +
            (p.jailCards.length ? ' · 🎟️×' + p.jailCards.length : '')
          : 'ready') + '</div></div>' +
        (p.cash !== null && p.cash !== undefined
          ? '<div class="cash">$' + p.cash + '</div>' : '') +
        (!game ? '<button class="btn small" data-color="' + p.id + '" title="Cycle color">🎨</button>' +
          (p.isBot ? '<button class="btn small" data-remove="' + p.id + '">✕</button>' : '')
          : '') +
        '</div>';
    }).join('') || '<div class="player-card">Waiting for players…</div>';
    $('players').querySelectorAll('[data-color]').forEach(function (b) {
      b.onclick = function () {
        var entry = lobby.filter(function (x) { return x.id === b.getAttribute('data-color'); })[0];
        if (!entry) return;
        var i = PP.COLORS.indexOf(entry.color);
        entry.color = PP.COLORS[(i + 1) % PP.COLORS.length];
        afterChange();
      };
    });
    $('players').querySelectorAll('[data-remove]').forEach(function (b) {
      b.onclick = function () {
        lobby = lobby.filter(function (x) { return x.id !== b.getAttribute('data-remove'); });
        afterChange();
      };
    });

    $('inspector').innerHTML = PB.inspectorHtml(game, inspected);
    $('log').innerHTML = game
      ? game.log.slice().reverse().map(function (l) { return '<div>' + esc(l) + '</div>'; }).join('')
      : '<div>Players join by scanning the QR code.</div>';
    $('settings-card').style.display = game ? 'none' : '';
    $('start-game').disabled = !!game || lobby.length < 2;
    $('add-bot').disabled = !!game || lobby.length >= 6;
    $('end-game').hidden = !game || game.phase === 'gameover';
    $('new-game').hidden = !game;
  }

  function afterChange() { render(); broadcast(); scheduleBot(); }

  /* CPU players: host drives them through the same logic (C# heuristics
     live in game-logic.js cpuStep). */
  function scheduleBot() {
    clearTimeout(botTimer);
    if (!game || !PP.cpuActor(game)) return;
    botTimer = setTimeout(function () {
      if (game && PP.cpuStep(game)) afterChange();
    }, 800);
  }

  function onMessage(msg) {
    if (msg.type === 'join') {
      var existing = lobby.filter(function (p) { return p.id === msg.token; })[0];
      if (!existing) {
        if (game) {
          sendTo(msg.from, { type: 'error', error: 'Game already started — you can watch, or wait for the next game.' });
        } else if (lobby.length >= 6) {
          sendTo(msg.from, { type: 'error', error: 'Room is full (6 players).' });
        } else {
          lobby.push({
            id: msg.token, name: String(msg.name || 'Player').slice(0, 16),
            isBot: false,
            color: PP.COLORS.indexOf(msg.color) >= 0
              ? msg.color : PP.COLORS[lobby.length % PP.COLORS.length]
          });
        }
      } else if (msg.color && PP.COLORS.indexOf(msg.color) >= 0 && !game) {
        existing.color = msg.color;
      }
      if (game) {
        var gp = PP.playerById(game, msg.token);
        if (gp) gp.connected = true;
      }
      sendTo(msg.from, { type: 'welcome', playerId: msg.token });
      afterChange();
    } else if (msg.type === 'intent' && game) {
      var res = PP.applyIntent(game, msg.token, msg.action, msg.args || {});
      if (!res.ok) sendTo(msg.from, { type: 'error', error: res.error });
      afterChange();
    }
  }

  $('board').addEventListener('click', function (ev) {
    var cell = ev.target.closest('[data-space]');
    if (cell) { inspected = Number(cell.getAttribute('data-space')); render(); }
  });
  $('tilt').onclick = function () { $('board').classList.toggle('tilt'); };
  $('add-bot').onclick = function () {
    if (game || lobby.length >= 6) return;
    var n = lobby.filter(function (p) { return p.isBot; }).length + 1;
    lobby.push({
      id: 'bot-' + Date.now() + '-' + n, name: 'CPU ' + n, isBot: true,
      color: PP.COLORS[lobby.length % PP.COLORS.length]
    });
    afterChange();
  };
  $('start-game').onclick = function () {
    if (game || lobby.length < 2) return;
    game = PP.createGame(lobby, { rules: settings });
    PP.startGame(game);
    afterChange();
  };
  $('end-game').onclick = function () {
    if (game) { PP.endGameByNetWorth(game); afterChange(); }
  };
  $('new-game').onclick = function () { game = null; inspected = null; afterChange(); };

  renderSettingsForm();
  render();
  window.PartyRelay.createRoom().then(function (code) {
    room = code;
    $('room-code').textContent = code;
    renderJoin();
    if (isLoopbackHost() && !window.PartyRelay.isTIH()) {
      // A QR pointing at localhost sends each phone to itself. Ask the
      // local relay for this machine's LAN IP and rebuild the QR with it.
      // On TIH the host origin is already public, so this never runs.
      window.PartyRelay.health().then(function (h) {
        if (h && h.lanIp && ['127.0.0.1', '::1'].indexOf(h.lanIp) < 0) {
          joinOriginOverride = location.protocol + '//' + h.lanIp +
            (location.port ? ':' + location.port : '');
          renderJoin();
        }
      }).catch(function () { /* warning text in renderJoin covers it */ });
    }
    window.PartyRelay.connect(room, 'host', 'host', onMessage, broadcast);
  }).catch(function () {
    $('turn-banner').textContent = window.PartyRelay.isTIH()
      ? 'Could not reach the TIH party relay — try refreshing.'
      : 'Could not reach the relay — is server.py running?';
  });
})();
