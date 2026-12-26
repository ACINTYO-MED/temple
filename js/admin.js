/* Admin page: Firebase login, then uploads to GitHub.
   Who may log in is managed in Firebase console → Authentication → Users.
   The GitHub key is saved once in the Firebase Realtime Database (config/github)
   and used by every logged-in admin; see database.rules.json. */

import { firebaseConfig } from './firebase-config.js';

const FIREBASE = 'https://www.gstatic.com/firebasejs/13.5.1';
const REPO = 'ACINTYO-MED/temple';
const BRANCH = 'main';
const API = `https://api.github.com/repos/${REPO}`;
const KEY_STORE = 'temple-upload-key';
const MAX_VIDEO_MB = 50;
const WARN_VIDEO_MB = 25;
const MAX_IMAGE_SIDE = 1600;
const VIDEO_NAME = /\.(mp4|m4v|webm|mov|3gp)$/i;
const PHOTO_NAME = /\.(jpe?g|png|webp|gif|heic|heif)$/i;

const $ = (selector) => document.querySelector(selector);

let fb = {};
let auth;
let db;
let githubToken = '';
let keyWhere = '';
let queue = [];
let busy = false;

/* ---------- small helpers ---------- */

const setStatus = (el, text, kind = '') => {
  el.className = `status ${kind}`.trim();
  el.textContent = text;
  // On a phone the message can be below the screen; bring problems into view.
  if (kind === 'error' && text && el.offsetParent) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
};

const formatMB = (bytes) => `${(bytes / 1048576).toFixed(1)} MB`;
const today = () => new Date().toISOString().slice(0, 10);

