/* Board data for Property Party — data-driven boards ported from the C#
   game's classic_mode.json / mega_mode.json (prices, rent ladders, group
   structure preserved; all names invented). Loadable in browser
   (window.PropertyPartyBoards) and Node (module.exports). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PropertyPartyBoards = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var GROUP_COLORS = {
    brown: '#8b5a2b', sky: '#7ec8e3', pink: '#e377c2', orange: '#f39c12',
    red: '#e74c3c', yellow: '#f1c40f', green: '#27ae60', navy: '#2c3e80',
    transit: '#34495e', utility: '#95a5a6'
  };
  var BOARDS = {
  "classic": [
    {
      "type": "go",
      "name": "GO"
    },
    {
      "type": "property",
      "name": "Maple Lane",
      "group": "brown",
      "price": 60,
      "rent": [
        2,
        10,
        30,
        90,
        160,
        250
      ],
      "mortgage": 30,
      "houseCost": 50
    },
    {
      "type": "civic",
      "name": "Civic Fund"
    },
    {
      "type": "property",
      "name": "Birch Row",
      "group": "brown",
      "price": 60,
      "rent": [
        4,
        20,
        60,
        180,
        320,
        450
      ],
      "mortgage": 30,
      "houseCost": 50
    },
    {
      "type": "tax",
      "name": "Income Tax",
      "taxKind": "income",
      "amount": 200
    },
    {
      "type": "transit",
      "name": "North Line",
      "group": "transit",
      "price": 200,
      "rent": [
        25,
        50,
        100,
        200
      ],
      "mortgage": 100
    },
    {
      "type": "property",
      "name": "Harbor Street",
      "group": "sky",
      "price": 100,
      "rent": [
        6,
        30,
        90,
        270,
        400,
        550
      ],
      "mortgage": 50,
      "houseCost": 50
    },
    {
      "type": "fortune",
      "name": "Fortune"
    },
    {
      "type": "property",
      "name": "Marina Avenue",
      "group": "sky",
      "price": 100,
      "rent": [
        6,
        30,
        90,
        270,
        400,
        550
      ],
      "mortgage": 50,
      "houseCost": 50
    },
    {
      "type": "property",
      "name": "Pier Walk",
      "group": "sky",
      "price": 120,
      "rent": [
        8,
        40,
        100,
        300,
        450,
        600
      ],
      "mortgage": 60,
      "houseCost": 50
    },
    {
      "type": "jail",
      "name": "Jail / Just Visiting"
    },
    {
      "type": "property",
      "name": "Rosewood Avenue",
      "group": "pink",
      "price": 140,
      "rent": [
        10,
        50,
        150,
        450,
        625,
        750
      ],
      "mortgage": 70,
      "houseCost": 100
    },
    {
      "type": "utility",
      "name": "Power Grid",
      "group": "utility",
      "price": 150,
      "rent": [],
      "mortgage": 75
    },
    {
      "type": "property",
      "name": "Magnolia Street",
      "group": "pink",
      "price": 140,
      "rent": [
        10,
        50,
        150,
        450,
        625,
        750
      ],
      "mortgage": 70,
      "houseCost": 100
    },
    {
      "type": "property",
      "name": "Garden Boulevard",
      "group": "pink",
      "price": 160,
      "rent": [
        12,
        60,
        180,
        500,
        700,
        900
      ],
      "mortgage": 80,
      "houseCost": 100
    },
    {
      "type": "transit",
      "name": "East Line",
      "group": "transit",
      "price": 200,
      "rent": [
        25,
        50,
        100,
        200
      ],
      "mortgage": 100
    },
    {
      "type": "property",
      "name": "Ember Street",
      "group": "orange",
      "price": 180,
      "rent": [
        14,
        70,
        200,
        550,
        750,
        950
      ],
      "mortgage": 90,
      "houseCost": 100
    },
    {
      "type": "civic",
      "name": "Civic Fund"
    },
    {
      "type": "property",
      "name": "Sunset Avenue",
      "group": "orange",
      "price": 180,
      "rent": [
        14,
        70,
        200,
        550,
        750,
        950
      ],
      "mortgage": 90,
      "houseCost": 100
    },
    {
      "type": "property",
      "name": "Canyon Road",
      "group": "orange",
      "price": 200,
      "rent": [
        16,
        80,
        220,
        600,
        800,
        1000
      ],
      "mortgage": 100,
      "houseCost": 100
    },
    {
      "type": "parking",
      "name": "Free Parking"
    },
    {
      "type": "property",
      "name": "Crimson Avenue",
      "group": "red",
      "price": 220,
      "rent": [
        18,
        90,
        250,
        700,
        875,
        1050
      ],
      "mortgage": 110,
      "houseCost": 150
    },
    {
      "type": "fortune",
      "name": "Fortune"
    },
    {
      "type": "property",
      "name": "Ruby Street",
      "group": "red",
      "price": 220,
      "rent": [
        18,
        90,
        250,
        700,
        875,
        1050
      ],
      "mortgage": 110,
      "houseCost": 150
    },
    {
      "type": "property",
      "name": "Scarlet Boulevard",
      "group": "red",
      "price": 240,
      "rent": [
        20,
        100,
        300,
        750,
        925,
        1100
      ],
      "mortgage": 120,
      "houseCost": 150
    },
    {
      "type": "transit",
      "name": "South Line",
      "group": "transit",
      "price": 200,
      "rent": [
        25,
        50,
        100,
        200
      ],
      "mortgage": 100
    },
    {
      "type": "property",
      "name": "Golden Avenue",
      "group": "yellow",
      "price": 260,
      "rent": [
        22,
        110,
        330,
        800,
        975,
        1150
      ],
      "mortgage": 130,
      "houseCost": 150
    },
    {
      "type": "property",
      "name": "Sunbeam Street",
      "group": "yellow",
      "price": 260,
      "rent": [
        22,
        110,
        330,
        800,
        975,
        1150
      ],
      "mortgage": 130,
      "houseCost": 150
    },
    {
      "type": "utility",
      "name": "Aqua Utility",
      "group": "utility",
      "price": 150,
      "rent": [],
      "mortgage": 75
    },
    {
      "type": "property",
      "name": "Amber Boulevard",
      "group": "yellow",
      "price": 280,
      "rent": [
        24,
        120,
        360,
        850,
        1025,
        1200
      ],
      "mortgage": 140,
      "houseCost": 150
    },
    {
      "type": "gojail",
      "name": "Go To Jail"
    },
    {
      "type": "property",
      "name": "Forest Avenue",
      "group": "green",
      "price": 300,
      "rent": [
        26,
        130,
        390,
        900,
        1100,
        1275
      ],
      "mortgage": 150,
      "houseCost": 200
    },
    {
      "type": "property",
      "name": "Pinecrest Street",
      "group": "green",
      "price": 300,
      "rent": [
        26,
        130,
        390,
        900,
        1100,
        1275
      ],
      "mortgage": 150,
      "houseCost": 200
    },
    {
      "type": "civic",
      "name": "Civic Fund"
    },
    {
      "type": "property",
      "name": "Emerald Boulevard",
      "group": "green",
      "price": 320,
      "rent": [
        28,
        150,
        450,
        1000,
        1200,
        1400
      ],
      "mortgage": 160,
      "houseCost": 200
    },
    {
      "type": "transit",
      "name": "West Line",
      "group": "transit",
      "price": 200,
      "rent": [
        25,
        50,
        100,
        200
      ],
      "mortgage": 100
    },
    {
      "type": "fortune",
      "name": "Fortune"
    },
    {
      "type": "property",
      "name": "Sapphire Avenue",
      "group": "navy",
      "price": 350,
      "rent": [
        35,
        175,
        500,
        1100,
        1300,
        1500
      ],
      "mortgage": 175,
      "houseCost": 200
    },
    {
      "type": "tax",
      "name": "Luxury Tax",
      "taxKind": "luxury",
      "amount": 100
    },
    {
      "type": "property",
      "name": "Crown Heights",
      "group": "navy",
      "price": 400,
      "rent": [
        50,
        200,
        600,
        1400,
        1700,
        2000
      ],
      "mortgage": 200,
      "houseCost": 200
    }
  ],
  "mega": [
    {
      "type": "go",
      "name": "GO"
    },
    {
      "type": "property",
      "name": "Maple Lane",
      "group": "brown",
      "price": 60,
      "rent": [
        2,
        10,
        30,
        90,
        160,
        250,
        750
      ],
      "mortgage": 30,
      "houseCost": 50
    },
    {
      "type": "civic",
      "name": "Civic Fund"
    },
    {
      "type": "property",
      "name": "Birch Row",
      "group": "brown",
      "price": 60,
      "rent": [
        4,
        20,
        60,
        180,
        320,
        450,
        950
      ],
      "mortgage": 30,
      "houseCost": 50
    },
    {
      "type": "property",
      "name": "Cedar Court",
      "group": "brown",
      "price": 80,
      "rent": [
        6,
        30,
        90,
        270,
        450,
        650,
        1650
      ],
      "mortgage": 40,
      "houseCost": 50
    },
    {
      "type": "tax",
      "name": "Income Tax",
      "taxKind": "income",
      "amount": 200
    },
    {
      "type": "transit",
      "name": "North Line",
      "group": "transit",
      "price": 200,
      "rent": [
        25,
        50,
        100,
        200
      ],
      "mortgage": 100
    },
    {
      "type": "property",
      "name": "Harbor Street",
      "group": "sky",
      "price": 100,
      "rent": [
        6,
        30,
        90,
        270,
        400,
        550,
        1050
      ],
      "mortgage": 50,
      "houseCost": 50
    },
    {
      "type": "property",
      "name": "Marina Avenue",
      "group": "sky",
      "price": 100,
      "rent": [
        6,
        30,
        90,
        270,
        400,
        550,
        1050
      ],
      "mortgage": 50,
      "houseCost": 50
    },
    {
      "type": "fortune",
      "name": "Fortune"
    },
    {
      "type": "utility",
      "name": "Gas Works",
      "group": "utility",
      "price": 150,
      "rent": [],
      "mortgage": 75
    },
    {
      "type": "property",
      "name": "Beacon Row",
      "group": "sky",
      "price": 100,
      "rent": [
        6,
        30,
        90,
        270,
        400,
        550,
        1550
      ],
      "mortgage": 50,
      "houseCost": 50
    },
    {
      "type": "property",
      "name": "Pier Walk",
      "group": "sky",
      "price": 120,
      "rent": [
        8,
        40,
        100,
        300,
        450,
        600,
        1600
      ],
      "mortgage": 60,
      "houseCost": 50
    },
    {
      "type": "jail",
      "name": "Jail / Just Visiting"
    },
    {
      "type": "auction",
      "name": "Auction"
    },
    {
      "type": "property",
      "name": "Rosewood Avenue",
      "group": "pink",
      "price": 140,
      "rent": [
        10,
        50,
        150,
        450,
        625,
        750,
        1250
      ],
      "mortgage": 70,
      "houseCost": 100
    },
    {
      "type": "property",
      "name": "Magnolia Street",
      "group": "pink",
      "price": 140,
      "rent": [
        10,
        50,
        150,
        450,
        625,
        750,
        1250
      ],
      "mortgage": 70,
      "houseCost": 100
    },
    {
      "type": "utility",
      "name": "Power Grid",
      "group": "utility",
      "price": 150,
      "rent": [],
      "mortgage": 75
    },
    {
      "type": "property",
      "name": "Camellia Court",
      "group": "pink",
      "price": 140,
      "rent": [
        10,
        50,
        150,
        450,
        625,
        750,
        1750
      ],
      "mortgage": 70,
      "houseCost": 100
    },
    {
      "type": "property",
      "name": "Garden Boulevard",
      "group": "pink",
      "price": 160,
      "rent": [
        12,
        60,
        180,
        500,
        700,
        900,
        1900
      ],
      "mortgage": 80,
      "houseCost": 100
    },
    {
      "type": "transit",
      "name": "East Line",
      "group": "transit",
      "price": 200,
      "rent": [
        25,
        50,
        100,
        200
      ],
      "mortgage": 100
    },
    {
      "type": "property",
      "name": "Ember Street",
      "group": "orange",
      "price": 180,
      "rent": [
        14,
        70,
        200,
        550,
        750,
        950,
        1450
      ],
      "mortgage": 90,
      "houseCost": 100
    },
    {
      "type": "civic",
      "name": "Civic Fund"
    },
    {
      "type": "property",
      "name": "Sunset Avenue",
      "group": "orange",
      "price": 180,
      "rent": [
        14,
        70,
        200,
        550,
        750,
        950,
        1450
      ],
      "mortgage": 90,
      "houseCost": 100
    },
    {
      "type": "property",
      "name": "Mesa Road",
      "group": "orange",
      "price": 200,
      "rent": [
        16,
        80,
        220,
        600,
        800,
        1000,
        2000
      ],
      "mortgage": 100,
      "houseCost": 100
    },
    {
      "type": "property",
      "name": "Canyon Road",
      "group": "orange",
      "price": 200,
      "rent": [
        16,
        80,
        220,
        600,
        800,
        1000,
        2000
      ],
      "mortgage": 100,
      "houseCost": 100
    },
    {
      "type": "parking",
      "name": "Free Parking"
    },
    {
      "type": "property",
      "name": "Crimson Avenue",
      "group": "red",
      "price": 220,
      "rent": [
        18,
        90,
        250,
        700,
        875,
        1050,
        1550
      ],
      "mortgage": 110,
      "houseCost": 150
    },
    {
      "type": "fortune",
      "name": "Fortune"
    },
    {
      "type": "property",
      "name": "Ruby Street",
      "group": "red",
      "price": 220,
      "rent": [
        18,
        90,
        250,
        700,
        875,
        1050,
        1550
      ],
      "mortgage": 110,
      "houseCost": 150
    },
    {
      "type": "property",
      "name": "Scarlet Boulevard",
      "group": "red",
      "price": 240,
      "rent": [
        20,
        100,
        300,
        750,
        925,
        1100,
        2100
      ],
      "mortgage": 120,
      "houseCost": 150
    },
    {
      "type": "property",
      "name": "Garnet Avenue",
      "group": "red",
      "price": 240,
      "rent": [
        20,
        100,
        300,
        750,
        925,
        1100,
        2100
      ],
      "mortgage": 120,
      "houseCost": 150
    },
    {
      "type": "bus",
      "name": "Bus Ticket"
    },
    {
      "type": "transit",
      "name": "South Line",
      "group": "transit",
      "price": 200,
      "rent": [
        25,
        50,
        100,
        200
      ],
      "mortgage": 100
    },
    {
      "type": "property",
      "name": "Golden Avenue",
      "group": "yellow",
      "price": 260,
      "rent": [
        22,
        110,
        330,
        800,
        975,
        1150,
        1650
      ],
      "mortgage": 130,
      "houseCost": 150
    },
    {
      "type": "property",
      "name": "Sunbeam Street",
      "group": "yellow",
      "price": 260,
      "rent": [
        22,
        110,
        330,
        800,
        975,
        1150,
        1650
      ],
      "mortgage": 130,
      "houseCost": 150
    },
    {
      "type": "utility",
      "name": "Aqua Utility",
      "group": "utility",
      "price": 150,
      "rent": [],
      "mortgage": 75
    },
    {
      "type": "property",
      "name": "Amber Boulevard",
      "group": "yellow",
      "price": 280,
      "rent": [
        24,
        120,
        360,
        850,
        1025,
        1200,
        2200
      ],
      "mortgage": 140,
      "houseCost": 150
    },
    {
      "type": "property",
      "name": "Citrine Court",
      "group": "yellow",
      "price": 280,
      "rent": [
        24,
        120,
        360,
        850,
        1025,
        1200,
        2200
      ],
      "mortgage": 140,
      "houseCost": 150
    },
    {
      "type": "gojail",
      "name": "Go To Jail"
    },
    {
      "type": "property",
      "name": "Forest Avenue",
      "group": "green",
      "price": 300,
      "rent": [
        26,
        130,
        390,
        900,
        1100,
        1275,
        1775
      ],
      "mortgage": 150,
      "houseCost": 200
    },
    {
      "type": "property",
      "name": "Pinecrest Street",
      "group": "green",
      "price": 300,
      "rent": [
        26,
        130,
        390,
        900,
        1100,
        1275,
        1775
      ],
      "mortgage": 150,
      "houseCost": 200
    },
    {
      "type": "property",
      "name": "Juniper Row",
      "group": "green",
      "price": 300,
      "rent": [
        26,
        130,
        390,
        900,
        1100,
        1275,
        2275
      ],
      "mortgage": 150,
      "houseCost": 200
    },
    {
      "type": "civic",
      "name": "Civic Fund"
    },
    {
      "type": "property",
      "name": "Emerald Boulevard",
      "group": "green",
      "price": 320,
      "rent": [
        28,
        150,
        450,
        1000,
        1200,
        1400,
        2400
      ],
      "mortgage": 160,
      "houseCost": 200
    },
    {
      "type": "transit",
      "name": "West Line",
      "group": "transit",
      "price": 200,
      "rent": [
        25,
        50,
        100,
        200
      ],
      "mortgage": 100
    },
    {
      "type": "fortune",
      "name": "Fortune"
    },
    {
      "type": "birthday",
      "name": "Birthday Gift"
    },
    {
      "type": "property",
      "name": "Sapphire Avenue",
      "group": "navy",
      "price": 350,
      "rent": [
        35,
        175,
        500,
        1100,
        1300,
        1500,
        2000
      ],
      "mortgage": 175,
      "houseCost": 200
    },
    {
      "type": "property",
      "name": "Velvet Row",
      "group": "navy",
      "price": 350,
      "rent": [
        35,
        175,
        500,
        1100,
        1300,
        1500,
        2000
      ],
      "mortgage": 175,
      "houseCost": 200
    },
    {
      "type": "tax",
      "name": "Luxury Tax",
      "taxKind": "luxury",
      "amount": 100
    },
    {
      "type": "property",
      "name": "Crown Heights",
      "group": "navy",
      "price": 400,
      "rent": [
        50,
        200,
        600,
        1400,
        1700,
        2000,
        3000
      ],
      "mortgage": 200,
      "houseCost": 200
    }
  ]
};
  return { BOARDS: BOARDS, GROUP_COLORS: GROUP_COLORS };
});
