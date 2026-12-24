'use strict';
function scanInvite() {
  let accept;
  modal('Scan QR code', Invitations.scanFields(), 'Open invitation', (d) => accept(d.link));
  accept = Invitations.scanner(sheet, (token) => {
    sheet.close();
    Invitations.remember(token);
    invitation = token;
    history.replaceState(null, '', '/join');
    performLoadInvite();
  });
}
async function performLoadInvite() {
  try {
    await start();
  } catch (e) {
    problem(e);
  }
}
function chooseInvite(t) {
  modal(
    'Invite to ' + t.title,
    `<label>Role<select name="access">${roleOptions('viewer')}</select></label>
 <p class="compact" id="role-summary"></p>
 <label>Invitation type<select name="kind"><option value="one">One person · 30 minutes</option><option value="group">Group · up to 24 hours</option></select></label>
 <div id="group-options" hidden><label>Member limit<input name="seats" type="number" value="10" min="2" max="100" required disabled></label>
 <label class="terms-check"><input type="checkbox" name="approval" checked>Approve each request</label></div>
 <p class="compact">Invite creates a QR code and copies the invitation link.</p>`,
    'Invite',
    (d) =>
      generateInvite(t, {
        access: d.access,
        seats: d.kind === 'group' ? +d.seats : 1,
        approval: !!d.approval,
      }),
  );
  const fields = $('task').elements;
  fields.kind.onchange = () => {
    fields.seats.disabled = $('group-options').hidden = fields.kind.value !== 'group';
  };
  fields.access.onchange = () =>
    ($('role-summary').textContent = {
      viewer: 'See dishes and quantities.',
      editor: 'Edit the menu, recipes and costs.',
      shopper: 'See the shopping list and record purchases.',
    }[fields.access.value]);
  fields.access.onchange();
}
async function generateInvite(t, settings, replace) {
  const promise = kitchen('invite', { team: t.id, ...settings, replace });
  const copied = Invitations.copyGenerated(promise.then((data) => Invitations.urlFor(data.token)));
  const data = await promise;
  const link = Invitations.urlFor(data.token);
  const tell = (text) => {
    if ($('invite-state')) $('invite-state').textContent = text;
  };
  const copyAgain = async () => {
    const ok = await Invitations.copy(link);
    const field = $('invite-link');
    if (!field) return;
    field.hidden = false;
    if (!ok) {
      field.focus();
      field.select();
    }
    tell(ok ? 'Invitation link copied.' : 'Link selected. Use your device’s Copy action.');
  };
  const share = async () => {
    if (!navigator.share) {
      await copyAgain();
      const fallback = $('share-fallback');
      if (fallback) fallback.hidden = false;
      return;
    }
    try {
      await navigator.share({
        title: 'Join my team on TakalTally',
        text: 'Join my team on TakalTally',
        url: link,
      });
    } catch (e) {
      if (e.name !== 'AbortError') await copyAgain();
    }
  };
  const download = () => {
    const a = document.createElement('a');
    a.href = $('invite-qr').toDataURL('image/png');
    a.download = 'TakalTally-invitation.png';
    a.click();
  };
  const renew = () =>
    modal(
      'Regenerate invitation?',
      '<p>The current link and QR code will stop working. Outstanding requests for this link will be cleared. Current members keep their access.</p>',
      'Regenerate invitation',
      () => generateInvite(t, settings, data.digest),
    );
  const revoke = () =>
    modal(
      'Revoke invitation?',
      '<p>Disable this link and QR code and clear pending requests for it. Current members keep their access.</p>',
      'Revoke invitation',
      async () => {
        await kitchen('revoke', { team: t.id, digest: data.digest });
        sheet.close();
        await start();
        flash('Invitation revoked');
      },
      true,
    );
  modal(
    'Team invitation',
    `<div class="invite-card">
 <h3>${h(t.title)}</h3><p class="compact">${h(settings.access)} · ${data.seats === 1 ? 'Single use' : data.seats + ' places' + (data.approval ? ' · Approval required' : '')}</p>
 <canvas id="invite-qr" role="img" aria-label="Scan to join ${h(t.title)}"></canvas>
 <p class="compact">Expires ${h(time(data.expires))}</p><p role="status" id="invite-state">Copying invitation link…</p>
 <div class="qr-buttons">${button('Invitation link', copyAgain, 'primary')}${button('Share', share, 'tint')}</div>
 <input id="invite-link" aria-label="Invitation link" readonly hidden value="${h(link)}">
 <p id="share-fallback" hidden>Paste the link in a chat or <a href="mailto:?subject=Join%20my%20TakalTally%20team&amp;body=${encodeURIComponent(link)}">share by email</a>.</p>
 <div class="qr-options">${button('Download QR code', download, 'plain')}${button('Regenerate invitation', renew, 'plain')}${button('Revoke invitation', revoke, 'plain danger')}</div></div>`,
    '',
    null,
  );
  const canvas = $('invite-qr');
  try {
    Invitations.draw(canvas, link);
  } catch {
    canvas.hidden = true;
    $('invite-link').hidden = false;
  }
  copied.then((ok) => {
    if (!canvas.isConnected) return;
    if (!ok) $('invite-link').hidden = false;
    tell(ok ? 'Invitation link copied.' : 'Tap Invitation link to copy, or select it below.');
  });
}