const makeStamp = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 6);
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${rand}`;
};

const authMessage = (err) => ({
  'auth/invalid-credential': 'ఈమెయిల్ లేదా పాస్‌వర్డ్ తప్పు.',
  'auth/wrong-password': 'ఈమెయిల్ లేదా పాస్‌వర్డ్ తప్పు.',
  'auth/user-not-found': 'ఈమెయిల్ లేదా పాస్‌వర్డ్ తప్పు.',
  'auth/invalid-email': 'ఈమెయిల్ సరిగా లేదు.',
  'auth/missing-email': 'ముందు ఈమెయిల్ రాయండి.',
  'auth/too-many-requests': 'చాలా సార్లు ప్రయత్నించారు. కొంతసేపు ఆగి మళ్లీ ప్రయత్నించండి.',
  'auth/network-request-failed': 'ఇంటర్నెట్ కనెక్షన్ చూడండి.',
  'auth/user-disabled': 'ఈ ఖాతా నిలిపివేయబడింది.',
  'auth/operation-not-allowed': 'Firebase లో Email/Password లాగిన్ ఆన్ చేయలేదు.',
}[err.code] || `సమస్య వచ్చింది: ${err.message}`);

const githubMessage = (err) => {
  if (err.noKey) return 'GitHub కీ లేదు. "సెట్టింగ్స్" లో కీ పెట్టండి.';
  if (err.status === 401) return 'GitHub కీ పనిచేయడం లేదు (గడువు ముగిసి ఉండవచ్చు). "సెట్టింగ్స్" లో కొత్త కీ పెట్టండి.';
  if (err.status === 403 || err.status === 404) return 'GitHub కీకి అనుమతి లేదు. కీలో "temple" రిపాజిటరీ, Contents: Read and write ఉన్నాయో చూడండి.';
  if (err.status === 413 || err.status === 422) return `GitHub ఈ ఫైల్‌ను తీసుకోలేదు (${err.detail || err.status}). ఫైల్ చిన్నదిగా చేసి మళ్లీ ప్రయత్నించండి.`;
  if (err.network) return 'ఇంటర్నెట్ కనెక్షన్ చూసి మళ్లీ ప్రయత్నించండి.';
  return err.message;
};

/* ---------- screens ---------- */

const SCREENS = ['#setup-panel', '#login-panel', '#key-panel', '#app'];
const showOnly = (screen) => SCREENS.forEach((id) => { $(id).hidden = id !== screen; });

function openTab(name) {
  document.querySelectorAll('.tab').forEach((tab) => tab.classList.toggle('is-active', tab.dataset.tab === name));
  document.querySelectorAll('.tab-panel').forEach((panel) => { panel.hidden = panel.id !== `tab-${name}`; });
  if (name === 'uploaded') loadUploaded();
}

document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => openTab(tab.dataset.tab)));

// Eye button: show or hide what is typed in a password box.
document.querySelectorAll('.pw-toggle').forEach((button) => button.addEventListener('click', () => {
  const input = document.getElementById(button.dataset.target);
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  button.setAttribute('aria-pressed', String(show));
  button.setAttribute('aria-label', show ? 'దాచు' : 'చూపించు');
  input.focus();
}));

/* ---------- Firebase login ---------- */

async function boot() {
  if (!firebaseConfig.apiKey) {
    $('#boot-status').hidden = true;
    showOnly('#setup-panel');
    return;
  }
  try {
    const [appModule, authModule, databaseModule] = await Promise.all([
      import(`${FIREBASE}/firebase-app.js`),
      import(`${FIREBASE}/firebase-auth.js`),
      import(`${FIREBASE}/firebase-database.js`),
    ]);
    fb = { ...appModule, ...authModule, ...databaseModule };
    const app = fb.initializeApp(firebaseConfig);
    auth = fb.getAuth(app);
    if (firebaseConfig.databaseURL) {
      try { db = fb.getDatabase(app); } catch { db = null; }
    }
    fb.onAuthStateChanged(auth, (user) => { onUser(user); });
  } catch {
    setStatus($('#boot-status'), 'Firebase లోడ్ కాలేదు. ఇంటర్నెట్ కనెక్షన్ చూసి పేజీని రీఫ్రెష్ చేయండి.', 'error');
  }
}

const withTimeout = (promise, ms) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'timeout' })), ms)),
]);

/* ---------- GitHub key: saved once in Firebase, used by every admin ----------
   Firebase Realtime Database, path config/github (free plan, no card needed).
   If the database is not created yet, the key is kept on this device instead,
   so uploads still work. */

const sharedKeyRef = () => fb.ref(db, 'config/github');

let sharedProblem = '';

// Why the Firebase database could not be used, in plain words.
const databaseProblem = (err) => {
  if (!db) return 'Firebase డేటాబేస్ చిరునామా (databaseURL) config లో లేదు.';
  const text = `${err && (err.code || '')} ${err && (err.message || '')}`.toLowerCase();
  if (text.includes('permission')) return 'Firebase డేటాబేస్ అనుమతి ఇవ్వలేదు: Realtime Database → Rules లో database.rules.json పేస్ట్ చేసి Publish చేయండి.';
  if (text.includes('timeout')) return 'Firebase డేటాబేస్ స్పందించలేదు. డేటాబేస్ తయారు చేశారో, చిరునామా సరైనదో చూడండి.';
  return `Firebase డేటాబేస్ సమస్య: ${(err && err.message) || 'తెలియదు'}`;
};

async function readSharedKey() {
  if (!db) return { ok: false, token: '', problem: databaseProblem() };
  try {
    const snapshot = await withTimeout(fb.get(sharedKeyRef()), 10000);
    return { ok: true, token: (snapshot.exists() && snapshot.val().token) || '' };
  } catch (err) {
    return { ok: false, token: '', problem: databaseProblem(err) };
  }
}

async function saveSharedKey(token) {
  if (!db) {
    sharedProblem = databaseProblem();
    return false;
  }
  try {
    await withTimeout(fb.set(sharedKeyRef(), {
      token, updatedAt: fb.serverTimestamp(), updatedBy: auth.currentUser.email,
    }), 10000);
    sharedProblem = '';
    return true;
  } catch (err) {
    sharedProblem = databaseProblem(err);
    return false;
  }
}

function useKey(token, where) {
  githubToken = token;
  keyWhere = where;
  $('#key-where').textContent = where === 'shared'
    ? '✓ GitHub కీ Firebase లో సేవ్ అయి ఉంది. అందరు అడ్మిన్లు ఏ పరికరం నుండైనా కీ లేకుండా అప్‌లోడ్ చేయవచ్చు.'
    : 'GitHub కీ ఈ పరికరంలో మాత్రమే ఉంది, Firebase లో సేవ్ కాలేదు.';
  $('#key-share').hidden = where === 'shared';
  setStatus($('#share-status'), where === 'shared' ? '' : sharedProblem, where === 'shared' ? '' : 'error');
}

async function onUser(user) {
  $('#who').hidden = !user;
  $('#logout').hidden = !user;
  if (!user) {
    $('#boot-status').hidden = true;
    showOnly('#login-panel');
    return;
  }
  $('#who').textContent = user.email;
  showOnly(null);
  $('#boot-status').hidden = false;
  setStatus($('#boot-status'), 'లోడ్ అవుతోంది…');

  const shared = await readSharedKey();
  sharedProblem = shared.problem || '';
  const deviceKey = localStorage.getItem(KEY_STORE) || '';
  $('#boot-status').hidden = true;

  if (shared.token) {
    useKey(shared.token, 'shared');
    localStorage.removeItem(KEY_STORE);
  } else if (deviceKey) {
    // A key saved on this device earlier: share it so other admins need nothing.
    if (shared.ok && await saveSharedKey(deviceKey)) {
      localStorage.removeItem(KEY_STORE);
      useKey(deviceKey, 'shared');
    } else {
      useKey(deviceKey, 'device');
    }
  } else {
    githubToken = '';
    showOnly('#key-panel');
    return;
  }
  showOnly('#app');
  openTab('upload');
}

$('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const status = $('#login-status');
  setStatus(status, 'లాగిన్ అవుతోంది…');
  try {
    await fb.signInWithEmailAndPassword(auth, $('#login-email').value.trim(), $('#login-password').value);
    $('#login-password').value = '';
    $('#login-password').type = 'password';
    setStatus(status, '');
  } catch (err) {
    setStatus(status, authMessage(err), 'error');
  }
});

$('#forgot').addEventListener('click', async () => {
  const status = $('#login-status');
  const email = $('#login-email').value.trim();
  if (!email) {
    setStatus(status, 'ముందు పైన మీ ఈమెయిల్ రాసి, తర్వాత ఇది నొక్కండి.', 'error');
    return;
  }
  try {
    await fb.sendPasswordResetEmail(auth, email);
    setStatus(status, 'ఈ ఈమెయిల్‌కు ఖాతా ఉంటే, పాస్‌వర్డ్ మార్చే లింక్ పంపాము. ఈమెయిల్ (Spam కూడా) చూడండి.', 'success');
  } catch (err) {
    setStatus(status, authMessage(err), 'error');
  }
});

$('#logout').addEventListener('click', () => fb.signOut(auth));

$('#key-save').addEventListener('click', async () => {
  const status = $('#key-status');
  const token = $('#key-input').value.trim();
  if (!token) {
    setStatus(status, 'ముందు కీని పేస్ట్ చేయండి.', 'error');
    return;
  }
  setStatus(status, 'కీని చెక్ చేస్తున్నాం…');
  try {
    const response = await fetch(API, { headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` } });
    if (!response.ok) throw Object.assign(new Error('GitHub'), { status: response.status });
  } catch (err) {
    setStatus(status, githubMessage(err.status ? err : Object.assign(err, { network: true })), 'error');
    return;
  }
  setStatus(status, 'సేవ్ చేస్తున్నాం…');
  if (await saveSharedKey(token)) {
    localStorage.removeItem(KEY_STORE);
    useKey(token, 'shared');
  } else {
    localStorage.setItem(KEY_STORE, token);
    useKey(token, 'device');
  }
  $('#key-input').value = '';
  setStatus(status, '');
  showOnly('#app');
  openTab('upload');
  setStatus($('#upload-status'), keyWhere === 'shared'
    ? 'కీ సేవ్ అయింది. ఇకపై అందరు అడ్మిన్లు ఏ పరికరం నుండైనా నేరుగా అప్‌లోడ్ చేయవచ్చు.'
    : `కీ ఈ పరికరంలో మాత్రమే సేవ్ అయింది. ${sharedProblem}`, keyWhere === 'shared' ? 'success' : 'error');
});

