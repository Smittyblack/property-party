/* Relay client. The relay is deliberately dumb: rooms + JSON message
   forwarding, zero game logic. The same client works in both homes:

   - TIH (internethub.co/app/<slug>/...): the platform party relay at
     /api/party — POST /api/party/rooms {"app_slug": "<slug>"},
     GET  /api/party/rooms/<code>/events?client=<id>&role=host|player,
     POST /api/party/rooms/<code>/messages.
   - Local couch play: server.py emulates the same contract at /api.

   Creating a room returns a host_secret. Only the host page ever sees
   it: it proves host-originated messages (X-Party-Host-Secret header)
   and the host SSE stream (&host_secret= query param, because
   EventSource cannot set headers). Player pages never hold it, so a
   player cannot spoof the host or broadcast to the room. */
(function () {
  'use strict';

  var isTIH = location.pathname.indexOf('/app/') === 0 ||
    location.hostname === 'internethub.co' ||
    location.hostname.slice(-15) === '.internethub.co';

  /* Optional origin/prefix override (e.g. a staging relay host). The
     /api/party vs /api path is still chosen by hosting detection. */
  var PREFIX = (window.PARTY_RELAY_BASE || '').replace(/\/$/, '');
  var API = PREFIX + (isTIH ? '/api/party' : '/api');

  var hostSecret = null;   // module copy, set by createRoom()
  var hostRoom = null;

  function appSlug() {
    var m = location.pathname.match(/^\/app\/([^/]+)\//);
    return m ? decodeURIComponent(m[1]) : 'property-party';
  }

  function storeSecret(room, secret) {
    hostRoom = room;
    hostSecret = secret || null;
    try {
      if (secret) sessionStorage.setItem('pp-host-secret:' + room, secret);
    } catch (e) { /* private mode etc. — module copy still works */ }
  }

  function secretFor(room) {
    if (hostSecret && room === hostRoom) return hostSecret;
    try {
      return sessionStorage.getItem('pp-host-secret:' + room);
    } catch (e) {
      return null;
    }
  }

  /* Returns the room code (host.js contract). The host_secret from the
     response is kept here + in sessionStorage, never handed to game
     code. */
  function createRoom() {
    return fetch(API + '/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ app_slug: appSlug() })
    })
      .then(function (r) { if (!r.ok) throw new Error('relay ' + r.status); return r.json(); })
      .then(function (j) {
        storeSecret(j.room, j.host_secret);
        return j.room;
      });
  }

  function connect(room, clientId, role, onMessage, onOpen) {
    var url = API + '/rooms/' + encodeURIComponent(room) +
      '/events?client=' + encodeURIComponent(clientId) +
      '&role=' + encodeURIComponent(role);
    if (role === 'host') {
      var secret = secretFor(room);
      if (secret) url += '&host_secret=' + encodeURIComponent(secret);
    }
    var es = new EventSource(url);
    es.onopen = function () { if (onOpen) onOpen(); };
    es.onmessage = function (ev) {
      try { onMessage(JSON.parse(ev.data)); } catch (e) { /* ignore junk */ }
    };
    return es;
  }

  function send(room, msg) {
    var headers = { 'Content-Type': 'application/json' };
    /* Host-originated = from the host, or addressed anywhere other
       than the host ("all" / a specific client). Those require the
       secret; plain player->host intents never carry it. */
    var hostOriginated = msg.from === 'host' || msg.to !== 'host';
    if (hostOriginated) {
      var secret = secretFor(room);
      if (secret) headers['X-Party-Host-Secret'] = secret;
    }
    return fetch(API + '/rooms/' + encodeURIComponent(room) + '/messages', {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(msg)
    }).catch(function () { /* host will resync on next broadcast */ });
  }

  function health() {
    return fetch(API + '/health')
      .then(function (r) { if (!r.ok) throw new Error('relay ' + r.status); return r.json(); });
  }

  window.PartyRelay = {
    createRoom: createRoom,
    connect: connect,
    send: send,
    health: health,
    isTIH: function () { return isTIH; },
    appSlug: appSlug
  };
})();
