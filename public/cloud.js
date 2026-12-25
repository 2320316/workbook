'use strict';
const sharedId = new URLSearchParams(location.search).get('team');
let sharedTitle = '',
  version = 0,
  savedMenu = '',
  writing = false,
  blocked = false;
async function kitchen(action, payload = {}) {
  let response, result;
  try {
    response = await fetch('/api/kitchen', {
      method: 'POST',
      credentials: action === 'rightsRequest' ? 'omit' : 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-Marketlist': '1' },
      body: JSON.stringify({ action, payload }),
    });
    result = await response.json();
  } catch {
    throw Error('Cannot reach the team service. Check the connection and retry.');
  }
  if (!response.ok) {
    const e = Error(result.error || 'Unable to complete that request.');
    e.status = response.status;
    throw e;
  }
  return result;
}
function dirty() {
  return !!m && savedMenu !== JSON.stringify(m);
}
function pauseSync(message) {
  blocked = true;
  $('save-state').textContent = 'Team saving paused';
  warn(message + ' Export your changes before reloading.');
}
async function saveShared() {
  if (writing || blocked || !version || !dirty()) return;
  writing = true;
  $('save-state').textContent = 'Saving to team…';
  try {
    while (dirty() && !blocked) {
      const sent = JSON.stringify(m);
      const update = await kitchen('save', {
        team: sharedId,
        revision: version,
        menu: JSON.parse(sent),
      });
      version = update.revision;
      savedMenu = sent;
    }
    if (!blocked) $('save-state').textContent = 'Saved to ' + sharedTitle + ' · v' + version;
  } catch (e) {
    pauseSync(e.message);
  } finally {
    writing = false;
  }
}
async function openShared() {
  $('new-menu').hidden = $('files').hidden = $('backup').hidden = true;
  $('home').onclick = () => location.assign('teams.html');
  $('save-state').textContent = 'Opening team…';
  try {
    const data = await kitchen('load', { team: sharedId });
    if (!data.menu) {
      location.replace('teams.html?open=' + encodeURIComponent(sharedId));
      return;
    }
    db = validateWorkspace({ version: 2, active: data.menu.id, menus: [data.menu], library: [] });
    activate(db.active);
    view = 'menu';
    sharedTitle = data.title;
    version = data.revision;
    savedMenu = JSON.stringify(m);
    $('save-state').textContent = 'Saved to ' + sharedTitle + ' · v' + version;
    $('backup').hidden = false;
    render();
    window.addEventListener('beforeunload', (event) => {
      if (writing || dirty()) {
        event.preventDefault();
        event.returnValue = true;
      }
    });
    let checking = false;
    async function check() {
      if (checking || writing || blocked || dirty() || document.hidden || modal.open) return;
      checking = true;
      try {
        const latest = await kitchen('version', { team: sharedId });
        if (writing || dirty() || modal.open || blocked) return;
        if (!['owner', 'editor'].includes(latest.access)) {
          location.replace('teams.html');
          return;
        }
        if (latest.revision > version) {
          const fresh = await kitchen('load', { team: sharedId });
          if (writing || dirty() || modal.open || fresh.revision <= version) return;
          if (!fresh.menu) {
            location.replace('teams.html');
            return;
          }
          db = validateWorkspace({
            version: 2,
            active: fresh.menu.id,
            menus: [fresh.menu],
            library: [],
          });
          activate(db.active);
          version = fresh.revision;
          savedMenu = JSON.stringify(m);
          past.length = 0;
          $('save-state').textContent = 'Team updated · v' + version;
          render();
          toast('Loaded team changes');
        }
      } catch (e) {
        if (e.status === 401 || e.status === 403) {
          location.replace('teams.html');
          return;
        }
        $('save-state').textContent = 'Waiting for a connection';
      } finally {
        checking = false;
      }
    }
    setInterval(check, 15000);
    window.addEventListener('focus', check);
  } catch (e) {
    warn(e.message + ' Open Teams to check your access.');
    $('save-state').textContent = 'Team unavailable';
  }
}

// Shared by the full planner and the shopper-only team view.
function directionsPrompt(destination, show, onPosition) {
  const base = new URL('https://www.google.com/maps/dir/');
  base.searchParams.set('api', '1');
  base.searchParams.set('destination', destination);
  show(
    'Directions',
    `<strong>${h(destination)}</strong>
    <p class="hint">Choose a starting point. GPS is optional and stays in memory. Opening Maps shares the destination and any selected starting point with Google.</p>
    <div class="actions">
      <button type="button" class="primary" id="route-gps">Use my location</button>
      <a id="route-link" class="link" target="_blank" rel="noopener noreferrer" href="${h(base.href)}">Choose in Google Maps</a>
    </div>
    <p id="route-status" role="status" class="hint"></p>`,
    '',
    null,
  );
  const gps = $('route-gps'),
    link = $('route-link'),
    status = $('route-status');
  const current = () => gps.isConnected && gps.closest('dialog')?.open;
  gps.onclick = () => {
    const unavailable = () => {
      if (!current()) return;
      status.textContent = 'Location unavailable. Choose a starting point in Google Maps instead.';
      gps.disabled = false;
    };
    if (!navigator.geolocation) return unavailable();
    status.textContent = 'Finding your location…';
    gps.disabled = true;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!current()) return;
        const point = { lat: coords.latitude, lng: coords.longitude };
        base.searchParams.set('origin', point.lat.toFixed(4) + ',' + point.lng.toFixed(4));
        link.href = base.href;
        link.textContent = 'Open in Google Maps';
        link.classList.add('primary');
        gps.hidden = true;
        status.textContent = 'Your current location is ready as the starting point.';
        link.focus();
        onPosition?.(point);
      },
      unavailable,
      { timeout: 10000, maximumAge: 120000 },
    );
  };
}