// Try again to move this device's key into Firebase, and say why if it fails.
$('#key-share').addEventListener('click', async () => {
  setStatus($('#share-status'), 'Firebase లో సేవ్ చేస్తున్నాం…');
  if (await saveSharedKey(githubToken)) {
    localStorage.removeItem(KEY_STORE);
    useKey(githubToken, 'shared');
    setStatus($('#share-status'), 'Firebase లో సేవ్ అయింది.', 'success');
  } else {
    useKey(githubToken, 'device');
  }
});

$('#key-change').addEventListener('click', () => showOnly('#key-panel'));

/* ---------- GitHub API ---------- */

const githubHeaders = () => {
  if (!githubToken) throw Object.assign(new Error('no key'), { noKey: true });
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${githubToken}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
};

async function gh(path, options = {}) {
  const headers = githubHeaders();
  let response;
  try {
    response = await fetch(API + path, {
      ...options,
      cache: 'no-store',
      headers: { ...headers, ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
    });
  } catch {
    throw Object.assign(new Error('network'), { network: true });
  }
  if (!response.ok) {
    let detail = '';
    try { detail = (await response.json()).message; } catch { /* no body */ }
    throw Object.assign(new Error(`GitHub ${response.status}`), { status: response.status, detail });
  }
  return response.status === 204 ? null : response.json();
}

// Build GitHub's {"encoding":"base64","content":"…"} request as a Blob, encoding the
// file a few MB at a time, so a phone never holds a whole video as one huge string.
async function blobRequestBody(blob, chunkSize = 3 * 1024 * 1024) {
  const step = chunkSize - (chunkSize % 3); // a multiple of 3 keeps the base64 pieces joinable
  const parts = ['{"encoding":"base64","content":"'];
  for (let offset = 0; offset < blob.size; offset += step) {
    const bytes = new Uint8Array(await blob.slice(offset, offset + step).arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    parts.push(btoa(binary));
  }
  parts.push('"}');
  return new Blob(parts, { type: 'application/json' });
}

// Upload one file's bytes; reports progress so big videos show movement.
async function createBlob(blob, onProgress) {
  const headers = githubHeaders();
  const body = await blobRequestBody(blob);
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API}/git/blobs`);
    Object.entries(headers).forEach(([name, value]) => xhr.setRequestHeader(name, value));
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.upload.onprogress = (event) => { if (event.lengthComputable && onProgress) onProgress(event.loaded / event.total); };
    xhr.onload = () => {
      if (xhr.status === 201) return resolve(JSON.parse(xhr.responseText).sha);
      let detail = '';
      try { detail = JSON.parse(xhr.responseText).message; } catch { /* no body */ }
      return reject(Object.assign(new Error(`GitHub ${xhr.status}`), { status: xhr.status, detail }));
    };
    xhr.onerror = () => reject(Object.assign(new Error('network'), { network: true }));
    xhr.send(body);
  });
}

async function readMedia(ref) {
  try {
    const file = await gh(`/contents/media.json?ref=${ref}`);
    const bytes = Uint8Array.from(atob(file.content.replace(/\n/g, '')), (c) => c.charCodeAt(0));
    const media = JSON.parse(new TextDecoder().decode(bytes));
    return { photos: media.photos || [], videos: media.videos || [] };
  } catch (err) {
    if (err.status === 404) return { photos: [], videos: [] };
    throw err;
  }
}

// One commit: the given files (sha null = delete) plus an updated media.json.
// Retries if someone else saved a change at the same moment.
async function commitChanges(files, updateMedia, message) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const ref = await gh(`/git/ref/heads/${BRANCH}`);
    const parentSha = ref.object.sha;
    const parent = await gh(`/git/commits/${parentSha}`);
    const media = await readMedia(parentSha);
    updateMedia(media);
    const mediaBlob = await gh('/git/blobs', {
      method: 'POST',
      body: JSON.stringify({ content: `${JSON.stringify(media, null, 2)}\n`, encoding: 'utf-8' }),
    });
    const tree = await gh('/git/trees', {
      method: 'POST',
      body: JSON.stringify({
        base_tree: parent.tree.sha,
        tree: [
          ...files.map((f) => ({ path: f.path, mode: '100644', type: 'blob', sha: f.sha })),
          { path: 'media.json', mode: '100644', type: 'blob', sha: mediaBlob.sha },
        ],
      }),
    });
    const commit = await gh('/git/commits', {
      method: 'POST',
      body: JSON.stringify({ message, tree: tree.sha, parents: [parentSha] }),
    });
    try {
      await gh(`/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) });
      return media;
    } catch (err) {
      if (err.status !== 422 || attempt === 2) throw err;
    }
  }
  return null;
}

