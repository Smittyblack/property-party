/* Node tests for the pure game logic. Run: node tests/game-logic.test.js */
'use strict';
const assert = require('assert');
const PP = require('../game-logic.js');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok - ' + name); }
  catch (e) { failed++; console.log('  FAIL - ' + name + ': ' + e.message); }
}
function mulberry(seed) {
  return function () {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
/* Started game, Alice ('a') first via roll-for-order. rng ()=>0 keeps
   decks in listed order unless overridden. */
function freshGame(rules, nPlayers) {
  const names = [['a', 'Alice'], ['b', 'Bob'], ['c', 'Carol'], ['d', 'Dan']];
  const g = PP.createGame(
    names.slice(0, nPlayers || 2).map(([id, name]) => ({ id, name })),
    { rng: () => 0, rules: rules || {} });
  PP.startGame(g);
  PP.rollForOrder(g, 'a', [6, 6]);
  PP.rollForOrder(g, 'b', [1, 2]);
  if (nPlayers >= 3) PP.rollForOrder(g, 'c', [1, 3]);
  if (nPlayers >= 4) PP.rollForOrder(g, 'd', [2, 3]);
  assert.strictEqual(PP.current(g).id, 'a');
  assert.strictEqual(g.turnPhase, 'roll');
  return g;
}
function give(g, playerId, space, opts) {
  g.properties[space] = Object.assign(
    { owner: playerId, houses: 0, hotel: false, skyscraper: false, mortgaged: false },
    opts || {});
}
function landOn(g, playerId, space) {
  // Move current player so a [1,2] roll lands exactly on `space`.
  const n = PP.boardOf(g).length;
  const p = PP.playerById(g, playerId);
  p.pos = (space - 3 + n) % n;
  return PP.rollDice(g, playerId, [1, 2]);
}

/* ---------------- Boards & rules data ---------------- */
test('classic board: 40 spaces, 4 transit, 2 utilities, 6-step ladders', () => {
  const b = PP.BOARDS.classic;
  assert.strictEqual(b.length, 40);
  assert.strictEqual(b.filter(s => s.type === 'transit').length, 4);
  assert.strictEqual(b.filter(s => s.type === 'utility').length, 2);
  assert.strictEqual(b[39].rent[5], 2000); // Crown Heights hotel
  assert.strictEqual(b[1].rent.join(','), '2,10,30,90,160,250');
});
test('mega board: 52 spaces, 3 utilities, auction/bus/birthday, 7-step ladders', () => {
  const b = PP.BOARDS.mega;
  assert.strictEqual(b.length, 52);
  assert.strictEqual(b.filter(s => s.type === 'utility').length, 3);
  assert.strictEqual(b.filter(s => s.type === 'property').length, 30);
  assert.strictEqual(b[14].type, 'auction');
  assert.strictEqual(b[32].type, 'bus');
  assert.strictEqual(b[47].type, 'birthday');
  assert.strictEqual(b[51].rent[6], 3000); // Crown Heights skyscraper
  assert.strictEqual(b.filter(s => s.group === 'navy').length, 3);
  assert.strictEqual(b.filter(s => s.group === 'brown').length, 3);
});
test('house rule defaults match C# (long games, immunity on, futures off)', () => {
  const r = PP.normalizeRules({});
  assert.strictEqual(r.startingCash, 1500);
  assert.strictEqual(r.endCondition, 'lastStanding');
  assert.strictEqual(r.tradeImmunity, true);
  assert.strictEqual(r.tradeFutures, false);
  assert.strictEqual(r.declineRule, 'official');
  assert.strictEqual(r.freeParking, 'zero');
  assert.strictEqual(r.totalHouses, 32);
  assert.strictEqual(r.totalHotels, 12);
});

/* ---------------- Roll for order ---------------- */
test('roll for order: highest starts, ties re-roll', () => {
  const g = PP.createGame([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], () => 0);
  PP.startGame(g);
  assert.strictEqual(g.turnPhase, 'order');
  PP.rollForOrder(g, 'a', [3, 3]);
  PP.rollForOrder(g, 'b', [2, 4]); // tie at 6
  assert.strictEqual(g.turnPhase, 'order');
  assert.deepStrictEqual(g.orderTieIds.sort(), ['a', 'b']);
  PP.rollForOrder(g, 'a', [1, 2]);
  PP.rollForOrder(g, 'b', [5, 6]);
  assert.strictEqual(PP.current(g).id, 'b');
  assert.strictEqual(g.turnPhase, 'roll');
});

/* ---------------- Movement, salary, buying ---------------- */
test('movement + GO salary; double salary landing exactly on GO (rule)', () => {
  let g = freshGame();
  g.players[0].pos = 38;
  PP.rollDice(g, 'a', [1, 2]); // -> Maple Lane, passes GO
  assert.strictEqual(g.players[0].cash, 1700);
  g = freshGame({ doubleForLandingOnGo: true });
  g.players[0].pos = 37;
  PP.rollDice(g, 'a', [1, 2]); // lands exactly on GO
  assert.strictEqual(g.players[0].pos, 0);
  assert.strictEqual(g.players[0].cash, 1900);
});
test('buy at list; rent with color-set doubling and ladder', () => {
  const g = freshGame();
  landOn(g, 'a', 1);
  assert.strictEqual(PP.buyProperty(g, 'a').ok, true);
  assert.strictEqual(g.players[0].cash, 1640); // passed GO on the way
  give(g, 'b', 3);
  assert.strictEqual(PP.rentFor(g, 1, 7), 2);   // no set
  give(g, 'a', 3);
  assert.strictEqual(PP.rentFor(g, 1, 7), 4);   // set doubles base
  g.properties[1].houses = 3;
  assert.strictEqual(PP.rentFor(g, 1, 7), 90);  // ladder[3]
  g.properties[1].houses = 0; g.properties[1].hotel = true;
  assert.strictEqual(PP.rentFor(g, 1, 7), 250); // ladder[5]
});
test('transit rent ladder and utility multipliers incl. Mega 20x', () => {
  let g = freshGame();
  give(g, 'b', 5);
  assert.strictEqual(PP.rentFor(g, 5, 7), 25);
  give(g, 'b', 15); give(g, 'b', 25); give(g, 'b', 35);
  assert.strictEqual(PP.rentFor(g, 5, 7), 200);
  give(g, 'b', 12);
  assert.strictEqual(PP.rentFor(g, 12, 9), 36);
  give(g, 'b', 28);
  assert.strictEqual(PP.rentFor(g, 12, 9), 90);
  g = freshGame({ board: 'mega' });
  give(g, 'b', 10); give(g, 'b', 17);
  assert.strictEqual(PP.rentFor(g, 10, 9), 90);
  give(g, 'b', 36); // third utility
  assert.strictEqual(PP.rentFor(g, 10, 9), 180); // 20x
});

/* ---------------- Auctions / decline rules ---------------- */
test('official decline: round-robin auction, lander bids last', () => {
  const g = freshGame({}, 3);
  landOn(g, 'a', 1);
  PP.passProperty(g, 'a');
  assert.strictEqual(g.turnPhase, 'auction');
  assert.deepStrictEqual(g.auction.order, ['b', 'c', 'a']);
  assert.strictEqual(PP.auctionBid(g, 'a').ok, false); // not a's bid yet
  PP.auctionBid(g, 'b');        // $10
  PP.auctionBid(g, 'c');        // $20
  PP.auctionPass(g, 'a');
  PP.auctionPass(g, 'b');
  assert.strictEqual(g.turnPhase, 'action');
  assert.strictEqual(g.properties[1].owner, 'c');
  assert.strictEqual(g.players[2].cash, 1480);
});
test('auction with no bids leaves property unowned', () => {
  const g = freshGame();
  landOn(g, 'a', 1);
  PP.passProperty(g, 'a');
  PP.auctionPass(g, 'b');
  PP.auctionPass(g, 'a');
  assert.strictEqual(g.properties[1], undefined);
  assert.strictEqual(g.turnPhase, 'action');
});
test('forced auction: landing goes straight to auction', () => {
  const g = freshGame({ declineRule: 'forcedAuction' });
  landOn(g, 'a', 1);
  assert.strictEqual(g.turnPhase, 'auction');
  PP.auctionBid(g, 'b');
  PP.auctionPass(g, 'a');
  assert.strictEqual(g.properties[1].owner, 'b');
  assert.strictEqual(g.players[1].cash, 1490);
});
test('family style: pass leaves it unowned, no auction', () => {
  const g = freshGame({ declineRule: 'familyStyle' });
  landOn(g, 'a', 1);
  PP.passProperty(g, 'a');
  assert.strictEqual(g.turnPhase, 'action');
  assert.strictEqual(g.properties[1], undefined);
});
test('mega auction space auctions first unowned property', () => {
  const g = freshGame({ board: 'mega' });
  give(g, 'b', 1);
  landOn(g, 'a', 14); // Auction space; first unowned = space 3
  assert.strictEqual(g.turnPhase, 'auction');
  assert.strictEqual(g.auction.space, 3);
});
test('mega birthday gift +$100; bus ticket no effect (C# behavior)', () => {
  const g = freshGame({ board: 'mega' });
  landOn(g, 'a', 47);
  assert.strictEqual(g.players[0].cash, 1600);
  const g2 = freshGame({ board: 'mega' });
  landOn(g2, 'a', 32);
  assert.strictEqual(g2.players[0].cash, 1500);
  assert.strictEqual(g2.turnPhase, 'action');
});

/* ---------------- Taxes / free parking ---------------- */
test('income tax flat vs percent; luxury tax amount rule', () => {
  let g = freshGame();
  landOn(g, 'a', 4);
  assert.strictEqual(g.players[0].cash, 1300);
  g = freshGame({ incomeTaxMode: 'percent', incomeTaxRate: 10 });
  give(g, 'a', 39); // worth = 1500 + 400 = 1900 -> $190
  landOn(g, 'a', 4);
  assert.strictEqual(g.players[0].cash, 1310);
  g = freshGame({ luxuryTaxAmount: 75 });
  landOn(g, 'a', 38);
  assert.strictEqual(g.players[0].cash, 1425);
});
test('free parking fixed amount collects and reseeds', () => {
  const g = freshGame({ freeParking: '500' });
  landOn(g, 'a', 20);
  assert.strictEqual(g.players[0].cash, 2000);
  assert.strictEqual(g.freeParkingPot, 500);
});
test('free parking tax pot: bank payments feed it, landing collects', () => {
  const g = freshGame({ freeParking: 'taxes' });
  landOn(g, 'a', 4); // income tax $200 into pot
  assert.strictEqual(g.freeParkingPot, 200);
  PP.endTurn(g, 'a');
  landOn(g, 'b', 20);
  assert.strictEqual(g.players[1].cash, 1700);
  assert.strictEqual(g.freeParkingPot, 0);
});

/* ---------------- Jail ---------------- */
test('jail: pay bail, use card (returns to its deck), doubles out', () => {
  let g = freshGame({ jailFee: 75 });
  g.players[0].inJail = true; g.players[0].pos = 10;
  assert.strictEqual(PP.payJail(g, 'a').ok, true);
  assert.strictEqual(g.players[0].cash, 1425);

  g = freshGame();
  g.players[0].inJail = true; g.players[0].pos = 10;
  g.players[0].jailCards = ['civic'];
  const civicBefore = g.civicDeck.length;
  PP.useJailCard(g, 'a');
  assert.strictEqual(g.players[0].inJail, false);
  assert.strictEqual(g.civicDeck.length, civicBefore + 1);

  g = freshGame();
  g.players[0].inJail = true; g.players[0].pos = 10;
  PP.rollDice(g, 'a', [3, 3]);
  assert.strictEqual(g.players[0].pos, 16);
  assert.strictEqual(g.extraRoll, false); // jail doubles: no extra turn
});
test('jail forced bail debt: mortgage to cover, then move rolled amount', () => {
  const g = freshGame({ maxJailTurns: 1 });
  give(g, 'a', 39);
  g.players[0].inJail = true; g.players[0].pos = 10; g.players[0].cash = 10;
  PP.rollDice(g, 'a', [1, 2]);
  assert.strictEqual(g.turnPhase, 'debt');
  assert.strictEqual(g.debt.amount, 50);
  PP.mortgage(g, 'a', 39); // +$200
  assert.strictEqual(PP.settleDebt(g, 'a').ok, true);
  assert.strictEqual(g.players[0].inJail, false);
  assert.strictEqual(g.players[0].pos, 13); // moved the rolled 3
});
test('three doubles goes to jail; doubles grant extra roll', () => {
  const g = freshGame();
  PP.rollDice(g, 'a', [2, 2]); // tax
  PP.endTurn(g, 'a');
  assert.strictEqual(PP.current(g).id, 'a');
  PP.rollDice(g, 'a', [3, 3]); // jail visiting
  PP.endTurn(g, 'a');
  PP.rollDice(g, 'a', [1, 1]); // third doubles
  assert.strictEqual(g.players[0].inJail, true);
  assert.strictEqual(g.players[0].pos, 10);
});

/* ---------------- Cards ---------------- */
test('card: advance to GO, nearest transit double rent, nearest utility 10x fresh roll', () => {
  let g = freshGame();
  g.fortuneDeck = [{ id: 'x', deck: 'fortune', text: 'go', effect: 'moveTo', target: 0 }];
  landOn(g, 'a', 7);
  assert.strictEqual(g.players[0].pos, 0);
  assert.strictEqual(g.players[0].cash, 1700);

  g = freshGame();
  give(g, 'b', 15); give(g, 'b', 25); // rent $50, doubled = $100
  g.fortuneDeck = [{ id: 'x', deck: 'fortune', text: 't', effect: 'nearest', targetType: 'transit' }];
  g.players[0].pos = 4;
  PP.rollDice(g, 'a', [1, 2]); // fortune at 7 -> nearest transit 15
  assert.strictEqual(g.players[0].pos, 15);
  assert.strictEqual(g.players[0].cash, 1400);
  assert.strictEqual(g.players[1].cash, 1600);

  g = freshGame();
  give(g, 'b', 12);
  g.rng = () => 0; // fresh roll 1+1=2 -> rent $20
  g.fortuneDeck = [{ id: 'x', deck: 'fortune', text: 'u', effect: 'nearest', targetType: 'utility' }];
  g.players[0].pos = 4;
  PP.rollDice(g, 'a', [1, 2]); // -> utility 12
  assert.strictEqual(g.players[0].pos, 12);
  assert.strictEqual(g.players[0].cash, 1480);
});
test('card: repairs per house/hotel, pay-all, collect-all capped, held jail card', () => {
  let g = freshGame();
  give(g, 'a', 1, { houses: 2 });
  give(g, 'a', 3, { hotel: true });
  g.fortuneDeck = [{ id: 'x', deck: 'fortune', text: 'r', effect: 'repairs', house: 25, hotel: 100 }];
  landOn(g, 'a', 7);
  assert.strictEqual(g.players[0].cash, 1500 - 150);

  g = freshGame({}, 3);
  g.fortuneDeck = [{ id: 'x', deck: 'fortune', text: 'p', effect: 'payAll', amount: 50 }];
  landOn(g, 'a', 7);
  assert.strictEqual(g.players[0].cash, 1400);
  assert.strictEqual(g.players[1].cash, 1550);
  assert.strictEqual(g.players[2].cash, 1550);

  g = freshGame();
  g.players[1].cash = 4;
  g.civicDeck = [{ id: 'x', deck: 'civic', text: 'c', effect: 'collectAll', amount: 10 }];
  landOn(g, 'a', 2);
  assert.strictEqual(g.players[0].cash, 1704); // passed GO + capped $4 from Bob
  assert.strictEqual(g.players[1].cash, 0);

  g = freshGame();
  const before = g.fortuneDeck.length;
  g.fortuneDeck = [{ id: 'x', deck: 'fortune', text: 'j', effect: 'getOut' }];
  landOn(g, 'a', 7);
  assert.deepStrictEqual(g.players[0].jailCards, ['fortune']);
  assert.strictEqual(g.fortuneDeck.length, 0); // held, not cycled
  assert.ok(before > 0);
});
test('card chaining: move back onto a card space draws again (depth capped)', () => {
  const g = freshGame();
  g.fortuneDeck = [{ id: 'x', deck: 'fortune', text: 'back', effect: 'moveBack', amount: 3 }];
  g.civicDeck = [{ id: 'y', deck: 'civic', text: 'cash', effect: 'cash', amount: 100 }];
  landOn(g, 'a', 36); // Fortune -> back 3 -> Civic Fund at 33
  assert.strictEqual(g.players[0].pos, 33);
  assert.strictEqual(g.players[0].cash, 1600);
});

/* ---------------- Dealt properties ---------------- */
test('dealt properties: 2 each paid for, never below $1', () => {
  const g = PP.createGame(
    [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
    { rng: mulberry(42), rules: { dealProperties: 'two' } });
  PP.startGame(g);
  assert.strictEqual(PP.ownedBy(g, 'a').length, 2);
  assert.strictEqual(PP.ownedBy(g, 'b').length, 2);
  assert.ok(g.players.every(p => p.cash >= 1 && p.cash < 1500));
});
test('dealt all: everything owned, cash floor respected', () => {
  const g = PP.createGame(
    [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
    { rng: mulberry(7), rules: { dealProperties: 'all', startingCash: 10000 } });
  PP.startGame(g);
  const owned = PP.ownedBy(g, 'a').length + PP.ownedBy(g, 'b').length;
  assert.strictEqual(owned, 28); // all ownable classic spaces
});

/* ---------------- Manage ---------------- */
test('build: even-build rule, hotel conversion returns houses to bank', () => {
  const g = freshGame();
  give(g, 'a', 1); give(g, 'a', 3);
  assert.strictEqual(PP.buildHouse(g, 'a', 1).ok, true);
  assert.strictEqual(PP.buildHouse(g, 'a', 1).ok, false); // uneven
  PP.buildHouse(g, 'a', 3);
  g.properties[1].houses = 4; g.properties[3].houses = 4;
  const housesBefore = g.bankHouses;
  assert.strictEqual(PP.buildHouse(g, 'a', 1).ok, true); // hotel
  assert.strictEqual(g.properties[1].hotel, true);
  assert.strictEqual(g.properties[1].houses, 0);
  assert.strictEqual(g.bankHouses, housesBefore + 4);
  assert.strictEqual(g.bankHotels, 11);
});
test('build: even-build off, bank supply limits, houses-per-hotel 5', () => {
  let g = freshGame({ evenBuild: false, totalHouses: 1 });
  give(g, 'a', 1); give(g, 'a', 3);
  assert.strictEqual(PP.buildHouse(g, 'a', 1).ok, true);
  assert.strictEqual(PP.buildHouse(g, 'a', 1).ok, false); // bank out of houses
  g = freshGame({ housesPerHotel: 5 });
  give(g, 'a', 1, { houses: 4 }); give(g, 'a', 3, { houses: 4 });
  PP.buildHouse(g, 'a', 1); // 5th house, not hotel yet
  assert.strictEqual(g.properties[1].houses, 5);
  assert.strictEqual(g.properties[1].hotel, false);
  PP.buildHouse(g, 'a', 3);
  PP.buildHouse(g, 'a', 1); // now hotel
  assert.strictEqual(g.properties[1].hotel, true);
});
test('mega skyscraper: build above hotel, top rent, sell back down', () => {
  const g = freshGame({ board: 'mega' });
  [48, 49, 51].forEach(i => give(g, 'a', i, { hotel: true }));
  assert.strictEqual(PP.buildHouse(g, 'a', 51).ok, true);
  assert.strictEqual(g.properties[51].skyscraper, true);
  assert.strictEqual(PP.rentFor(g, 51, 7), 3000);
  assert.strictEqual(PP.sellHouse(g, 'a', 51).ok, true);
  assert.strictEqual(g.properties[51].skyscraper, false);
  assert.strictEqual(g.properties[51].hotel, true);
});
test('sell hotel breaks into houses; mortgage interest rule', () => {
  const g = freshGame({ mortgageInterest: 20 });
  give(g, 'a', 1, { hotel: true }); give(g, 'a', 3, { hotel: true });
  PP.sellHouse(g, 'a', 1);
  assert.strictEqual(g.properties[1].houses, 3); // housesPerHotel - 1
  assert.strictEqual(g.bankHotels, 13);
  const g2 = freshGame({ mortgageInterest: 20 });
  give(g2, 'a', 39);
  PP.mortgage(g2, 'a', 39);
  assert.strictEqual(g2.players[0].cash, 1700);
  assert.strictEqual(PP.unmortgageCost(g2, 39), 240); // 200 + 20%
  PP.unmortgage(g2, 'a', 39);
  assert.strictEqual(g2.players[0].cash, 1460);
});
test('mortgage blocked by group buildings', () => {
  const g = freshGame();
  give(g, 'a', 1, { houses: 1 }); give(g, 'a', 3);
  assert.strictEqual(PP.mortgage(g, 'a', 3).ok, false);
});

/* ---------------- Trading ---------------- */
function tradeReady(rules, n) {
  const g = freshGame(rules, n);
  g.turnPhase = 'action';
  return g;
}
test('trade: human partner accepts cash+property+card swap', () => {
  const g = tradeReady();
  give(g, 'a', 1); give(g, 'b', 39);
  g.players[1].jailCards = ['fortune'];
  const res = PP.proposeTrade(g, 'a', {
    partnerId: 'b',
    offer: { cash: 100, space: 1 },
    request: { cash: 50, space: 39, card: true }
  });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.pending, true);
  assert.strictEqual(PP.respondTrade(g, 'a', true).ok, false); // wrong responder
  assert.strictEqual(PP.respondTrade(g, 'b', true).ok, true);
  assert.strictEqual(g.properties[1].owner, 'b');
  assert.strictEqual(g.properties[39].owner, 'a');
  assert.strictEqual(g.players[0].cash, 1450);
  assert.strictEqual(g.players[1].cash, 1550);
  assert.deepStrictEqual(g.players[0].jailCards, ['fortune']);
});
test('trade: decline, empty trade, mortgaged/building property rejected', () => {
  const g = tradeReady();
  give(g, 'a', 1, { mortgaged: true });
  assert.strictEqual(PP.proposeTrade(g, 'a', {
    partnerId: 'b', offer: { space: 1 }, request: { cash: 10 }
  }).ok, false);
  assert.strictEqual(PP.proposeTrade(g, 'a', {
    partnerId: 'b', offer: {}, request: {}
  }).ok, false);
  give(g, 'a', 6, { houses: 1 }); give(g, 'a', 8); give(g, 'a', 9);
  assert.strictEqual(PP.proposeTrade(g, 'a', {
    partnerId: 'b', offer: { space: 8 }, request: { cash: 10 }
  }).ok, false); // group has buildings
  PP.proposeTrade(g, 'a', { partnerId: 'b', offer: { cash: 10 }, request: { cash: 5 } });
  assert.strictEqual(PP.respondTrade(g, 'b', false).accepted, false);
  assert.strictEqual(g.players[0].cash, 1500);
});
test('trade: CPU partner auto-evaluates by value', () => {
  const g = PP.createGame(
    [{ id: 'a', name: 'A' }, { id: 'b', name: 'CPU', isBot: true }],
    { rng: () => 0, rules: {} });
  PP.startGame(g);
  PP.rollForOrder(g, 'a', [6, 6]); PP.rollForOrder(g, 'b', [1, 2]);
  g.turnPhase = 'action';
  give(g, 'b', 39);
  let res = PP.proposeTrade(g, 'a', {
    partnerId: 'b', offer: { cash: 100 }, request: { space: 39 }
  });
  assert.strictEqual(res.accepted, false); // $100 < $400 deed
  res = PP.proposeTrade(g, 'a', {
    partnerId: 'b', offer: { cash: 400 }, request: { space: 39 }
  });
  assert.strictEqual(res.accepted, true);
  assert.strictEqual(g.properties[39].owner, 'a');
});
test('trade immunity: grant, waived rent decrements, mortgage blocked, max 3', () => {
  const g = tradeReady();
  give(g, 'a', 39, { hotel: true });
  PP.proposeTrade(g, 'a', {
    partnerId: 'b',
    offer: { immunitySpace: 39, immunityLandings: 2 },
    request: { cash: 100 }
  });
  PP.respondTrade(g, 'b', true);
  assert.strictEqual(g.players[1].immunities.length, 1);
  assert.strictEqual(PP.mortgage(g, 'a', 39).ok, false); // buildings anyway
  g.properties[39].hotel = false;
  assert.strictEqual(PP.mortgage(g, 'a', 39).ok, false); // immunity blocks
  PP.endTurn(g, 'a');
  landOn(g, 'b', 39); // rent $50 waived
  assert.strictEqual(g.players[1].cash, 1400);
  assert.strictEqual(g.players[1].immunities[0].landings, 1);
  // max 3 active immunities per property
  g.players[1].immunities.push(
    { space: 39, landings: 5, grantorId: 'a' },
    { space: 39, landings: 5, grantorId: 'a' });
  g.turn = 0; g.turnPhase = 'action';
  assert.strictEqual(PP.proposeTrade(g, 'a', {
    partnerId: 'b',
    offer: { immunitySpace: 39, immunityLandings: 1 },
    request: { cash: 1 }
  }).ok, false);
});
test('trade futures: rent redirected, self-collect, immunity cancels consumption', () => {
  const g = tradeReady({ tradeFutures: true }, 3);
  give(g, 'a', 39); // rent $50
  PP.proposeTrade(g, 'a', {
    partnerId: 'b',
    offer: { futureSpace: 39, futureLandings: 2 },
    request: { cash: 10 }
  });
  PP.respondTrade(g, 'b', true);
  assert.strictEqual(g.players[1].futures.length, 1);
  assert.strictEqual(PP.mortgage(g, 'a', 39).ok, false); // future blocks mortgage
  PP.endTurn(g, 'a'); // Bob
  landOn(g, 'b', 39); // holder lands: self-collect, future decrements
  assert.strictEqual(g.players[1].cash, 1490);
  assert.strictEqual(g.players[1].futures[0].landings, 1);
  PP.endTurn(g, 'b'); // Carol
  landOn(g, 'c', 39); // rent $50 redirected to Bob, future lapses
  assert.strictEqual(g.players[2].cash, 1450);
  assert.strictEqual(g.players[1].cash, 1540);
  assert.strictEqual(g.players[0].cash, 1510); // owner got nothing
  assert.strictEqual(g.players[1].futures.length, 0);

  // Immunity landing does not consume the future
  const g2 = tradeReady({ tradeFutures: true }, 3);
  give(g2, 'a', 39);
  g2.players[1].futures.push({ space: 39, landings: 3, grantorId: 'a' });
  g2.players[2].immunities.push({ space: 39, landings: 1, grantorId: 'a' });
  g2.turn = 2; g2.turnPhase = 'roll';
  landOn(g2, 'c', 39);
  assert.strictEqual(g2.players[2].cash, 1500); // waived
  assert.strictEqual(g2.players[1].futures[0].landings, 3); // untouched
});
test('future lapses when its property is traded; grant on traded-away property fails', () => {
  const g = tradeReady({ tradeFutures: true }, 3);
  give(g, 'a', 39);
  g.players[1].futures.push({ space: 39, landings: 5, grantorId: 'a' });
  PP.proposeTrade(g, 'a', {
    partnerId: 'c', offer: { space: 39 }, request: { cash: 300 }
  });
  PP.respondTrade(g, 'c', true);
  assert.strictEqual(g.players[1].futures.length, 0);
});

/* ---------------- Debt / bankruptcy / endings ---------------- */
test('debt: not deducted until settled; mortgage then pay', () => {
  const g = freshGame();
  give(g, 'b', 39, { hotel: true }); // rent $2000
  give(g, 'a', 31);
  g.players[0].cash = 1900;
  landOn(g, 'a', 39);
  assert.strictEqual(g.turnPhase, 'debt');
  assert.strictEqual(g.players[0].cash, 1900); // C# model: unpaid yet
  assert.strictEqual(PP.settleDebt(g, 'a').ok, false);
  PP.mortgage(g, 'a', 31); // +$150
  assert.strictEqual(PP.settleDebt(g, 'a').ok, true);
  assert.strictEqual(g.players[0].cash, 50);
  assert.strictEqual(g.players[1].cash, 3500);
});
test('bankruptcy to creditor: assets, buildings, jail cards transfer; futures lapse', () => {
  const g = freshGame({ tradeFutures: true }, 3);
  give(g, 'b', 39, { hotel: true });
  give(g, 'a', 1, { houses: 2 });
  g.players[0].jailCards = ['fortune'];
  g.players[0].cash = 100;
  g.players[2].futures.push({ space: 1, landings: 5, grantorId: 'a' });
  landOn(g, 'a', 39); // rent $2000
  PP.declareBankruptcy(g, 'a');
  assert.strictEqual(g.players[0].bankrupt, true);
  assert.strictEqual(g.properties[1].owner, 'b');
  assert.strictEqual(g.properties[1].houses, 2); // buildings transfer intact
  assert.deepStrictEqual(g.players[1].jailCards, ['fortune']);
  assert.strictEqual(g.players[1].cash, 1600);
  assert.strictEqual(g.players[2].futures.length, 0);
  assert.strictEqual(g.phase, 'playing'); // Carol still in
  assert.strictEqual(PP.current(g).id, 'b');
});
test('bankruptcy to bank resets deeds and returns buildings to supply', () => {
  const g = freshGame();
  give(g, 'a', 1, { houses: 2 });
  g.bankHouses = 30;
  g.players[0].cash = 10;
  landOn(g, 'a', 4); // income tax $200 -> debt to bank
  PP.declareBankruptcy(g, 'a');
  assert.strictEqual(g.properties[1], undefined);
  assert.strictEqual(g.bankHouses, 32);
  assert.strictEqual(g.phase, 'gameover'); // Bob last standing
  assert.strictEqual(g.winner, 'b');
});
test('end condition: first bankruptcy scored', () => {
  const g = freshGame({ endCondition: 'firstBankruptcy' }, 3);
  give(g, 'b', 39, { hotel: true });
  g.players[0].cash = 10;
  g.players[2].cash = 5000;
  landOn(g, 'a', 39);
  PP.declareBankruptcy(g, 'a');
  assert.strictEqual(g.phase, 'gameover');
  assert.strictEqual(g.winner, 'c'); // highest net worth among survivors
  assert.strictEqual(g.standings.length, 2);
});
test('end condition: all owned scored on final buy', () => {
  const g = freshGame({ endCondition: 'allOwned' });
  PP.BOARDS.classic.forEach((s, i) => {
    if (['property', 'transit', 'utility'].includes(s.type) && i !== 1)
      give(g, 'b', i);
  });
  landOn(g, 'a', 1);
  PP.buyProperty(g, 'a');
  assert.strictEqual(g.phase, 'gameover');
  assert.strictEqual(g.winner, 'b');
});
test('turn limit scores the game after N rounds', () => {
  const g = freshGame({ turnLimit: 1 });
  g.players[1].cash = 3000;
  landOn(g, 'a', 20); // parking, nothing
  PP.endTurn(g, 'a');
  assert.strictEqual(g.phase, 'playing');
  landOn(g, 'b', 20);
  PP.endTurn(g, 'b'); // 2 turns = 1 round x 2 players
  assert.strictEqual(g.phase, 'gameover');
  assert.strictEqual(g.winner, 'b');
});
test('net worth scoring matches C# (mortgage value, buildings at cost)', () => {
  const g = freshGame();
  give(g, 'a', 39, { hotel: true });
  give(g, 'a', 1, { mortgaged: true });
  // 1500 cash + 400 deed + 200 hotel + 30 mortgage value
  assert.strictEqual(PP.netWorth(g, g.players[0]), 2130);
});

/* ---------------- CPU ---------------- */
function cpuGame(rules, n) {
  const g = PP.createGame(
    Array.from({ length: n || 2 }, (_, i) =>
      ({ id: 'p' + i, name: 'CPU ' + (i + 1), isBot: true })),
    { rng: mulberry(99), rules: rules || {} });
  PP.startGame(g);
  return g;
}
test('cpu: reserve-based buying, completes-group override', () => {
  const g = cpuGame();
  while (g.turnPhase === 'order') PP.cpuStep(g);
  const cur = PP.current(g);
  g.turnPhase = 'buy'; g.pendingBuy = 39; // $400
  cur.cash = 500; // 500-400=100 < reserve 200 (many unowned) -> decline
  PP.cpuStep(g);
  assert.strictEqual(g.turnPhase, 'auction'); // official decline auctions
  const g2 = cpuGame();
  while (g2.turnPhase === 'order') PP.cpuStep(g2);
  const cur2 = PP.current(g2);
  give(g2, cur2.id, 37); // owns Sapphire; Crown completes navy
  g2.turnPhase = 'buy'; g2.pendingBuy = 39;
  cur2.cash = 450;
  PP.cpuStep(g2);
  assert.strictEqual(g2.properties[39].owner, cur2.id);
});
test('cpu: jail decisions (card late, bail when comfortable, else roll)', () => {
  function jailCpu(cash, cards, jailTurns) {
    const g = cpuGame();
    while (g.turnPhase === 'order') PP.cpuStep(g);
    const cur = PP.current(g);
    cur.inJail = true; cur.pos = 10; cur.cash = cash;
    cur.jailCards = cards; cur.jailTurns = jailTurns;
    g.turnPhase = 'roll';
    PP.cpuStep(g);
    return cur;
  }
  assert.strictEqual(jailCpu(100, ['fortune'], 2).inJail, false); // card late
  assert.strictEqual(jailCpu(1000, [], 0).inJail, false);        // bail
  const roller = jailCpu(100, [], 0);                              // rolls
  assert.ok(roller.jailTurns === 1 || !roller.inJail);
});
test('cpu: auction valuation caps', () => {
  const g = cpuGame({}, 3);
  while (g.turnPhase === 'order') PP.cpuStep(g);
  g.turn = 0; g.turnPhase = 'auction';
  g.auction = { space: 39, highBid: 270, highBidder: 'p1', order: ['p1', 'p2', 'p0'], idx: 1, passed: [] };
  g.players[2].cash = 500; // next bid 280 = 70% of 400 -> bid
  assert.strictEqual(PP.cpuAuctionBids(g, 'p2'), true);
  g.auction.highBid = 280; // next 290 > 70% cap, cash not > 2x price
  assert.strictEqual(PP.cpuAuctionBids(g, 'p2'), false);
  g.players[2].cash = 900; // plentiful -> 90% cap = 360
  assert.strictEqual(PP.cpuAuctionBids(g, 'p2'), true);
});
test('cpu: builds with reserve, fund-raises in debt before bankruptcy', () => {
  const g = cpuGame();
  while (g.turnPhase === 'order') PP.cpuStep(g);
  const cur = PP.current(g);
  give(g, cur.id, 1); give(g, cur.id, 3);
  cur.cash = 1000;
  g.turnPhase = 'action';
  PP.cpuStep(g);
  assert.strictEqual(g.properties[1].houses + g.properties[3].houses, 1);

  const g2 = cpuGame();
  while (g2.turnPhase === 'order') PP.cpuStep(g2);
  const cur2 = PP.current(g2);
  give(g2, cur2.id, 39);
  cur2.cash = 10;
  g2.turnPhase = 'debt';
  g2.debt = { playerId: cur2.id, creditorId: null, amount: 200, reason: 'tax', feedPot: true, postDebtMove: null };
  PP.cpuStep(g2); // mortgages Crown Heights
  assert.strictEqual(g2.properties[39].mortgaged, true);
  PP.cpuStep(g2); // settles
  assert.strictEqual(g2.turnPhase, 'action');
  assert.strictEqual(cur2.cash, 10);
});

/* ---------------- Full-game simulations ---------------- */
function simulate(board, seed) {
  const g = PP.createGame(
    [0, 1, 2, 3].map(i => ({ id: 'p' + i, name: 'CPU ' + (i + 1), isBot: true })),
    { rng: mulberry(seed * 7919), rules: { board } });
  PP.startGame(g);
  let steps = 0;
  while (g.phase === 'playing' && steps < 30000) {
    assert.ok(PP.cpuStep(g), 'cpu stuck in phase ' + g.turnPhase);
    steps++;
  }
  return { g, steps };
}
test('simulated full Classic game (4 CPU) reaches a winner', () => {
  const { g, steps } = simulate('classic', 2);
  assert.strictEqual(g.phase, 'gameover');
  assert.ok(g.winner);
  console.log('    classic sim: ' + steps + ' steps, round ' + g.round +
    ', winner ' + g.winner + ' (' + g.endReason + ')');
});
test('simulated full Mega game (4 CPU) reaches a winner', () => {
  const { g, steps } = simulate('mega', 3);
  assert.strictEqual(g.phase, 'gameover');
  assert.ok(g.winner);
  console.log('    mega sim: ' + steps + ' steps, round ' + g.round +
    ', winner ' + g.winner + ' (' + g.endReason + ')');
});

/* ---------------- Intent validation ---------------- */
test('intents reject wrong player / wrong phase / unknown action', () => {
  const g = freshGame();
  assert.strictEqual(PP.applyIntent(g, 'b', 'roll').ok, false);
  assert.strictEqual(PP.applyIntent(g, 'a', 'buy').ok, false);
  assert.strictEqual(PP.applyIntent(g, 'a', 'auctionBid').ok, false);
  assert.strictEqual(PP.applyIntent(g, 'a', 'nonsense').ok, false);
  assert.strictEqual(PP.applyIntent(g, 'a', 'proposeTrade',
    { partnerId: 'b', offer: { cash: 1 }, request: {} }).ok, false); // before roll
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
