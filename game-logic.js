/* Property Party — pure game logic. No DOM, no network.
   Loadable in the browser (window.PropertyParty, after boards.js) and
   Node (module.exports). The host page is authoritative: it owns one
   state object, applies player intents through these functions, and
   broadcasts the resulting state.

   v0.2 ports the feature set of Chris's C# Monopoly game: Classic 40 /
   Mega 52 data-driven boards, full House Rules, trading with rent
   immunity + futures, round-robin auctions (all three DeclineRules),
   manage (houses/hotels/skyscrapers, bank supply, mortgage), full
   Fortune/Civic card decks, roll-for-order, scored end conditions,
   and CPU heuristics matching the C# AI. Names/card text are invented. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./boards.js'));
  } else {
    root.PropertyParty = factory(root.PropertyPartyBoards);
  }
})(typeof self !== 'undefined' ? self : this, function (Boards) {
  'use strict';

  var BOARDS = Boards.BOARDS;
  var GROUP_COLORS = Boards.GROUP_COLORS;
  var COLORS = ['#e74c3c', '#3498db', '#2ecc71', '#f39c12', '#9b59b6', '#1abc9c'];
  var TOKENS = ['🚗', '🎩', '🐶', '🚢', '✈️', '🎸'];

  /* ---------------- House rules (defaults per C# HouseRules.cs) ------- */
  var DEFAULT_RULES = {
    board: 'classic',            // 'classic' (40) | 'mega' (52)
    startingCash: 1500,
    goSalary: 200,
    doubleForLandingOnGo: false,
    freeParking: 'zero',         // zero|100|200|500|1000|2000|taxes
    maxJailTurns: 3,
    jailFee: 50,
    mortgageInterest: 10,        // percent
    dealProperties: 'none',      // none|two|four|all
    incomeTaxMode: 'flat',       // flat|percent
    incomeTaxRate: 10,           // percent of (cash + property cost)
    incomeTaxAmount: 200,
    luxuryTaxAmount: 100,
    housesPerHotel: 4,           // 4 or 5
    totalHouses: 32,             // bank supply, 999 = unlimited
    totalHotels: 12,
    evenBuild: true,
    turnLimit: 0,                // rounds, 0 = off (long games)
    endCondition: 'lastStanding',// lastStanding|firstBankruptcy|allOwned
    tradeImmunity: true,
    tradeFutures: false,
    declineRule: 'official',     // official|forcedAuction|familyStyle
    speedDie: false,             // C# config/UI only — NOT implemented (gap)
    buyDie: false                // C# config/UI only — NOT implemented (gap)
  };

  function clampInt(v, lo, hi, dflt) {
    v = parseInt(v, 10);
    if (isNaN(v)) return dflt;
    return Math.max(lo, Math.min(hi, v));
  }
  function oneOf(v, list, dflt) { return list.indexOf(v) >= 0 ? v : dflt; }

  function normalizeRules(input) {
    var r = {}, src = input || {}, k;
    for (k in DEFAULT_RULES) r[k] = DEFAULT_RULES[k];
    for (k in src) if (k in DEFAULT_RULES) r[k] = src[k];
    r.board = oneOf(r.board, ['classic', 'mega'], 'classic');
    r.startingCash = clampInt(r.startingCash, 0, 10000, 1500);
    r.goSalary = clampInt(r.goSalary, 0, 1000, 200);
    r.doubleForLandingOnGo = !!r.doubleForLandingOnGo;
    r.freeParking = oneOf(String(r.freeParking),
      ['zero', '100', '200', '500', '1000', '2000', 'taxes'], 'zero');
    r.maxJailTurns = clampInt(r.maxJailTurns, 1, 4, 3);
    r.jailFee = clampInt(r.jailFee, 0, 500, 50);
    r.mortgageInterest = clampInt(r.mortgageInterest, 0, 50, 10);
    r.dealProperties = oneOf(String(r.dealProperties).toLowerCase(),
      ['none', 'two', 'four', 'all'], 'none');
    r.incomeTaxMode = oneOf(r.incomeTaxMode, ['flat', 'percent'], 'flat');
    r.incomeTaxRate = clampInt(r.incomeTaxRate, 0, 50, 10);
    r.incomeTaxAmount = clampInt(r.incomeTaxAmount, 0, 1000, 200);
    r.luxuryTaxAmount = clampInt(r.luxuryTaxAmount, 0, 1000, 100);
    r.housesPerHotel = clampInt(r.housesPerHotel, 4, 5, 4);
    r.totalHouses = clampInt(r.totalHouses, 0, 999, 32);
    r.totalHotels = clampInt(r.totalHotels, 0, 999, 12);
    r.evenBuild = !!r.evenBuild;
    r.turnLimit = clampInt(r.turnLimit, 0, 500, 0);
    r.endCondition = oneOf(r.endCondition,
      ['lastStanding', 'firstBankruptcy', 'allOwned'], 'lastStanding');
    r.tradeImmunity = !!r.tradeImmunity;
    r.tradeFutures = !!r.tradeFutures;
    r.declineRule = oneOf(r.declineRule,
      ['official', 'forcedAuction', 'familyStyle'], 'official');
    r.speedDie = !!r.speedDie;
    r.buyDie = !!r.buyDie;
    return r;
  }

  /* ---------------- Cards (full C# effect set, fresh text) ------------ */
  function groupIndexes(board, group) {
    var out = [];
    board.forEach(function (s, i) { if (s.group === group) out.push(i); });
    return out;
  }
  function makeDecks(board) {
    var red = groupIndexes(board, 'red'), pink = groupIndexes(board, 'pink'),
        navy = groupIndexes(board, 'navy'), transit = groupIndexes(board, 'transit');
    var redTarget = red[red.length - 1], pinkTarget = pink[0],
        navyTarget = navy[navy.length - 1], transitTarget = transit[0];
    var fortune = [
      { text: 'Head back to GO and collect your salary.', effect: 'moveTo', target: 0 },
      { text: 'Take the express to ' + board[redTarget].name + '.', effect: 'moveTo', target: redTarget },
      { text: 'Your driver drops you at ' + board[pinkTarget].name + '.', effect: 'moveTo', target: pinkTarget },
      { text: 'Rush to the nearest utility. If it is owned, roll again and pay ten times the roll.', effect: 'nearest', targetType: 'utility' },
      { text: 'Catch the next transit line. If it is owned, pay double rent.', effect: 'nearest', targetType: 'transit' },
      { text: 'A dividend lands in your account. Collect $50.', effect: 'cash', amount: 50 },
      { text: 'Wrong turn — go back three spaces.', effect: 'moveBack', amount: 3 },
      { text: 'The inspectors found your paperwork. Go directly to Jail.', effect: 'jail' },
      { text: 'Storm damage across your holdings. Pay $25 per house and $100 per hotel.', effect: 'repairs', house: 25, hotel: 100 },
      { text: 'Parking fine. Pay $15.', effect: 'cash', amount: -15 },
      { text: 'Ride the ' + board[transitTarget].name + ' across town.', effect: 'moveTo', target: transitTarget },
      { text: 'An invitation arrives from ' + board[navyTarget].name + '. Head there now.', effect: 'moveTo', target: navyTarget },
      { text: 'You host the neighborhood gala. Pay each player $50.', effect: 'payAll', amount: 50 },
      { text: 'Your construction loan matures. Collect $150.', effect: 'cash', amount: 150 },
      { text: 'Catch the next transit line. If it is owned, pay double rent.', effect: 'nearest', targetType: 'transit' },
      { text: 'A friend in the clerk\'s office owes you one. Keep this Get Out of Jail card.', effect: 'getOut' }
    ];
    var civic = [
      { text: 'Head back to GO and collect your salary.', effect: 'moveTo', target: 0 },
      { text: 'A bank error lands in your favor. Collect $200.', effect: 'cash', amount: 200 },
      { text: 'Clinic bill. Pay $50.', effect: 'cash', amount: -50 },
      { text: 'You sell some old equipment. Collect $50.', effect: 'cash', amount: 50 },
      { text: 'The inspectors found your paperwork. Go directly to Jail.', effect: 'jail' },
      { text: 'A friend in the clerk\'s office owes you one. Keep this Get Out of Jail card.', effect: 'getOut' },
      { text: 'The holiday fund pays out. Collect $100.', effect: 'cash', amount: 100 },
      { text: 'Tax refund. Collect $20.', effect: 'cash', amount: 20 },
      { text: 'It is your birthday. Collect $10 from each player.', effect: 'collectAll', amount: 10 },
      { text: 'Hospital bill. Pay $100.', effect: 'cash', amount: -100 },
      { text: 'School fees. Pay $50.', effect: 'cash', amount: -50 },
      { text: 'A consulting gig pays $25.', effect: 'cash', amount: 25 },
      { text: 'Street repairs are assessed. Pay $40 per house and $115 per hotel.', effect: 'repairs', house: 40, hotel: 115 },
      { text: 'You place second in the cook-off. Collect $10.', effect: 'cash', amount: 10 },
      { text: 'A distant relative leaves you $100.', effect: 'cash', amount: 100 },
      { text: 'Your side hustle has a good month. Collect $50.', effect: 'cash', amount: 50 }
    ];
    fortune.forEach(function (c, i) { c.id = 'fortune-' + i; c.deck = 'fortune'; });
    civic.forEach(function (c, i) { c.id = 'civic-' + i; c.deck = 'civic'; });
    return { fortune: fortune, civic: civic };
  }

  function shuffled(deck, rng) {
    var a = deck.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* ---------------- State --------------------------------------------- */
  function boardOf(state) { return BOARDS[(state && state.boardId) || 'classic']; }
  function isOwnable(s) {
    return s && (s.type === 'property' || s.type === 'transit' || s.type === 'utility');
  }
  function fixedPot(rules) {
    var n = parseInt(rules.freeParking, 10);
    return isNaN(n) ? 0 : n;
  }

  /* players: [{id, name, isBot, color?, token?}]
     options: rng function (v0.1 compat) or {rng, rules} / {rules}. */
  function createGame(players, options) {
    var opts = {};
    if (typeof options === 'function') opts.rng = options;
    else if (options) opts = options;
    var rng = opts.rng || Math.random;
    var rules = normalizeRules(opts.rules);
    var board = BOARDS[rules.board];
    var decks = makeDecks(board);
    return {
      version: 2,
      phase: 'lobby',           // lobby | playing | gameover
      turnPhase: 'order',       // order|roll|buy|auction|action|debt
      boardId: rules.board,
      rules: rules,
      players: players.map(function (p, i) {
        return {
          id: p.id, name: p.name, isBot: !!p.isBot,
          color: p.color || COLORS[i % COLORS.length],
          token: p.token || TOKENS[i % TOKENS.length],
          cash: rules.startingCash, pos: 0, inJail: false, jailTurns: 0,
          jailCards: [],        // deck names of held Get Out of Jail cards
          immunities: [],       // [{space, landings, grantorId}]
          futures: [],          // [{space, landings, grantorId}]
          bankrupt: false, connected: true
        };
      }),
      properties: {},           // spaceIndex -> {owner,houses,hotel,skyscraper,mortgaged}
      turn: 0, round: 1, turnCounter: 0,
      initialPlayerCount: players.length,
      dice: null, doublesCount: 0, extraRoll: false,
      orderRolls: {}, orderTieIds: null,
      pendingBuy: null, buyFromCard: false,
      auction: null, trade: null, debt: null,
      bankHouses: rules.totalHouses, bankHotels: rules.totalHotels,
      freeParkingPot: fixedPot(rules),
      forceTransitDouble: false, forceUtilityRoll: false,
      fortuneDeck: shuffled(decks.fortune, rng),
      civicDeck: shuffled(decks.civic, rng),
      lastCard: null, cardSeq: 0,
      winner: null, standings: null, endReason: null,
      rng: rng,                 // dropped by JSON broadcast; host-only
      log: []
    };
  }

  function log(state, msg) {
    state.log.push(msg);
    if (state.log.length > 120) state.log.splice(0, state.log.length - 120);
  }
  function playerById(state, id) {
    for (var i = 0; i < state.players.length; i++)
      if (state.players[i].id === id) return state.players[i];
    return null;
  }
  function current(state) { return state.players[state.turn]; }
  function activePlayers(state) {
    return state.players.filter(function (p) { return !p.bankrupt; });
  }
  function groupSpaces(state, group) { return groupIndexes(boardOf(state), group); }
  function ownsGroup(state, playerId, group) {
    var board = boardOf(state);
    return board.every(function (s, i) {
      return s.group !== group ||
        (state.properties[i] && state.properties[i].owner === playerId);
    });
  }
  function ownedBy(state, playerId) {
    return Object.keys(state.properties)
      .filter(function (i) { return state.properties[i].owner === playerId; })
      .map(Number).sort(function (a, b) { return a - b; });
  }
  function effLevel(state, pr) {
    if (!pr) return 0;
    if (pr.skyscraper) return state.rules.housesPerHotel + 1;
    if (pr.hotel) return state.rules.housesPerHotel;
    return pr.houses || 0;
  }
  function hasBuildings(pr) {
    return !!pr && ((pr.houses || 0) > 0 || pr.hotel || pr.skyscraper);
  }
  function groupHasBuildings(state, spaceIndex) {
    var s = boardOf(state)[spaceIndex];
    return groupSpaces(state, s.group).some(function (i) {
      return hasBuildings(state.properties[i]);
    });
  }
  function groupHasMortgage(state, spaceIndex) {
    var s = boardOf(state)[spaceIndex];
    return groupSpaces(state, s.group).some(function (i) {
      return state.properties[i] && state.properties[i].mortgaged;
    });
  }
  function netWorth(state, p) {
    var board = boardOf(state), w = p.cash;
    ownedBy(state, p.id).forEach(function (i) {
      var s = board[i], pr = state.properties[i];
      w += pr.mortgaged ? s.mortgage : s.price;
      if (s.houseCost) {
        w += (pr.houses || 0) * s.houseCost;
        if (pr.hotel) w += s.houseCost;       // hotelCost = houseCost (C#)
        if (pr.skyscraper) w += s.houseCost;
      }
    });
    return w;
  }
  function standings(state) {
    return activePlayers(state).slice()
      .map(function (p) { return { id: p.id, name: p.name, netWorth: netWorth(state, p) }; })
      .sort(function (a, b) { return b.netWorth - a.netWorth; });
  }

  /* Rent before immunity/future resolution. diceTotal for utilities. */
  function rentFor(state, spaceIndex, diceTotal) {
    var board = boardOf(state), s = board[spaceIndex], pr = state.properties[spaceIndex];
    if (!s || !pr || pr.mortgaged) return 0;
    if (s.type === 'transit') {
      var n = ownedBy(state, pr.owner).filter(function (i) {
        return board[i].type === 'transit';
      }).length;
      return s.rent[Math.min(n - 1, s.rent.length - 1)];
    }
    if (s.type === 'utility') {
      var u = ownedBy(state, pr.owner).filter(function (i) {
        return board[i].type === 'utility';
      }).length;
      var mult = u >= 3 ? 20 : (u >= 2 ? 10 : 4);   // Mega: all 3 = 20x
      return (diceTotal || 7) * mult;
    }
    var ladder = s.rent;
    if (pr.skyscraper && ladder.length > 6) return ladder[6];
    if (pr.hotel && ladder.length > 5) return ladder[5];
    if ((pr.houses || 0) > 0) return ladder[Math.min(pr.houses, ladder.length - 1)];
    return ownsGroup(state, pr.owner, s.group) ? ladder[0] * 2 : ladder[0];
  }

  function activeFutureOn(state, spaceIndex) {
    for (var i = 0; i < state.players.length; i++) {
      var p = state.players[i];
      for (var j = 0; j < p.futures.length; j++) {
        if (p.futures[j].space === spaceIndex && p.futures[j].landings > 0)
          return { holder: p, future: p.futures[j] };
      }
    }
    return null;
  }
  function immunitiesOn(state, spaceIndex) {
    var n = 0;
    state.players.forEach(function (p) {
      p.immunities.forEach(function (im) {
        if (im.space === spaceIndex && im.landings > 0) n++;
      });
    });
    return n;
  }
  function futureTradeValue(state, spaceIndex, landings) {
    var s = boardOf(state)[spaceIndex];
    if (!s || landings <= 0) return 0;
    return Math.min(Math.floor(rentFor(state, spaceIndex, 7) * landings * 0.5), s.price);
  }

  function propertyInfo(state, spaceIndex) {
    var board = boardOf(state), s = board[spaceIndex];
    if (!s) return null;
    var pr = state.properties[spaceIndex] || null;
    var owner = pr ? playerById(state, pr.owner) : null;
    var tier = '—';
    if (isOwnable(s)) {
      if (!pr) tier = 'Unowned';
      else if (pr.mortgaged) tier = 'Mortgaged';
      else if (pr.skyscraper) tier = 'Skyscraper';
      else if (pr.hotel) tier = 'Hotel';
      else if (pr.houses > 0) tier = pr.houses + ' house' + (pr.houses > 1 ? 's' : '');
      else tier = 'Base';
    }
    var fut = isOwnable(s) ? activeFutureOn(state, spaceIndex) : null;
    return {
      space: spaceIndex, name: s.name, type: s.type, group: s.group || null,
      price: s.price || null, mortgage: s.mortgage || null,
      unmortgageCost: s.mortgage ? unmortgageCost(state, spaceIndex) : null,
      houseCost: s.houseCost || null,
      ownerId: owner ? owner.id : null, ownerName: owner ? owner.name : null,
      tier: tier,
      rent: pr ? rentFor(state, spaceIndex, state.dice ? state.dice[0] + state.dice[1] : 7) : null,
      rentLadder: s.rent || null,
      immunities: isOwnable(s) ? immunitiesOn(state, spaceIndex) : 0,
      future: fut ? { holderName: fut.holder.name, landings: fut.future.landings } : null
    };
  }

  /* ---------------- Game start / roll for order ----------------------- */
  function dealPropertiesAtStart(state) {
    var mode = state.rules.dealProperties;
    if (mode === 'none') return;
    var perPlayer = mode === 'two' ? 2 : (mode === 'four' ? 4 : Infinity);
    var board = boardOf(state);
    var ownable = [];
    board.forEach(function (s, i) { if (isOwnable(s)) ownable.push(i); });
    var rng = state.rng || Math.random;
    ownable = shuffled(ownable, rng);
    var dealt = state.players.map(function () { return 0; });
    var cantAfford = state.players.map(function () { return false; });
    var idx = 0, progress = true;
    while (idx < ownable.length && progress) {
      progress = false;
      for (var i = 0; i < state.players.length && idx < ownable.length; i++) {
        if (dealt[i] >= perPlayer || cantAfford[i]) continue;
        var space = ownable[idx], s = board[space], p = state.players[i];
        if (p.cash - s.price >= 1) {   // dealt properties are paid for (PC rule)
          p.cash -= s.price;
          state.properties[space] = newProperty(p.id);
          dealt[i]++; idx++; progress = true;
          log(state, p.name + ' is dealt ' + s.name + ' for $' + s.price + '.');
        } else {
          cantAfford[i] = true;
        }
      }
    }
  }
  function newProperty(ownerId) {
    return { owner: ownerId, houses: 0, hotel: false, skyscraper: false, mortgaged: false };
  }

  function startGame(state) {
    if (state.players.length < 2) return { ok: false, error: 'Need at least 2 players' };
    if (state.phase !== 'lobby') return { ok: false, error: 'Already started' };
    state.phase = 'playing';
    dealPropertiesAtStart(state);
    if (checkAllOwned(state)) return { ok: true };
    state.turnPhase = 'order';
    state.orderRolls = {};
    log(state, 'Game started on the ' +
      (state.boardId === 'mega' ? 'Mega (52)' : 'Classic (40)') +
      ' board. Everyone roll for order!');
    return { ok: true };
  }

  function rollForOrder(state, playerId, forced) {
    if (state.phase !== 'playing' || state.turnPhase !== 'order')
      return { ok: false, error: 'Not rolling for order now' };
    var p = playerById(state, playerId);
    if (!p || p.bankrupt) return { ok: false, error: 'Unknown player' };
    if (state.orderTieIds && state.orderTieIds.indexOf(playerId) < 0)
      return { ok: false, error: 'Tie-break is between the tied players' };
    if (state.orderRolls[playerId]) return { ok: false, error: 'Already rolled' };
    var rng = state.rng || Math.random;
    var d = forced || [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)];
    state.orderRolls[playerId] = d;
    state.dice = d;
    log(state, p.name + ' rolls ' + d[0] + ' + ' + d[1] + ' = ' + (d[0] + d[1]) + ' for order.');
    var contenders = state.orderTieIds
      ? state.orderTieIds.map(function (id) { return playerById(state, id); })
      : activePlayers(state);
    if (!contenders.every(function (x) { return state.orderRolls[x.id]; }))
      return { ok: true };
    var best = Math.max.apply(null, contenders.map(function (x) {
      return state.orderRolls[x.id][0] + state.orderRolls[x.id][1];
    }));
    var tied = contenders.filter(function (x) {
      return state.orderRolls[x.id][0] + state.orderRolls[x.id][1] === best;
    });
    if (tied.length > 1) {
      state.orderTieIds = tied.map(function (x) { return x.id; });
      state.orderRolls = {};
      log(state, 'Tie at ' + best + ' between ' +
        tied.map(function (x) { return x.name; }).join(' and ') + ' — roll again!');
      return { ok: true };
    }
    state.turn = state.players.indexOf(tied[0]);
    state.orderTieIds = null;
    state.turnPhase = 'roll';
    state.dice = null;
    log(state, tied[0].name + ' goes first!');
    return { ok: true };
  }

  /* ---------------- Money / debt -------------------------------------- */
  function addToPot(state, amount) {
    if (state.rules.freeParking === 'taxes' && amount > 0)
      state.freeParkingPot += amount;
  }
  /* Charge p `amount` (creditorId null = bank). C# model: if p cannot
     cover it, nothing is deducted yet — p enters the debt phase, raises
     funds (mortgage/sell), then settles; or declares bankruptcy. */
  function charge(state, p, amount, creditorId, reason, feedPot) {
    if (amount <= 0) return true;
    if (p.cash >= amount) {
      p.cash -= amount;
      if (creditorId) {
        var c = playerById(state, creditorId);
        if (c) c.cash += amount;
      } else if (feedPot) addToPot(state, amount);
      log(state, p.name + ' pays $' + amount + (reason ? ' (' + reason + ')' : '') + '.');
      return true;
    }
    state.debt = {
      playerId: p.id, creditorId: creditorId || null, amount: amount,
      reason: reason || '', feedPot: !!feedPot, postDebtMove: null
    };
    state.turnPhase = 'debt';
    log(state, p.name + ' owes $' + amount + (reason ? ' (' + reason + ')' : '') +
      ' but has $' + p.cash + ' — mortgage, sell buildings, or declare bankruptcy.');
    return false;
  }
  function settleDebt(state, playerId) {
    if (state.turnPhase !== 'debt' || !state.debt || state.debt.playerId !== playerId)
      return { ok: false, error: 'No debt to settle' };
    var p = playerById(state, playerId), debt = state.debt;
    if (p.cash < debt.amount)
      return { ok: false, error: 'Still $' + (debt.amount - p.cash) + ' short' };
    p.cash -= debt.amount;
    if (debt.creditorId) {
      var c = playerById(state, debt.creditorId);
      if (c) c.cash += debt.amount;
    } else if (debt.feedPot) addToPot(state, debt.amount);
    log(state, p.name + ' pays the $' + debt.amount + ' debt and stays in the game.');
    state.debt = null;
    if (debt.postDebtMove !== null && debt.postDebtMove !== undefined) {
      // Forced jail bail finally paid: leave jail and move the rolled amount
      p.inJail = false; p.jailTurns = 0;
      state.turnPhase = 'action';
      moveForward(state, p, debt.postDebtMove);
      resolveLanding(state, p, debt.postDebtMove, 0, false);
    } else {
      state.turnPhase = 'action';
    }
    return { ok: true };
  }

  function endGameScored(state, reason) {
    var table = standings(state);
    state.phase = 'gameover';
    state.standings = table;
    state.endReason = reason;
    state.winner = table.length ? table[0].id : null;
    state.auction = null; state.trade = null; state.debt = null;
    if (table.length)
      log(state, 'Game over (' + reason + ')! ' + table[0].name +
        ' wins with net worth $' + table[0].netWorth + '.');
    return { ok: true };
  }
  function endGameByNetWorth(state) {
    if (state.phase !== 'playing') return { ok: false, error: 'Game not running' };
    return endGameScored(state, 'ended by host, scored on net worth');
  }
  function checkAllOwned(state) {
    if (state.rules.endCondition !== 'allOwned') return false;
    var board = boardOf(state);
    var all = board.every(function (s, i) {
      return !isOwnable(s) || !!state.properties[i];
    });
    if (all) { endGameScored(state, 'all properties owned'); return true; }
    return false;
  }

  function declareBankruptcy(state, playerId) {
    var p = playerById(state, playerId);
    if (!p || p.bankrupt) return { ok: false, error: 'Already out' };
    if (!state.debt || state.debt.playerId !== playerId)
      return { ok: false, error: 'Bankruptcy is declared from the debt phase' };
    var creditorId = state.debt.creditorId;
    var creditor = creditorId ? playerById(state, creditorId) : null;
    var board = boardOf(state);

    // Futures lapse: held by the bankrupt player, and on properties they
    // own (those change hands). Immunities held by them lapse too.
    var lapsed = 0;
    var owned = ownedBy(state, playerId);
    state.players.forEach(function (x) {
      var before = x.futures.length;
      x.futures = x.futures.filter(function (f) {
        return x.id !== playerId && owned.indexOf(f.space) < 0;
      });
      lapsed += before - x.futures.length;
    });
    p.immunities = [];
    p.futures = [];

    if (creditor) {
      creditor.cash += p.cash;
      owned.forEach(function (i) { state.properties[i].owner = creditorId; });
      creditor.jailCards = creditor.jailCards.concat(p.jailCards);
      log(state, p.name + ' is bankrupt to ' + creditor.name +
        ' — cash, deeds and jail cards transfer.');
    } else {
      owned.forEach(function (i) {
        var pr = state.properties[i];
        // Buildings return to the bank supply; deed resets unowned.
        if (pr.hotel) state.bankHotels++;
        state.bankHouses += pr.houses || 0;
        delete state.properties[i];
      });
      p.jailCards.forEach(function (deck) {
        (deck === 'civic' ? state.civicDeck : state.fortuneDeck)
          .push(makeJailCard(deck));
      });
      log(state, p.name + ' is bankrupt to the bank — deeds return unowned.');
    }
    if (lapsed > 0) log(state, '(' + lapsed + ' future(s) lapsed.)');
    p.cash = 0; p.bankrupt = true; p.inJail = false; p.jailCards = [];
    state.debt = null; state.pendingBuy = null; state.trade = null;

    if (state.rules.endCondition === 'firstBankruptcy' && activePlayers(state).length > 0) {
      endGameScored(state, 'first bankruptcy');
      return { ok: true };
    }
    var alive = activePlayers(state);
    if (alive.length === 1) {
      state.phase = 'gameover';
      state.winner = alive[0].id;
      state.standings = standings(state);
      state.endReason = 'last player standing';
      log(state, alive[0].name + ' is the last player standing and wins!');
      return { ok: true };
    }
    if (current(state).id === playerId) advanceTurn(state);
    else state.turnPhase = 'action';
    return { ok: true };
  }
  function makeJailCard(deck) {
    return {
      id: deck + '-jail-returned', deck: deck, effect: 'getOut',
      text: 'A friend in the clerk\'s office owes you one. Keep this Get Out of Jail card.'
    };
  }

  /* ---------------- Movement / landing -------------------------------- */
  function jailIndex(state) {
    var board = boardOf(state);
    for (var i = 0; i < board.length; i++) if (board[i].type === 'jail') return i;
    return 10;
  }
  function sendToJail(state, p) {
    p.pos = jailIndex(state); p.inJail = true; p.jailTurns = 0;
    state.extraRoll = false; state.doublesCount = 0;
    log(state, p.name + ' goes to Jail.');
  }
  function collectSalary(state, p, landedExactlyOnGo) {
    var amount = state.rules.goSalary;
    if (landedExactlyOnGo && state.rules.doubleForLandingOnGo) amount *= 2;
    if (amount > 0) {
      p.cash += amount;
      log(state, p.name + (landedExactlyOnGo ? ' lands on GO' : ' passes GO') +
        ' and collects $' + amount + '.');
    }
    return amount;
  }
  function moveForward(state, p, steps) {
    var n = boardOf(state).length;
    var raw = p.pos + steps;
    p.pos = ((raw % n) + n) % n;
    if (raw >= n) collectSalary(state, p, p.pos === 0);
  }

  function resolveLanding(state, p, diceTotal, cardDepth, fromCard) {
    var board = boardOf(state), s = board[p.pos];
    log(state, p.name + ' lands on ' + s.name + '.');
    if (isOwnable(s)) {
      var pr = state.properties[p.pos];
      if (!pr) {
        if (state.rules.declineRule === 'forcedAuction') {
          startAuction(state, p.pos, fromCard);
        } else if (p.cash >= s.price) {
          state.pendingBuy = p.pos;
          state.buyFromCard = !!fromCard;
          state.turnPhase = 'buy';
        } else {
          log(state, p.name + ' cannot afford ' + s.name + ' ($' + s.price + ').');
          state.turnPhase = 'action';
        }
        return;
      }
      if (pr.owner === p.id) {
        log(state, 'Own property — no rent.');
        state.turnPhase = 'action';
        return;
      }
      // Rent rights first (mortgaged property consumes nothing — C#).
      if (!pr.mortgaged) {
        var imm = null;
        p.immunities.forEach(function (im) {
          if (im.space === p.pos && im.landings > 0) imm = im;
        });
        if (imm) {
          imm.landings--;
          log(state, 'Rent immunity used on ' + s.name + ' — no rent (' +
            imm.landings + ' left). A future on it is not consumed.');
          if (imm.landings <= 0)
            p.immunities = p.immunities.filter(function (x) { return x !== imm; });
          state.turnPhase = 'action';
          return;
        }
      }
      if (pr.mortgaged) {
        log(state, s.name + ' is mortgaged — no rent.');
        state.turnPhase = 'action';
        return;
      }
      var rent, rng = state.rng || Math.random;
      if (s.type === 'utility' && state.forceUtilityRoll) {
        state.forceUtilityRoll = false;
        var fresh = (1 + Math.floor(rng() * 6)) + (1 + Math.floor(rng() * 6));
        rent = fresh * 10;
        log(state, 'Card: rolled ' + fresh + ' for utility rent ×10.');
      } else {
        rent = rentFor(state, p.pos, diceTotal);
        if (s.type === 'transit' && state.forceTransitDouble) {
          state.forceTransitDouble = false;
          rent *= 2;
          log(state, 'Card: pay twice the transit rent!');
        }
      }
      var fut = activeFutureOn(state, p.pos);
      var creditorId = pr.owner;
      if (fut) {
        fut.future.landings--;
        var left = fut.future.landings;
        if (left <= 0)
          fut.holder.futures = fut.holder.futures.filter(function (x) {
            return x !== fut.future;
          });
        if (fut.holder.id === p.id) {
          log(state, 'Your future on ' + s.name +
            ' collects this rent — nothing to pay (' + left + ' landing(s) left).');
          state.turnPhase = 'action';
          return;
        }
        creditorId = fut.holder.id;
        log(state, 'Future: rent on ' + s.name + ' goes to ' + fut.holder.name +
          ' (' + left + ' landing(s) left).');
      }
      if (rent > 0) {
        if (charge(state, p, rent, creditorId, 'rent for ' + s.name, false))
          state.turnPhase = 'action';
      } else state.turnPhase = 'action';
      return;
    }
    switch (s.type) {
      case 'tax': {
        var tax;
        if (s.taxKind === 'income') {
          if (state.rules.incomeTaxMode === 'percent') {
            var worth = p.cash + ownedBy(state, p.id).reduce(function (sum, i) {
              return sum + board[i].price;
            }, 0);
            tax = Math.floor(worth * state.rules.incomeTaxRate / 100);
          } else {
            tax = state.rules.incomeTaxAmount > 0 ? state.rules.incomeTaxAmount : s.amount;
          }
        } else {
          tax = state.rules.luxuryTaxAmount > 0 ? state.rules.luxuryTaxAmount : s.amount;
        }
        if (charge(state, p, tax, null, s.name, true)) state.turnPhase = 'action';
        return;
      }
      case 'fortune':
      case 'civic':
        if (cardDepth < 3) { drawCard(state, p, s.type, cardDepth + 1); return; }
        log(state, '(No more chained cards this turn.)');
        state.turnPhase = 'action';
        return;
      case 'gojail':
        sendToJail(state, p);
        state.turnPhase = 'action';
        return;
      case 'parking': {
        if (state.rules.freeParking === 'taxes') {
          if (state.freeParkingPot > 0) {
            log(state, 'Free Parking! ' + p.name + ' collects the $' +
              state.freeParkingPot + ' pot!');
            p.cash += state.freeParkingPot;
            state.freeParkingPot = 0;
          } else log(state, 'Free Parking pot is empty.');
        } else if (state.rules.freeParking !== 'zero') {
          log(state, 'Free Parking! ' + p.name + ' collects $' + state.freeParkingPot + '!');
          p.cash += state.freeParkingPot;
          state.freeParkingPot = fixedPot(state.rules);
        }
        state.turnPhase = 'action';
        return;
      }
      case 'auction': {
        var target = -1;
        for (var i = 0; i < board.length; i++) {
          if (isOwnable(board[i]) && !state.properties[i]) { target = i; break; }
        }
        if (target >= 0) {
          log(state, 'Auction space! ' + board[target].name + ' goes to auction.');
          startAuction(state, target, fromCard);
        } else {
          log(state, 'Auction space — everything is owned.');
          state.turnPhase = 'action';
        }
        return;
      }
      case 'birthday':
        p.cash += 100;
        log(state, 'Birthday Gift: ' + p.name + ' collects $100 from the bank.');
        state.turnPhase = 'action';
        return;
      case 'bus':
        // C# behavior: Bus Ticket space has no mechanic yet.
        log(state, 'Bus Ticket — no effect (matches the C# game; tickets not implemented).');
        state.turnPhase = 'action';
        return;
      default: // go, jail (just visiting)
        state.turnPhase = 'action';
    }
  }

  function drawCard(state, p, deckName, depth) {
    var deck = deckName === 'fortune' ? state.fortuneDeck : state.civicDeck;
    if (!deck.length) { state.turnPhase = 'action'; return; }
    var card = deck.shift();
    state.lastCard = {
      seq: ++state.cardSeq, deck: deckName, text: card.text, playerId: p.id
    };
    log(state, p.name + ' draws ' + (deckName === 'fortune' ? 'Fortune' : 'Civic Fund') +
      ': "' + card.text + '"');
    if (card.effect === 'getOut') {
      p.jailCards.push(deckName);   // held; returns to its deck when used
      state.turnPhase = 'action';
      return;
    }
    deck.push(card);                // cycles to the bottom (C#)
    var board = boardOf(state), n = board.length;
    var diceTotal = state.dice ? state.dice[0] + state.dice[1] : 7;
    switch (card.effect) {
      case 'cash':
        if (card.amount >= 0) { p.cash += card.amount; state.turnPhase = 'action'; }
        else if (charge(state, p, -card.amount, null, 'card', true))
          state.turnPhase = 'action';
        break;
      case 'moveTo': {
        var oldPos = p.pos;
        p.pos = ((card.target % n) + n) % n;
        if (p.pos < oldPos || (p.pos === 0 && oldPos !== 0))
          collectSalary(state, p, p.pos === 0);
        resolveLanding(state, p, diceTotal, depth, true);
        break;
      }
      case 'moveBack':
        p.pos = ((p.pos - card.amount) % n + n) % n;
        resolveLanding(state, p, diceTotal, depth, true);
        break;
      case 'nearest': {
        var found = -1;
        for (var step = 1; step <= n; step++) {
          var idx = (p.pos + step) % n;
          if (board[idx].type === card.targetType) { found = idx; break; }
        }
        if (found < 0) { state.turnPhase = 'action'; break; }
        if (card.targetType === 'transit') state.forceTransitDouble = true;
        if (card.targetType === 'utility') state.forceUtilityRoll = true;
        moveForward(state, p, (found - p.pos + n) % n);
        resolveLanding(state, p, diceTotal, depth, true);
        break;
      }
      case 'jail':
        sendToJail(state, p);
        state.turnPhase = 'action';
        break;
      case 'repairs': {
        var houses = 0, hotels = 0;
        ownedBy(state, p.id).forEach(function (i) {
          var pr = state.properties[i];
          houses += pr.houses || 0;
          if (pr.hotel || pr.skyscraper) hotels++;
        });
        var amount = houses * card.house + hotels * card.hotel;
        if (amount > 0) {
          log(state, 'Repairs: ' + houses + ' house(s), ' + hotels +
            ' hotel(s) = $' + amount + '.');
          if (charge(state, p, amount, null, 'repairs', true))
            state.turnPhase = 'action';
        } else {
          log(state, 'No buildings — no repair charges.');
          state.turnPhase = 'action';
        }
        break;
      }
      case 'payAll': {
        // Sequential (C#): if funds run out mid-way, debt is owed to the
        // first unpaid player for their share; later players go unpaid.
        var others = activePlayers(state).filter(function (o) { return o.id !== p.id; });
        var enteredDebt = false;
        for (var oi = 0; oi < others.length; oi++) {
          if (p.cash >= card.amount) {
            p.cash -= card.amount;
            others[oi].cash += card.amount;
          } else {
            state.debt = {
              playerId: p.id, creditorId: others[oi].id, amount: card.amount,
              reason: 'card payment', feedPot: false, postDebtMove: null
            };
            state.turnPhase = 'debt';
            log(state, p.name + ' cannot cover the card payment to ' + others[oi].name + '.');
            enteredDebt = true;
            break;
          }
        }
        if (!enteredDebt) {
          log(state, p.name + ' pays $' + card.amount + ' to each player.');
          state.turnPhase = 'action';
        }
        break;
      }
      case 'collectAll':
        activePlayers(state).forEach(function (o) {
          if (o.id === p.id) return;
          var amt = Math.min(card.amount, Math.max(o.cash, 0));
          o.cash -= amt;
          p.cash += amt;
        });
        log(state, p.name + ' collects up to $' + card.amount + ' from each player.');
        state.turnPhase = 'action';
        break;
      default:
        state.turnPhase = 'action';
    }
  }

  /* ---------------- Rolling / turns ----------------------------------- */
  function rollDice(state, playerId, forced) {
    var p = current(state);
    if (state.phase !== 'playing') return { ok: false, error: 'Game not running' };
    if (!p || p.id !== playerId) return { ok: false, error: 'Not your turn' };
    if (state.turnPhase !== 'roll') return { ok: false, error: 'Cannot roll now' };
    var rng = state.rng || Math.random;
    var d = forced || [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)];
    state.dice = d;
    var total = d[0] + d[1], doubles = d[0] === d[1];
    log(state, p.name + ' rolls ' + d[0] + ' + ' + d[1] + (doubles ? ' (doubles!)' : '') + '.');

    if (p.inJail) {
      if (doubles) {
        p.inJail = false; p.jailTurns = 0;
        state.extraRoll = false; state.doublesCount = 0;
        log(state, p.name + ' rolls doubles and leaves Jail (no extra turn).');
        state.turnPhase = 'action';
        moveForward(state, p, total);
        resolveLanding(state, p, total, 0, false);
      } else {
        p.jailTurns++;
        if (p.jailTurns >= state.rules.maxJailTurns) {
          var fee = state.rules.jailFee;
          if (p.cash >= fee) {
            if (fee > 0) { p.cash -= fee; addToPot(state, fee); }
            p.inJail = false; p.jailTurns = 0;
            log(state, p.name + ' must pay $' + fee + ' bail and moves ' + total + '.');
            state.turnPhase = 'action';
            moveForward(state, p, total);
            resolveLanding(state, p, total, 0, false);
          } else {
            state.debt = {
              playerId: p.id, creditorId: null, amount: fee,
              reason: 'forced jail bail', feedPot: true, postDebtMove: total
            };
            state.turnPhase = 'debt';
            log(state, p.name + ' must pay $' + fee + ' bail but has $' + p.cash + '.');
          }
        } else {
          log(state, p.name + ' stays in Jail (attempt ' + p.jailTurns +
            ' of ' + state.rules.maxJailTurns + ').');
          state.turnPhase = 'action';
        }
      }
      return { ok: true };
    }

    if (doubles) {
      state.doublesCount++;
      if (state.doublesCount >= 3) {
        log(state, p.name + ' rolled three doubles in a row!');
        sendToJail(state, p);
        state.turnPhase = 'action';
        return { ok: true };
      }
      state.extraRoll = true;
    } else {
      state.doublesCount = 0;
      state.extraRoll = false;
    }
    state.turnPhase = 'action';
    moveForward(state, p, total);
    resolveLanding(state, p, total, 0, false);
    return { ok: true };
  }

  function payJail(state, playerId) {
    var p = current(state);
    if (!p || p.id !== playerId || !p.inJail || state.turnPhase !== 'roll')
      return { ok: false, error: 'Cannot pay out of jail now' };
    var fee = state.rules.jailFee;
    if (p.cash < fee) return { ok: false, error: 'Not enough cash' };
    p.cash -= fee; addToPot(state, fee);
    p.inJail = false; p.jailTurns = 0;
    log(state, p.name + ' pays $' + fee + ' bail. Roll the dice.');
    return { ok: true };
  }
  function useJailCard(state, playerId) {
    var p = current(state);
    if (!p || p.id !== playerId || !p.inJail || state.turnPhase !== 'roll')
      return { ok: false, error: 'Cannot use a jail card now' };
    if (!p.jailCards.length) return { ok: false, error: 'No get-out card' };
    var deck = p.jailCards.shift();
    (deck === 'civic' ? state.civicDeck : state.fortuneDeck).push(makeJailCard(deck));
    p.inJail = false; p.jailTurns = 0;
    log(state, p.name + ' uses a Get Out of Jail card. Roll the dice.');
    return { ok: true };
  }

  function advanceTurn(state) {
    state.doublesCount = 0;
    state.extraRoll = false;
    state.dice = null;
    state.turnCounter++;
    if (state.rules.turnLimit > 0 &&
        state.turnCounter >= state.rules.turnLimit * state.initialPlayerCount &&
        activePlayers(state).length > 0) {
      endGameScored(state, 'turn limit reached');
      return;
    }
    var prev = state.turn;
    do { state.turn = (state.turn + 1) % state.players.length; }
    while (state.players[state.turn].bankrupt);
    if (state.turn <= prev) state.round++;
    state.turnPhase = 'roll';
    log(state, current(state).name + "'s turn (round " + state.round + ').');
  }
  function endTurn(state, playerId) {
    var p = current(state);
    if (!p || p.id !== playerId) return { ok: false, error: 'Not your turn' };
    if (state.turnPhase === 'buy') return { ok: false, error: 'Buy or pass first' };
    if (state.turnPhase === 'auction') return { ok: false, error: 'Auction in progress' };
    if (state.turnPhase === 'debt') return { ok: false, error: 'Settle your debt first' };
    if (state.turnPhase === 'order') return { ok: false, error: 'Roll for order first' };
    if (state.turnPhase === 'roll') return { ok: false, error: 'Roll first' };
    if (state.trade) return { ok: false, error: 'Trade proposal still pending' };
    if (state.extraRoll && !p.inJail && !p.bankrupt) {
      state.extraRoll = false;
      state.turnPhase = 'roll';
      log(state, p.name + ' rolled doubles and goes again.');
      return { ok: true };
    }
    advanceTurn(state);
    return { ok: true };
  }

  /* ---------------- Buying / auctions --------------------------------- */
  function buyProperty(state, playerId) {
    var p = current(state);
    if (state.turnPhase !== 'buy' || !p || p.id !== playerId)
      return { ok: false, error: 'Nothing to buy' };
    var s = boardOf(state)[state.pendingBuy];
    if (p.cash < s.price) return { ok: false, error: 'Not enough cash' };
    p.cash -= s.price;
    state.properties[state.pendingBuy] = newProperty(p.id);
    log(state, p.name + ' buys ' + s.name + ' for $' + s.price + '.');
    state.pendingBuy = null;
    state.turnPhase = 'action';
    checkAllOwned(state);
    return { ok: true };
  }
  function passProperty(state, playerId) {
    var p = current(state);
    if (state.turnPhase !== 'buy' || !p || p.id !== playerId)
      return { ok: false, error: 'Nothing to pass on' };
    var space = state.pendingBuy;
    log(state, p.name + ' passes on ' + boardOf(state)[space].name + '.');
    state.pendingBuy = null;
    if (state.rules.declineRule === 'familyStyle') {
      log(state, '(' + boardOf(state)[space].name + ' stays unowned — family style.)');
      state.turnPhase = 'action';
    } else {
      startAuction(state, space, state.buyFromCard);
    }
    return { ok: true };
  }

  function startAuction(state, spaceIndex, fromCard) {
    var order = [];
    for (var i = 1; i <= state.players.length; i++) {
      var cand = state.players[(state.turn + i) % state.players.length];
      if (!cand.bankrupt) order.push(cand.id);   // lander bids last (C#)
    }
    state.auction = {
      space: spaceIndex, highBid: 0, highBidder: null,
      order: order, idx: 0, passed: [], fromCard: !!fromCard
    };
    state.turnPhase = 'auction';
    log(state, 'AUCTION: ' + boardOf(state)[spaceIndex].name +
      ' (list $' + boardOf(state)[spaceIndex].price + '). Opening bid $10.');
    advanceAuction(state);
  }
  function auctionBidder(state) {
    if (!state.auction || !state.auction.order.length) return null;
    return playerById(state, state.auction.order[state.auction.idx % state.auction.order.length]);
  }
  function auctionFinished(state) {
    var a = state.auction;
    var contenders = a.order.filter(function (id) { return a.passed.indexOf(id) < 0; });
    if (!a.highBidder) return contenders.length === 0;
    return contenders.length === 1 && contenders[0] === a.highBidder;
  }
  function advanceAuction(state) {
    var a = state.auction;
    if (!a) return;
    if (auctionFinished(state)) { completeAuction(state); return; }
    for (var tries = 0; tries < a.order.length; tries++) {
      var cand = auctionBidder(state);
      if (cand && a.passed.indexOf(cand.id) < 0 && cand.id !== a.highBidder) break;
      a.idx++;
    }
  }
  function auctionBid(state, playerId) {
    var a = state.auction, bidder = auctionBidder(state);
    if (!a || state.turnPhase !== 'auction' || !bidder || bidder.id !== playerId)
      return { ok: false, error: 'Not your bid' };
    var bid = a.highBid + 10;
    if (bidder.cash < bid) {
      log(state, bidder.name + ' cannot cover $' + bid + ' and drops out.');
      return auctionPass(state, playerId);
    }
    a.highBid = bid;
    a.highBidder = bidder.id;
    a.idx++;
    log(state, bidder.name + ' bids $' + bid + ' on ' +
      boardOf(state)[a.space].name + '.');
    advanceAuction(state);
    return { ok: true };
  }
  function auctionPass(state, playerId) {
    var a = state.auction, bidder = auctionBidder(state);
    if (!a || state.turnPhase !== 'auction' || !bidder || bidder.id !== playerId)
      return { ok: false, error: 'Not your bid' };
    a.passed.push(bidder.id);
    a.idx++;
    log(state, bidder.name + ' passes on the auction.');
    advanceAuction(state);
    return { ok: true };
  }
  function completeAuction(state) {
    var a = state.auction;
    var s = boardOf(state)[a.space];
    if (a.highBidder) {
      var winner = playerById(state, a.highBidder);
      winner.cash -= a.highBid;
      state.properties[a.space] = newProperty(winner.id);
      log(state, winner.name + ' wins ' + s.name + ' at auction for $' + a.highBid + '!');
    } else {
      log(state, 'No bids — ' + s.name + ' stays unowned.');
    }
    state.auction = null;
    state.turnPhase = 'action';
    checkAllOwned(state);
  }

  /* ---------------- Manage: build / sell / mortgage ------------------- */
  function buildCost(state, spaceIndex) {
    return boardOf(state)[spaceIndex].houseCost; // hotel/skyscraper = houseCost (C#)
  }
  function canBuild(state, playerId, spaceIndex) {
    var s = boardOf(state)[spaceIndex], pr = state.properties[spaceIndex],
        p = playerById(state, playerId);
    if (!s || s.type !== 'property' || !pr || pr.owner !== playerId || !p)
      return 'Not your property';
    if (p.bankrupt) return 'Bankrupt';
    if (!ownsGroup(state, playerId, s.group)) return 'Need the full color group';
    if (groupHasMortgage(state, spaceIndex)) return 'Unmortgage the group first';
    if (pr.skyscraper) return 'Already has a skyscraper';
    if (pr.hotel && s.rent.length <= 6) return 'Already has a hotel';
    if (state.rules.evenBuild) {
      var levels = groupSpaces(state, s.group).map(function (i) {
        return effLevel(state, state.properties[i]);
      });
      if (effLevel(state, pr) !== Math.min.apply(null, levels))
        return 'Build evenly across the group';
    }
    if (!pr.hotel && (pr.houses || 0) >= state.rules.housesPerHotel) {
      if (state.bankHotels <= 0) return 'The bank is out of hotels';
    } else if (!pr.hotel && state.bankHouses <= 0) {
      return 'The bank is out of houses';
    }
    if (p.cash < s.houseCost) return 'Not enough cash';
    return null;
  }
  function buildHouse(state, playerId, spaceIndex) {
    var err = canBuild(state, playerId, spaceIndex);
    if (err) return { ok: false, error: err };
    var s = boardOf(state)[spaceIndex], pr = state.properties[spaceIndex],
        p = playerById(state, playerId);
    p.cash -= s.houseCost;
    if (pr.hotel) {
      pr.skyscraper = true;
      log(state, p.name + ' builds a skyscraper on ' + s.name + ' for $' + s.houseCost + '.');
    } else if ((pr.houses || 0) >= state.rules.housesPerHotel) {
      pr.houses = 0;
      pr.hotel = true;
      state.bankHotels--;
      state.bankHouses += state.rules.housesPerHotel;
      log(state, p.name + ' builds a hotel on ' + s.name + ' for $' + s.houseCost + '.');
    } else {
      pr.houses = (pr.houses || 0) + 1;
      state.bankHouses--;
      log(state, p.name + ' builds a house on ' + s.name + ' for $' + s.houseCost +
        ' (' + pr.houses + ' now).');
    }
    return { ok: true };
  }
  function sellHouse(state, playerId, spaceIndex) {
    var s = boardOf(state)[spaceIndex], pr = state.properties[spaceIndex],
        p = playerById(state, playerId);
    if (!s || !pr || pr.owner !== playerId || !hasBuildings(pr))
      return { ok: false, error: 'No buildings to sell' };
    if (state.rules.evenBuild) {
      var levels = groupSpaces(state, s.group).map(function (i) {
        return effLevel(state, state.properties[i]);
      });
      if (effLevel(state, pr) !== Math.max.apply(null, levels))
        return { ok: false, error: 'Sell evenly across the group' };
    }
    var refund = Math.floor(s.houseCost / 2);
    if (pr.skyscraper) {
      pr.skyscraper = false;
      log(state, p.name + ' sells the skyscraper on ' + s.name + ' for $' + refund + '.');
    } else if (pr.hotel) {
      pr.hotel = false;
      pr.houses = state.rules.housesPerHotel - 1;
      state.bankHotels++;
      log(state, p.name + ' sells the hotel on ' + s.name + ' for $' + refund + '.');
    } else {
      pr.houses--;
      state.bankHouses++;
      log(state, p.name + ' sells a house on ' + s.name + ' for $' + refund +
        ' (' + pr.houses + ' left).');
    }
    p.cash += refund;
    return { ok: true };
  }
  function mortgage(state, playerId, spaceIndex) {
    var s = boardOf(state)[spaceIndex], pr = state.properties[spaceIndex],
        p = playerById(state, playerId);
    if (!s || !pr || pr.owner !== playerId || pr.mortgaged)
      return { ok: false, error: 'Cannot mortgage that' };
    if (groupHasBuildings(state, spaceIndex))
      return { ok: false, error: 'Sell all buildings in the group first' };
    if (immunitiesOn(state, spaceIndex) > 0)
      return { ok: false, error: 'Active rent immunity on it — cannot mortgage yet' };
    if (activeFutureOn(state, spaceIndex))
      return { ok: false, error: 'Active future on it — cannot mortgage yet' };
    pr.mortgaged = true;
    p.cash += s.mortgage;
    log(state, p.name + ' mortgages ' + s.name + ' for $' + s.mortgage + '.');
    return { ok: true };
  }
  function unmortgageCost(state, spaceIndex) {
    var s = boardOf(state)[spaceIndex];
    return s.mortgage + Math.ceil(s.mortgage * state.rules.mortgageInterest / 100);
  }
  function unmortgage(state, playerId, spaceIndex) {
    var s = boardOf(state)[spaceIndex], pr = state.properties[spaceIndex],
        p = playerById(state, playerId);
    if (!s || !pr || pr.owner !== playerId || !pr.mortgaged)
      return { ok: false, error: 'Not mortgaged' };
    var cost = unmortgageCost(state, spaceIndex);
    if (p.cash < cost) return { ok: false, error: 'Not enough cash' };
    p.cash -= cost;
    addToPot(state, cost);
    pr.mortgaged = false;
    log(state, p.name + ' unmortgages ' + s.name + ' for $' + cost + '.');
    return { ok: true };
  }

  /* ---------------- Trading ------------------------------------------- */
  function tradeableProps(state, playerId) {
    return ownedBy(state, playerId).filter(function (i) {
      var pr = state.properties[i];
      return !pr.mortgaged && !groupHasBuildings(state, i);
    });
  }
  function normalizeTradeSide(side) {
    side = side || {};
    function spaceOrNull(v) {
      v = parseInt(v, 10);
      return isNaN(v) ? null : v;
    }
    return {
      cash: Math.max(0, parseInt(side.cash, 10) || 0),
      space: spaceOrNull(side.space),
      card: !!side.card,
      immunitySpace: spaceOrNull(side.immunitySpace),
      immunityLandings: clampInt(side.immunityLandings, 0, 99, 0),
      futureSpace: spaceOrNull(side.futureSpace),
      futureLandings: clampInt(side.futureLandings, 0, 99, 0)
    };
  }
  function tradeIsEmpty(offer, request) {
    return !offer.cash && offer.space === null && !offer.card &&
      !(offer.immunitySpace !== null && offer.immunityLandings > 0) &&
      !(offer.futureSpace !== null && offer.futureLandings > 0) &&
      !request.cash && request.space === null && !request.card;
  }
  function validateTrade(state, proposer, partner, offer, request) {
    var board = boardOf(state);
    if (offer.cash > proposer.cash) return 'You do not have that much cash';
    if (request.cash > partner.cash) return partner.name + ' does not have that much cash';
    if (offer.space !== null &&
        tradeableProps(state, proposer.id).indexOf(offer.space) < 0)
      return board[offer.space] ? board[offer.space].name +
        ' cannot be traded (mortgaged or group has buildings)' : 'Invalid property';
    if (request.space !== null &&
        tradeableProps(state, partner.id).indexOf(request.space) < 0)
      return board[request.space] ? board[request.space].name +
        ' cannot be traded (mortgaged or group has buildings)' : 'Invalid property';
    if (offer.card && !proposer.jailCards.length) return 'You have no jail card';
    if (request.card && !partner.jailCards.length)
      return partner.name + ' has no jail card';
    if (offer.immunitySpace !== null && offer.immunityLandings > 0) {
      if (!state.rules.tradeImmunity) return 'Trade immunity is off in house rules';
      var ipr = state.properties[offer.immunitySpace];
      if (!ipr || ipr.owner !== proposer.id)
        return 'Immunity must be on your own property';
      if (immunitiesOn(state, offer.immunitySpace) >= 3)
        return 'That property already has 3 active immunities';
    }
    if (offer.futureSpace !== null && offer.futureLandings > 0) {
      if (!state.rules.tradeFutures) return 'Trade futures are off in house rules';
      var fpr = state.properties[offer.futureSpace];
      if (!fpr || fpr.owner !== proposer.id)
        return 'Future must be on your own property';
      if (fpr.mortgaged) return 'Future cannot be on a mortgaged property';
      if (activeFutureOn(state, offer.futureSpace))
        return 'That property already has an active future';
    }
    if (tradeIsEmpty(offer, request)) return 'Empty trade';
    return null;
  }
  function tradeSummary(state, trade) {
    var board = boardOf(state);
    var proposer = playerById(state, trade.proposerId);
    var partner = playerById(state, trade.partnerId);
    var o = trade.offer, r = trade.request, lines = [];
    lines.push(proposer.name + ' gives ' + partner.name + ':');
    if (o.cash) lines.push('  $' + o.cash);
    if (o.space !== null) lines.push('  ' + board[o.space].name);
    if (o.card) lines.push('  Get Out of Jail card');
    if (o.immunitySpace !== null && o.immunityLandings > 0)
      lines.push('  Rent immunity on ' + board[o.immunitySpace].name +
        ' for ' + o.immunityLandings + ' landing(s)');
    if (o.futureSpace !== null && o.futureLandings > 0)
      lines.push('  Future on ' + board[o.futureSpace].name + ': ' + partner.name +
        ' collects its rent for ' + o.futureLandings + ' landing(s)');
    lines.push(partner.name + ' gives ' + proposer.name + ':');
    if (r.cash) lines.push('  $' + r.cash);
    if (r.space !== null) lines.push('  ' + board[r.space].name);
    if (r.card) lines.push('  Get Out of Jail card');
    return lines;
  }
  /* CPU partner valuation (C#): receives vs gives; jail card $50,
     immunity $5/landing, future = rent x landings x 0.5 capped at price. */
  function cpuTradeAccepts(state, trade) {
    var board = boardOf(state), o = trade.offer, r = trade.request;
    var receives = o.cash +
      (o.space !== null ? board[o.space].price : 0) +
      (o.card ? 50 : 0) +
      (o.immunitySpace !== null ? o.immunityLandings * 5 : 0) +
      (o.futureSpace !== null ? futureTradeValue(state, o.futureSpace, o.futureLandings) : 0);
    var gives = r.cash +
      (r.space !== null ? board[r.space].price : 0) +
      (r.card ? 50 : 0);
    return receives >= gives && (receives + gives) > 0;
  }
  function executeTrade(state, trade) {
    var board = boardOf(state);
    var proposer = playerById(state, trade.proposerId);
    var partner = playerById(state, trade.partnerId);
    var o = trade.offer, r = trade.request;
    var offerCash = Math.min(o.cash, proposer.cash);
    var requestCash = Math.min(r.cash, partner.cash);
    proposer.cash -= offerCash; partner.cash += offerCash;
    partner.cash -= requestCash; proposer.cash += requestCash;
    function transfer(space, from, to) {
      if (space === null) return;
      var pr = state.properties[space];
      if (!pr || pr.owner !== from.id) return;
      pr.owner = to.id;
      // A future does not survive its property being traded (C# v2.1).
      var removed = 0;
      state.players.forEach(function (x) {
        var before = x.futures.length;
        x.futures = x.futures.filter(function (f) { return f.space !== space; });
        removed += before - x.futures.length;
      });
      if (removed > 0)
        log(state, '(The future on ' + board[space].name + ' lapsed — property traded.)');
    }
    transfer(o.space, proposer, partner);
    transfer(r.space, partner, proposer);
    if (o.card && proposer.jailCards.length)
      partner.jailCards.push(proposer.jailCards.shift());
    if (r.card && partner.jailCards.length)
      proposer.jailCards.push(partner.jailCards.shift());
    // Rights grant AFTER transfers (C#): a right on a property traded away
    // in this same deal cannot grant.
    if (state.rules.tradeImmunity && o.immunitySpace !== null &&
        o.immunityLandings > 0) {
      var ipr = state.properties[o.immunitySpace];
      if (ipr && ipr.owner === proposer.id &&
          immunitiesOn(state, o.immunitySpace) < 3) {
        partner.immunities.push({
          space: o.immunitySpace,
          landings: Math.min(99, o.immunityLandings),
          grantorId: proposer.id
        });
        log(state, partner.name + ' gains rent immunity on ' +
          board[o.immunitySpace].name + ' for ' + o.immunityLandings + ' landing(s).');
      }
    }
    if (state.rules.tradeFutures && o.futureSpace !== null && o.futureLandings > 0) {
      var fpr = state.properties[o.futureSpace];
      if (fpr && fpr.owner === proposer.id && !fpr.mortgaged &&
          !activeFutureOn(state, o.futureSpace)) {
        partner.futures.push({
          space: o.futureSpace, landings: o.futureLandings, grantorId: proposer.id
        });
        log(state, 'Future granted: ' + partner.name + ' collects the rent on ' +
          board[o.futureSpace].name + ' for the next ' + o.futureLandings + ' landing(s).');
      }
    }
    log(state, proposer.name + ' and ' + partner.name + ' complete a trade.');
  }
  function proposeTrade(state, playerId, args) {
    var proposer = current(state);
    if (!proposer || proposer.id !== playerId)
      return { ok: false, error: 'Only the current player can propose a trade' };
    if (state.turnPhase !== 'action')
      return { ok: false, error: 'Trades happen after your roll, before ending your turn' };
    if (state.trade) return { ok: false, error: 'A trade is already pending' };
    var partner = playerById(state, args && args.partnerId);
    if (!partner || partner.id === playerId || partner.bankrupt)
      return { ok: false, error: 'Pick a valid trade partner' };
    var offer = normalizeTradeSide(args.offer);
    var request = normalizeTradeSide(args.request);
    var err = validateTrade(state, proposer, partner, offer, request);
    if (err) return { ok: false, error: err };
    var trade = { proposerId: playerId, partnerId: partner.id, offer: offer, request: request };
    if (partner.isBot) {
      if (cpuTradeAccepts(state, trade)) {
        executeTrade(state, trade);
        log(state, partner.name + ' (CPU) accepted the trade.');
        return { ok: true, accepted: true };
      }
      log(state, partner.name + ' (CPU) declined the trade (not worth it).');
      return { ok: true, accepted: false };
    }
    state.trade = trade;
    log(state, proposer.name + ' proposes a trade to ' + partner.name + '.');
    tradeSummary(state, trade).forEach(function (line) { log(state, line); });
    return { ok: true, pending: true };
  }
  function respondTrade(state, playerId, accept) {
    if (!state.trade) return { ok: false, error: 'No pending trade' };
    if (state.trade.partnerId !== playerId)
      return { ok: false, error: 'Only the trade partner can respond' };
    var trade = state.trade;
    state.trade = null;
    var partner = playerById(state, playerId);
    if (accept) {
      // Re-validate: state may have moved while the offer sat pending.
      var proposer = playerById(state, trade.proposerId);
      var err = validateTrade(state, proposer, partner, trade.offer, trade.request);
      if (err) {
        log(state, 'Trade fell through: ' + err + '.');
        return { ok: false, error: err };
      }
      executeTrade(state, trade);
      log(state, partner.name + ' accepted the trade.');
      return { ok: true, accepted: true };
    }
    log(state, partner.name + ' declined the trade.');
    return { ok: true, accepted: false };
  }
  function cancelTrade(state, playerId) {
    if (!state.trade || state.trade.proposerId !== playerId)
      return { ok: false, error: 'No trade of yours to cancel' };
    state.trade = null;
    log(state, playerById(state, playerId).name + ' cancels the trade proposal.');
    return { ok: true };
  }

  /* ---------------- CPU (C# heuristics) ------------------------------- */
  function cpuReserve(state) {
    var board = boardOf(state), unowned = 0;
    board.forEach(function (s, i) {
      if (isOwnable(s) && !state.properties[i]) unowned++;
    });
    return unowned > 10 ? 200 : 100;
  }
  function cpuAuctionBids(state, bidderId) {
    var a = state.auction;
    if (!a) return false;
    var board = boardOf(state), s = board[a.space];
    var bidder = playerById(state, bidderId);
    var completes = s.type === 'property' && groupSpaces(state, s.group)
      .filter(function (i) { return i !== a.space; })
      .every(function (i) {
        return state.properties[i] && state.properties[i].owner === bidderId;
      });
    var limit;
    if (completes) limit = s.price;
    else if (bidder.cash > s.price * 2) limit = Math.floor(s.price * 9 / 10);
    else limit = Math.floor(s.price * 7 / 10);
    var next = a.highBid + 10;
    return next <= limit && next <= bidder.cash;
  }
  function cpuTryBuild(state, p) {
    var board = boardOf(state);
    var candidates = ownedBy(state, p.id).filter(function (i) {
      var s = board[i], pr = state.properties[i];
      return s.type === 'property' && !pr.hotel && !pr.skyscraper &&
        ownsGroup(state, p.id, s.group) && !groupHasMortgage(state, i);
    }).sort(function (a, b) { return board[a].houseCost - board[b].houseCost; });
    for (var k = 0; k < candidates.length; k++) {
      var i = candidates[k];
      if (p.cash - board[i].houseCost < 150) continue;
      if (buildHouse(state, p.id, i).ok) return true;
    }
    return false;
  }
  function cpuFundRaise(state, p) {
    if (p.cash >= state.debt.amount) return settleDebt(state, p.id);
    var board = boardOf(state);
    var withBuildings = ownedBy(state, p.id)
      .filter(function (i) { return hasBuildings(state.properties[i]); })
      .sort(function (a, b) { return board[b].houseCost - board[a].houseCost; });
    for (var k = 0; k < withBuildings.length; k++)
      if (sellHouse(state, p.id, withBuildings[k]).ok) return { ok: true };
    var mortgageable = ownedBy(state, p.id)
      .filter(function (i) {
        return !state.properties[i].mortgaged && !groupHasBuildings(state, i);
      })
      .sort(function (a, b) { return board[a].price - board[b].price; });
    for (var m = 0; m < mortgageable.length; m++)
      if (mortgage(state, p.id, mortgageable[m]).ok) return { ok: true };
    return declareBankruptcy(state, p.id);
  }
  /* Who should act next, if it's a CPU? Returns playerId or null. */
  function cpuActor(state) {
    if (!state || state.phase !== 'playing') return null;
    if (state.turnPhase === 'order') {
      var contenders = state.orderTieIds
        ? state.orderTieIds.map(function (id) { return playerById(state, id); })
        : activePlayers(state);
      for (var i = 0; i < contenders.length; i++)
        if (contenders[i].isBot && !state.orderRolls[contenders[i].id])
          return contenders[i].id;
      return null;
    }
    if (state.turnPhase === 'auction') {
      var bidder = auctionBidder(state);
      return bidder && bidder.isBot ? bidder.id : null;
    }
    var cur = current(state);
    return cur && cur.isBot && !cur.bankrupt ? cur.id : null;
  }
  /* One CPU step, driving the same intents a human uses. CPUs never
     initiate trades (C#). Returns true if a step was taken. */
  function cpuStep(state) {
    var actorId = cpuActor(state);
    if (!actorId) return false;
    var p = playerById(state, actorId);
    var board = boardOf(state);
    if (state.turnPhase === 'order') { rollForOrder(state, actorId); return true; }
    if (state.turnPhase === 'auction') {
      if (cpuAuctionBids(state, actorId)) auctionBid(state, actorId);
      else auctionPass(state, actorId);
      return true;
    }
    if (state.turnPhase === 'debt') { cpuFundRaise(state, p); return true; }
    if (state.turnPhase === 'buy') {
      var s = board[state.pendingBuy];
      var completes = s.type === 'property' && groupSpaces(state, s.group)
        .filter(function (i) { return i !== state.pendingBuy; })
        .every(function (i) {
          return state.properties[i] && state.properties[i].owner === p.id;
        });
      var afford = p.cash - s.price >= cpuReserve(state);
      if (afford || (completes && p.cash >= s.price)) buyProperty(state, p.id);
      else passProperty(state, p.id);
      return true;
    }
    if (state.turnPhase === 'roll') {
      if (p.inJail) {
        if (p.jailCards.length && p.jailTurns >= state.rules.maxJailTurns - 1)
          useJailCard(state, p.id);
        else if (p.cash > 3 * state.rules.jailFee) payJail(state, p.id);
        else rollDice(state, p.id);
      } else rollDice(state, p.id);
      return true;
    }
    if (state.turnPhase === 'action') {
      if (!cpuTryBuild(state, p)) endTurn(state, p.id);
      return true;
    }
    return false;
  }

  /* ---------------- Intent entry point -------------------------------- */
  function applyIntent(state, playerId, action, args) {
    args = args || {};
    switch (action) {
      case 'rollOrder': return rollForOrder(state, playerId, args.forced);
      case 'roll': return rollDice(state, playerId, args.forced);
      case 'buy': return buyProperty(state, playerId);
      case 'pass': return passProperty(state, playerId);
      case 'auctionBid': return auctionBid(state, playerId);
      case 'auctionPass': return auctionPass(state, playerId);
      case 'endTurn': return endTurn(state, playerId);
      case 'build': return buildHouse(state, playerId, args.space);
      case 'sellHouse': return sellHouse(state, playerId, args.space);
      case 'mortgage': return mortgage(state, playerId, args.space);
      case 'unmortgage': return unmortgage(state, playerId, args.space);
      case 'payJail': return payJail(state, playerId);
      case 'useJailCard': return useJailCard(state, playerId);
      case 'proposeTrade': return proposeTrade(state, playerId, args);
      case 'acceptTrade': return respondTrade(state, playerId, true);
      case 'declineTrade': return respondTrade(state, playerId, false);
      case 'cancelTrade': return cancelTrade(state, playerId);
      case 'settleDebt': return settleDebt(state, playerId);
      case 'bankrupt': return declareBankruptcy(state, playerId);
      default: return { ok: false, error: 'Unknown action: ' + action };
    }
  }

  return {
    BOARDS: BOARDS, BOARD: BOARDS.classic, GROUP_COLORS: GROUP_COLORS,
    COLORS: COLORS, TOKENS: TOKENS,
    DEFAULT_RULES: DEFAULT_RULES, normalizeRules: normalizeRules,
    createGame: createGame, startGame: startGame,
    applyIntent: applyIntent, rollForOrder: rollForOrder, rollDice: rollDice,
    buyProperty: buyProperty, passProperty: passProperty, endTurn: endTurn,
    auctionBid: auctionBid, auctionPass: auctionPass, auctionBidder: auctionBidder,
    buildHouse: buildHouse, sellHouse: sellHouse, canBuild: canBuild,
    mortgage: mortgage, unmortgage: unmortgage, unmortgageCost: unmortgageCost,
    payJail: payJail, useJailCard: useJailCard,
    proposeTrade: proposeTrade, respondTrade: respondTrade, cancelTrade: cancelTrade,
    tradeableProps: tradeableProps, tradeSummary: tradeSummary,
    cpuTradeAccepts: cpuTradeAccepts, cpuAuctionBids: cpuAuctionBids,
    cpuActor: cpuActor, cpuStep: cpuStep, cpuReserve: cpuReserve,
    settleDebt: settleDebt, declareBankruptcy: declareBankruptcy,
    endGameByNetWorth: endGameByNetWorth,
    rentFor: rentFor, ownsGroup: ownsGroup, ownedBy: ownedBy,
    netWorth: netWorth, standings: standings, propertyInfo: propertyInfo,
    playerById: playerById, current: current, boardOf: boardOf,
    activeFutureOn: activeFutureOn, immunitiesOn: immunitiesOn,
    futureTradeValue: futureTradeValue, effLevel: effLevel,
    hasBuildings: hasBuildings
  };
});