/* ---------- preparing files in the browser ---------- */

const loadImage = (url) => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error('image'));
  image.src = url;
});

const canvasToJpeg = (canvas, quality) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('jpeg'))), 'image/jpeg', quality);
});

// Shrink big phone photos so the website stays fast.
async function resizeImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await canvasToJpeg(canvas, 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Grab a still frame to show before the video is played, and its shape.
function inspectVideo(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    let finished = false;
    let timer;
    const finish = (result) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(result);
    };
    timer = setTimeout(() => finish({}), 15000);
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.onloadedmetadata = () => { video.currentTime = Math.min(1, (video.duration || 3) / 3); };
    video.onseeked = async () => {
      const { videoWidth: width, videoHeight: height } = video;
      if (!width || !height) return finish({});
      try {
        const scale = Math.min(1, 900 / Math.max(width, height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
        return finish({ width, height, poster: await canvasToJpeg(canvas, 0.8) });
      } catch {
        return finish({ width, height });
      }
    };
    video.onerror = () => finish({});
    video.src = url;
  });
}

/* ---------- choosing files ---------- */

function renderQueue() {
  const list = $('#queue');
  list.replaceChildren(...queue.map((item, index) => {
    const row = document.createElement('li');
    const preview = document.createElement(item.kind === 'photo' ? 'img' : 'video');
    preview.src = item.previewUrl;
    if (item.kind === 'video') preview.muted = true;
    const meta = document.createElement('div');
    meta.className = 'meta';
    const name = document.createElement('span');
    name.className = 'name';
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = item.kind === 'photo' ? 'ఫోటో' : 'వీడియో';
    name.append(tag, ` ${item.file.name} · ${formatMB(item.file.size)}`);
    const caption = document.createElement('input');
    caption.type = 'text';
    caption.placeholder = 'శీర్షిక (ఉదా: కార్తీక పౌర్ణమి హోమం)';
    caption.maxLength = 120;
    caption.value = item.caption;
    caption.disabled = busy;
    caption.addEventListener('input', () => { item.caption = caption.value; });
    meta.append(name, caption);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove';
    remove.setAttribute('aria-label', 'తీసివేయండి');
    remove.textContent = '×';
    remove.disabled = busy;
    remove.addEventListener('click', () => {
      URL.revokeObjectURL(item.previewUrl);
      queue.splice(index, 1);
      renderQueue();
    });
    row.append(preview, meta, remove);
    return row;
  }));
  $('#upload-btn').disabled = busy || queue.length === 0;
}

