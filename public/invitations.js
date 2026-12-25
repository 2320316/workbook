'use strict';
const Invitations = (() => {
  const key = 'tt-invitation';
  const valid = (s) => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
  const urlFor = (token) => location.origin + '/join#invite=' + token;
  function parse(raw) {
    const text = String(raw || '').trim();
    if (valid(text)) return text;
    let u;
    try {
      u = new URL(text);
    } catch {
      return null;
    }
    if (
      u.origin !== location.origin ||
      !['/teams.html', '/join', '/invite.html'].includes(u.pathname)
    )
      return null;
    const token = new URLSearchParams(u.hash.slice(1)).get('invite');
    return valid(token) ? token : null;
  }
  function remember(token) {
    try {
      if (valid(token)) sessionStorage.setItem(key, token);
      else sessionStorage.removeItem(key);
    } catch {}
  }
  function resume() {
    try {
      return parse(sessionStorage.getItem(key));
    } catch {
      return null;
    }
  }
  function draw(canvas, link) {
    const qr = qrcode(0, 'M');
    qr.addData(link);
    qr.make();
    const n = qr.getModuleCount(),
      unit = 12;
    canvas.width = canvas.height = (n + 8) * unit;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#172312';
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++)
        if (qr.isDark(y, x)) ctx.fillRect((x + 4) * unit, (y + 4) * unit, unit, unit);
  }
  // Start the write during the original user activation. WebKit accepts a promise for the Blob.
  function copyGenerated(promise) {
    const clipboard = navigator.clipboard;
    if (clipboard?.write && window.ClipboardItem) {
      const blob = promise.then((link) => new Blob([link], { type: 'text/plain' }));
      blob.catch(() => {});
      try {
        return clipboard.write([new ClipboardItem({ 'text/plain': blob })]).then(
          () => true,
          () => promise.then(copy, () => false),
        );
      } catch {}
    }
    return promise.then(copy, () => false);
  }
  async function copy(link) {
    try {
      await navigator.clipboard.writeText(link);
      return true;
    } catch {
      return false;
    }
  }
  let decoder;
  function loadDecoder() {
    if (!decoder)
      decoder = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = '/vendor/jsQR.js';
        script.onload = () => resolve(window.jsQR);
        script.onerror = () => {
          decoder = null;
          reject(Error('Unable to load scanner. Paste the invitation link instead.'));
        };
        document.head.append(script);
      });
    return decoder;
  }
  function scanner(dialog, onLink) {
    const video = dialog.querySelector('video'),
      status = dialog.querySelector('.scan-state');
    const canvas = document.createElement('canvas'),
      ctx = canvas.getContext('2d', { willReadFrequently: true });
    let stream,
      timer,
      closed = false;
    function stop() {
      closed = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
      window.removeEventListener('pagehide', stop);
      observer.disconnect();
    }
    const observer = new MutationObserver(() => {
      if (!dialog.open || !video.isConnected) stop();
    });
    observer.observe(dialog, {
      attributes: true,
      attributeFilter: ['open'],
      childList: true,
      subtree: true,
    });
    window.addEventListener('pagehide', stop);
    function accept(raw) {
      const token = parse(raw);
      if (!token) {
        status.textContent = 'Use a valid invitation from this TakalTally website.';
        return;
      }
      if (closed) return;
      stop();
      onLink(token);
    }
    const decodeImage = async (source, w, h) => {
      const decode = await loadDecoder();
      if (closed || !w || !h) return;
      const scale = Math.min(1, 1100 / Math.max(w, h));
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      return decode(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'dontInvert' })
        ?.data;
    };
    const check = async () => {
      if (closed) return;
      try {
        const data = await decodeImage(video, video.videoWidth, video.videoHeight);
        if (data) accept(data);
        if (!closed) timer = setTimeout(check, 240);
      } catch {
        status.textContent = 'Scanner unavailable. Paste your invitation link.';
        stream?.getTracks().forEach((t) => t.stop());
      }
    };
    const upload = dialog.querySelector('.qr-upload');
    dialog.querySelector('.pick-image').onclick = () => upload.click();
    upload.onchange = async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        status.textContent = 'Reading QR image…';
        const image = await createImageBitmap(file);
        const data = await decodeImage(image, image.width, image.height);
        image.close();
        if (data) accept(data);
        else status.textContent = 'No QR found. Choose a clearer image or paste the link.';
      } catch {
        status.textContent = 'Could not read this image. Try a screenshot or paste the link.';
      }
    };
    dialog.querySelector('.start-camera').onclick = async (e) => {
      e.currentTarget.disabled = true;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (closed) {
          stop();
          return;
        }
        video.srcObject = stream;
        video.hidden = false;
        await video.play();
        status.textContent = 'Center the QR code in the camera view.';
        check();
      } catch {
        stream?.getTracks().forEach((t) => t.stop());
        video.hidden = true;
        status.textContent = 'Camera unavailable. Choose an image or paste the link.';
        dialog.querySelector('.start-camera')?.removeAttribute('disabled');
      }
    };
    return accept;
  }
  function scanFields() {
    return `<div class="scan-picker">
      <video hidden playsinline muted></video>
      <div class="scan-methods">
        <button class="start-camera primary" type="button"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 7h4l2-3h6l2 3h4v13H3Z"/><circle cx="12" cy="13" r="4"/></svg>Use camera</button>
        <button type="button" class="pick-image"><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m3 18 5-5 3 3 5-6 5 6"/></svg>Choose QR image</button>
      </div>
      <input hidden class="qr-upload" type="file" accept="image/*" aria-label="QR image">
      <p role="status" class="scan-state">Images stay on this device. You can also paste a link below.</p>
    </div><label>Invitation link<input name="link" autocomplete="off" placeholder="Paste a TakalTally invitation"></label>`;
  }
  return { parse, remember, resume, urlFor, draw, copy, copyGenerated, scanner, scanFields };
})();