function addFiles(fileList) {
  const notes = [];
  [...fileList].forEach((file) => {
    // Phones sometimes give picked files no type, so the file name is checked too.
    const isVideo = file.type.startsWith('video/') || VIDEO_NAME.test(file.name);
    const isPhoto = !isVideo && (file.type.startsWith('image/') || PHOTO_NAME.test(file.name));
    if (!isVideo && !isPhoto) {
      notes.push(`${file.name}: ఈ రకం ఫైల్ వీలుకాదు.`);
      return;
    }
    if (isVideo && file.size > MAX_VIDEO_MB * 1048576) {
      notes.push(`${file.name}: ${formatMB(file.size)} చాలా పెద్దది (గరిష్ఠం ${MAX_VIDEO_MB} MB). వీడియోను చిన్నదిగా చేయండి లేదా YouTube లో పెట్టండి.`);
      return;
    }
    if (isVideo && file.size > WARN_VIDEO_MB * 1048576) notes.push(`${file.name}: పెద్ద వీడియో, అప్‌లోడ్‌కు కొంత సమయం పడుతుంది.`);
    if (isVideo && !/\.(mp4|m4v|webm)$/i.test(file.name) && !['video/mp4', 'video/webm'].includes(file.type)) {
      notes.push(`${file.name}: ఈ రకం వీడియో కొన్ని ఫోన్లు/బ్రౌజర్లలో ప్లే కాకపోవచ్చు, వీలైతే MP4 వాడండి.`);
    }
    queue.push({ file, kind: isVideo ? 'video' : 'photo', caption: '', previewUrl: URL.createObjectURL(file) });
  });
  renderQueue();
  setStatus($('#upload-status'), notes.join(' '), notes.length ? 'error' : '');
}

['#file-input', '#pick-photos', '#pick-videos'].forEach((selector) => $(selector).addEventListener('change', (event) => {
  addFiles(event.target.files);
  event.target.value = '';
}));

const drop = $('#drop');
['dragenter', 'dragover'].forEach((type) => drop.addEventListener(type, (event) => {
  event.preventDefault();
  drop.classList.add('is-over');
}));
['dragleave', 'drop'].forEach((type) => drop.addEventListener(type, () => drop.classList.remove('is-over')));
drop.addEventListener('drop', (event) => {
  event.preventDefault();
  if (!busy) addFiles(event.dataTransfer.files);
});

/* ---------- uploading ---------- */

function setProgress(fraction) {
  $('#progress').hidden = fraction === null;
  $('#progress-bar').style.width = `${Math.round((fraction || 0) * 100)}%`;
}

$('#upload-btn').addEventListener('click', async () => {
  if (busy || queue.length === 0) return;
  const status = $('#upload-status');
  busy = true;
  renderQueue();
  setProgress(0);
  const files = [];
  const newPhotos = [];
  const newVideos = [];
  const totalBytes = queue.reduce((sum, item) => sum + item.file.size, 0);
  let doneBytes = 0;

  try {
    for (const [index, item] of queue.entries()) {
      const label = `${index + 1} / ${queue.length}`;
      const stamp = makeStamp();
      const caption = item.caption.trim();
      const track = (fraction) => setProgress(((doneBytes + fraction * item.file.size) / totalBytes) * 0.95);

      if (item.kind === 'photo') {
        setStatus(status, `${label}: ఫోటోను సిద్ధం చేస్తున్నాం…`);
        let photo;
        try {
          photo = await resizeImage(item.file);
        } catch {
          throw new Error(/\.(heic|heif)$/i.test(item.file.name) || /hei[cf]/i.test(item.file.type)
            ? `"${item.file.name}" HEIC రకం ఫోటో, ఈ బ్రౌజర్ దాన్ని చదవలేదు. ఫోన్ కెమెరా సెట్టింగ్స్‌లో ఫోటో రకాన్ని JPEG గా మార్చండి, లేదా ఆ ఫోటోను JPG గా సేవ్ చేసి మళ్లీ ప్రయత్నించండి.`
            : `"${item.file.name}" ఫోటోను చదవలేకపోయాం. JPG లేదా PNG ఫోటో వాడండి.`);
        }
        const path = `uploads/photos/${stamp}.jpg`;
        setStatus(status, `${label}: ఫోటో అప్‌లోడ్ అవుతోంది…`);
        files.push({ path, sha: await createBlob(photo, track) });
        newPhotos.push({ src: path, caption, date: today() });
      } else {
        setStatus(status, `${label}: వీడియోను సిద్ధం చేస్తున్నాం…`);
        const info = await inspectVideo(item.file);
        const extension = (item.file.name.match(/\.(mp4|webm|mov)$/i) || [null, 'mp4'])[1].toLowerCase();
        const path = `uploads/videos/${stamp}.${extension}`;
        setStatus(status, `${label}: వీడియో అప్‌లోడ్ అవుతోంది (${formatMB(item.file.size)})…`);
        files.push({ path, sha: await createBlob(item.file, track) });
        const clip = { src: path, caption, date: today() };
        if (info.width) Object.assign(clip, { width: info.width, height: info.height });
        if (info.poster) {
          const posterPath = `uploads/videos/${stamp}-poster.jpg`;
          files.push({ path: posterPath, sha: await createBlob(info.poster) });
          clip.poster = posterPath;
        }
        newVideos.push(clip);
      }
      doneBytes += item.file.size;
    }

    setStatus(status, 'వెబ్‌సైట్‌లో సేవ్ చేస్తున్నాం…');
    const parts = [];
    if (newPhotos.length) parts.push(`${newPhotos.length} photo(s)`);
    if (newVideos.length) parts.push(`${newVideos.length} video(s)`);
    await commitChanges(files, (media) => {
      media.photos = [...newPhotos, ...media.photos];
      media.videos = [...newVideos, ...media.videos];
    }, `Upload ${parts.join(' and ')} from the admin page`);

    setProgress(1);
    queue.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    queue = [];
    status.className = 'status success';
    status.replaceChildren(
      'అప్‌లోడ్ పూర్తయింది. 1–2 నిమిషాల్లో వెబ్‌సైట్‌లో కనిపిస్తుంది: ',
      Object.assign(document.createElement('a'), { href: 'gallery.html', textContent: 'ఫోటోలు' }),
      ' · ',
      Object.assign(document.createElement('a'), { href: 'videos.html', textContent: 'వీడియోలు' }),
    );
  } catch (err) {
    setStatus(status, githubMessage(err), 'error');
  } finally {
    busy = false;
    setTimeout(() => setProgress(null), 1500);
    renderQueue();
  }
});

/* ---------- already uploaded ---------- */

async function loadUploaded() {
  const list = $('#uploaded');
  const status = $('#manage-status');
  setStatus(status, 'లోడ్ అవుతోంది…');
  try {
    const ref = await gh(`/git/ref/heads/${BRANCH}`);
    const media = await readMedia(ref.object.sha);
    const fileName = (src) => src.split('/').pop();
    const items = [
      ...media.videos.map((clip) => ({ ...clip, kind: 'video' })),
      ...media.photos.map((photo) => ({ ...photo, kind: 'photo' })),
    ].sort((a, b) => (fileName(b.src) > fileName(a.src) ? 1 : -1));
    list.replaceChildren(...items.map((item) => {
      const row = document.createElement('li');
      const thumb = document.createElement('img');
      thumb.alt = '';
      thumb.src = item.kind === 'photo' ? item.src : (item.poster || '');
      thumb.onerror = () => { thumb.style.visibility = 'hidden'; };
      const meta = document.createElement('div');
      meta.className = 'meta';
      const caption = document.createElement('span');
      caption.className = 'caption';
      caption.textContent = item.caption || '(శీర్షిక లేదు)';
      const name = document.createElement('span');
      name.className = 'name';
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = item.kind === 'photo' ? 'ఫోటో' : 'వీడియో';
      name.append(tag, ` ${item.date || ''}`);
      meta.append(caption, name);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn btn-small btn-danger';
      remove.textContent = 'తీసేయండి';
      remove.addEventListener('click', () => removeItem(item, remove));
      row.append(thumb, meta, remove);
      return row;
    }));
    setStatus(status, items.length ? '' : 'ఇంకా ఏమీ అప్‌లోడ్ చేయలేదు.');
  } catch (err) {
    setStatus(status, githubMessage(err), 'error');
  }
}

async function removeItem(item, button) {
  const what = item.kind === 'photo' ? 'ఫోటో' : 'వీడియో';
  if (!window.confirm(`ఈ ${what} ను వెబ్‌సైట్ నుండి తీసేయాలా?\n${item.caption || item.src}`)) return;
  const status = $('#manage-status');
  button.disabled = true;
  setStatus(status, 'తీసేస్తున్నాం…');
  try {
    const files = [{ path: item.src, sha: null }];
    if (item.poster) files.push({ path: item.poster, sha: null });
    await commitChanges(files, (media) => {
      media.photos = media.photos.filter((photo) => photo.src !== item.src);
      media.videos = media.videos.filter((clip) => clip.src !== item.src);
    }, `Remove ${item.kind} ${item.src} from the admin page`);
    await loadUploaded();
    setStatus(status, `${what} తీసివేయబడింది. 1–2 నిమిషాల్లో వెబ్‌సైట్ నుండి పోతుంది.`, 'success');
  } catch (err) {
    button.disabled = false;
    setStatus(status, githubMessage(err), 'error');
  }
}

boot();
