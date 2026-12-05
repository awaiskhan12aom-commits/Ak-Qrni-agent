'use strict';
/* AK Qrni Agent — public static build. Sab data is device ke localStorage mein.
   API keys sirf Admin Settings se ati hain — code mein koi key nahi hai. */
const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
const store = {
  users: () => LS.get('akq_users', []),
  admin: () => LS.get('akq_admin', null),
  session: () => LS.get('akq_session', null),
  keys: () => LS.get('akq_keys', {}),
  projects: () => LS.get('akq_projects', []),
  history: () => LS.get('akq_history', [])
};
async function hashPw(pw) {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('akq::' + pw));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  } catch (e) { let h = 0; for (let i = 0; i < pw.length; i++) h = (h * 31 + pw.charCodeAt(i)) >>> 0; return 'h' + h; }
}
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function nowTime() { return new Date().toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }

/* ---------- Navigation ---------- */
let currentView = 'welcome';
function showView(name) {
  currentView = name;
  ['welcome', 'agent', 'builder', 'connectors', 'history', 'settings'].forEach(v => {
    $('#view-' + v).classList.toggle('hidden', v !== name);
  });
  $$('#drawer .drawer-item').forEach(b => b.classList.toggle('active', b.dataset.nav === name));
  closeDrawer();
  if (name === 'history') renderHistory();
  if (name === 'settings') renderSettings();
  if (name === 'builder') renderBuilder();
  window.scrollTo(0, 0);
}
function openDrawer() { $('#drawer').classList.add('open'); $('#drawerOverlay').classList.remove('hidden'); }
function closeDrawer() { $('#drawer').classList.remove('open'); $('#drawerOverlay').classList.add('hidden'); }
$('#menuBtn').addEventListener('click', openDrawer);
$('#drawerOverlay').addEventListener('click', closeDrawer);
$$('#drawer .drawer-item').forEach(b => b.addEventListener('click', () => {
  if (!store.session() && b.dataset.nav !== 'settings') { showView('welcome'); return; }
  showView(b.dataset.nav);
}));

function renderProfile() {
  const s = store.session();
  const tp = $('#topProfile'), dp = $('#drawerProfile');
  if (!s) {
    tp.innerHTML = '';
    dp.innerHTML = '<div class="dp-name">Mehmaan</div><div class="dp-mail">Sign in karo taake kaam shuru ho</div>';
    return;
  }
  const tag = s.isAdmin ? ' 👑 Admin' : '';
  tp.innerHTML = '<b>' + esc(s.name || s.email) + '</b>' + tag;
  dp.innerHTML = '<div class="dp-name">' + esc(s.name || 'User') + tag + '</div><div class="dp-mail">' + esc(s.email) + '</div>';
}

/* ---------- Auth ---------- */
$$('.tab').forEach(t => t.addEventListener('click', () => {
  $$('.tab').forEach(x => x.classList.toggle('active', x === t));
  ['signup', 'signin', 'admin'].forEach(k => $('#form-' + k).classList.toggle('hidden', k !== t.dataset.authtab));
  authMsg('');
}));
function authMsg(txt, ok) {
  const m = $('#authMsg'); m.textContent = txt || ''; m.className = 'auth-msg ' + (txt ? (ok ? 'ok' : 'err') : '');
}
function enterApp() { renderProfile(); showView('agent'); if (!chatStarted) { chatStarted = true; aiSay('Assalam-o-Alaikum! Main AK Qrni Agent hoon. Jo banana hai likho — main pehle PLAN dikhau ga, phir step by step code likhunga. Static website, game, calculator — jo chaho.'); } }

$('#form-signup').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('#su-name').value.trim(), email = $('#su-email').value.trim().toLowerCase(), pass = $('#su-pass').value;
  const users = store.users();
  if (users.some(u => u.email === email)) { authMsg('Ye email pehle se registered hai — Sign In karo.'); return; }
  users.push({ name, email, passHash: await hashPw(pass) });
  LS.set('akq_users', users);
  LS.set('akq_session', { name, email, isAdmin: false });
  authMsg('Account ban gaya! Khush amdeed.', true);
  enterApp();
});
$('#form-signin').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('#si-email').value.trim().toLowerCase(), pass = $('#si-pass').value;
  const u = store.users().find(u => u.email === email);
  if (!u || u.passHash !== await hashPw(pass)) { authMsg('Email ya password ghalat hai.'); return; }
  LS.set('akq_session', { name: u.name, email, isAdmin: false });
  enterApp();
});
$('#form-admin').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('#ad-email').value.trim().toLowerCase(), pass = $('#ad-pass').value;
  const admin = store.admin();
  if (!admin) {
    if (!email.endsWith('@gmail.com')) { authMsg('Admin ke liye Gmail address chahiye (…@gmail.com).'); return; }
    LS.set('akq_admin', { email, passHash: await hashPw(pass) });
    LS.set('akq_session', { name: 'Admin', email, isAdmin: true });
    authMsg('Tum is app ke pehle Admin ban gaye ho. Ye Gmail + password yaad rakhna.', true);
    enterApp();
  } else {
    if (email !== admin.email || await hashPw(pass) !== admin.passHash) { authMsg('Admin pehle se set hai, aur ye tafseel us se match nahi karti.'); return; }
    LS.set('akq_session', { name: 'Admin', email, isAdmin: true });
    enterApp();
  }
});
(function initAdminHint() {
  if (store.admin()) { $('#adminHint').innerHTML = 'Admin pehle se set hai. Apni Admin Gmail + password se login karo.'; }
})();

/* ---------- Preview builder: linked files ko inline karke chalata hai ---------- */
function buildPreview(files) {
  let html = files['index.html'] || '';
  const css = files['styles.css'] || '';
  const js = files['app.js'] || '';
  if (!html) return '<!DOCTYPE html><html><body style="font-family:sans-serif;padding:20px;color:#555">Page ban raha hai…</body></html>';
  if (css) {
    if (/<link[^>]*styles\.css[^>]*>/i.test(html)) html = html.replace(/<link[^>]*styles\.css[^>]*>/i, '<style>\n' + css + '\n</style>');
    else if (/<\/head>/i.test(html)) html = html.replace(/<\/head>/i, '<style>\n' + css + '\n</style></head>');
    else html = '<style>\n' + css + '\n</style>' + html;
  }
  if (js) {
    if (/<script[^>]*app\.js[^>]*>\s*<\/script>/i.test(html)) html = html.replace(/<script[^>]*app\.js[^>]*>\s*<\/script>/i, '<script>\n' + js + '\n</script>');
    else if (/<\/body>/i.test(html)) html = html.replace(/<\/body>/i, '<script>\n' + js + '\n</script></body>');
    else html = html + '<script>\n' + js + '\n</script>';
  }
  return html;
}
function setFrameDoc(iframe, doc) { if (iframe) iframe.srcdoc = doc; }

/* ---------- Chat helpers ---------- */
let chatStarted = false;
function scrollChat() { const l = $('#chatLog'); if (l) window.scrollTo(0, document.body.scrollHeight); }
function userSay(text) {
  const d = document.createElement('div'); d.className = 'msg user'; d.textContent = text;
  $('#chatLog').appendChild(d); scrollChat(); return d;
}
function aiSay(text) {
  const d = document.createElement('div'); d.className = 'msg ai';
  d.innerHTML = '<span class="who">◆ AK Qrni</span>';
  const s = document.createElement('span'); s.textContent = text; d.appendChild(s);
  $('#chatLog').appendChild(d); scrollChat(); return d;
}
function codeBlockHTML(code, lang) {
  return '<div class="code-block"><div class="code-block-head"><span>' + esc(lang || 'code') + '</span>' +
    '<button class="copy-btn" data-copy>📋 Copy</button></div><pre>' + esc(code) + '</pre></div>';
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-copy]');
  if (!b) return;
  const pre = b.closest('.code-block').querySelector('pre');
  const done = () => { b.textContent = '✓ Copy ho gaya'; setTimeout(() => b.textContent = '📋 Copy', 1600); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(pre.textContent).then(done, done);
  else { const ta = document.createElement('textarea'); ta.value = pre.textContent; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (err) {} ta.remove(); done(); }
});

/* ---------- Model API (browser se seedha, key Settings se) ---------- */
function chosenProvider() {
  const pick = $('#modelPicker').value;
  const k = store.keys();
  if (pick === 'gemini') return k.gemini ? 'gemini' : null;
  if (pick === 'groq') return k.groq ? 'groq' : null;
  if (k.gemini) return 'gemini';
  if (k.groq) return 'groq';
  return null;
}
async function callAI(provider, prompt, signal) {
  const k = store.keys();
  if (provider === 'gemini') {
    const models = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
    let lastErr = '';
    for (const model of models) {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(k.gemini), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.4, maxOutputTokens: 8192 } })
      });
      if (r.ok) {
        const j = await r.json();
        return (j.candidates && j.candidates[0] && j.candidates[0].content.parts.map(p => p.text || '').join('')) || '';
      }
      let detail = '';
      try { const ej = await r.json(); detail = (ej.error && ej.error.message) || ''; } catch (e) {}
      lastErr = 'Gemini ne jawab nahi diya (' + r.status + ')' + (detail ? ': ' + detail : '') + '.';
      if (r.status !== 404) break;
    }
    throw new Error(lastErr + ' Key check karo — key bilkul nayi aur sahi ho, aur Gemini wale khane mein lagi ho.');
  }
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + k.groq },
    body: JSON.stringify({ model: 'llama-3.3-70b-versatile', temperature: 0.4, max_tokens: 8000, messages: [{ role: 'user', content: prompt }] })
  });
  if (!r.ok) { let detail = ''; try { const ej = await r.json(); detail = (ej.error && (ej.error.message || ej.error.code)) || ''; } catch (e) {} throw new Error('Groq ne jawab nahi diya (' + r.status + ')' + (detail ? ': ' + detail : '') + '. Key check karo.'); }
  const j = await r.json();
  return (j.choices && j.choices[0] && j.choices[0].message.content) || '';
}
function extractCode(text) {
  if (!text) return '';
  const m = text.match(/```[a-zA-Z]*\n([\s\S]*?)```/);
  return (m ? m[1] : text).trim();
}
function noKeyMessage() {
  const d = aiSay('Is kaam ke liye pehle ek FREE API key chahiye. Fikar na karo — paisa nahi lagta. Admin Settings mein Gemini ya Groq ki free key lagao, phir main foran code likh dunga.');
  const b = document.createElement('button'); b.className = 'eye-btn'; b.textContent = '⚙️ Settings kholo';
  b.addEventListener('click', () => showView('settings'));
  d.appendChild(document.createElement('br')); d.appendChild(b);
}

/* ---------- PLAN: task ko pehle samjho ---------- */
function planFor(prompt) {
  const p = prompt.toLowerCase();
  const interactive = /(game|calculator|todo|to-do|counter|quiz|timer|clock|stopwatch|form|login|sign ?up|search|filter|cart|add|remove|delete|edit|button|click|slider|menu|dark mode|night mode|toggle|bill|receipt|converter|age|bmi|note|list bana|kharch|hisab)/.test(p);
  const files = ['index.html', 'styles.css'];
  if (interactive) files.push('app.js');
  return { files, interactive };
}
function filePrompt(task, fname, done) {
  const base = 'User task: "' + task + '"\n';
  const ctx = Object.keys(done).length ? '\nAlready written files:\n' + Object.keys(done).map(k => '--- ' + k + ' ---\n' + done[k]).join('\n') + '\n' : '';
  if (fname === 'index.html') return base + ctx + 'Write ONLY the complete index.html for this task. It MUST link the stylesheet with <link rel="stylesheet" href="styles.css"> in <head>' + (done.__needsJs ? ' and the script with <script src="app.js"></script> before </body>' : '') + '. Modern, beautiful, mobile-friendly. Return only the code in one ```html block, no explanation.';
  if (fname === 'styles.css') return base + ctx + 'Write ONLY the complete styles.css matching the index.html above. Beautiful modern styling. Return only the code in one ```css block, no explanation.';
  return base + ctx + 'Write ONLY the complete app.js implementing all interactivity for the index.html above. Vanilla JS only. Return only the code in one ```javascript block, no explanation.';
}

/* ---------- History ---------- */
function addHistory(prompt, mode) {
  const h = store.history();
  const rec = { id: Date.now() + '', prompt, mode, status: 'running', ts: nowTime() };
  h.unshift(rec); LS.set('akq_history', h.slice(0, 60)); return rec;
}
function setHistory(id, status) {
  const h = store.history(); const r = h.find(x => x.id === id);
  if (r) { r.status = status; LS.set('akq_history', h); }
}
function renderHistory() {
  const el = $('#historyList'); const h = store.history();
  if (!h.length) { el.innerHTML = '<p class="hint">Abhi koi run nahi hua. Agent se kuch banao, yahan record ajayega.</p>'; return; }
  const label = { done: ['Ho gaya', 'ok'], stopped: ['Roka gaya', 'stop'], failed: ['Failed', 'fail'], interrupted: ['Adhoora reh gaya', 'mid'], running: ['Chal raha hai', 'mid'] };
  el.innerHTML = h.map(r => {
    const L = label[r.status] || label.failed;
    return '<div class="hist-row"><span class="h-prompt">' + esc(r.prompt) + '</span><span class="pill ' + L[1] + '">' + L[0] + '</span><div class="h-meta">' + esc(r.mode === 'snippet' ? '✂️ Snippet' : '🤖 Agent') + ' • ' + esc(r.ts) + '</div></div>';
  }).join('');
}

/* ---------- Live preview overlay ---------- */
let previewFiles = null;
function openPreview() { $('#previewOverlay').classList.remove('hidden'); if (previewFiles) setFrameDoc($('#overlayPreview'), buildPreview(previewFiles)); }
function closePreview() { $('#previewOverlay').classList.add('hidden'); }
$('#previewClose').addEventListener('click', closePreview);
function pushPreview(files, statusTxt) {
  previewFiles = files;
  if (!$('#previewOverlay').classList.contains('hidden')) {
    setFrameDoc($('#overlayPreview'), buildPreview(files));
    if (statusTxt) $('#previewStatus').textContent = statusTxt;
  }
}

/* ---------- Agent run engine ---------- */
let snippetMode = false;
let activeRun = null;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function revealCode(preEl, full, run, partialFiles, fname) {
  let i = 0; const step = Math.max(24, Math.floor(full.length / 90));
  while (i < full.length) {
    if (run.stopped) return false;
    i = Math.min(full.length, i + step);
    preEl.textContent = full.slice(0, i);
    partialFiles[fname] = full.slice(0, i);
    if (fname === 'index.html' || fname === 'styles.css') pushPreview(partialFiles, fname + ' likha ja raha hai…');
    preEl.scrollTop = preEl.scrollHeight;
    await sleep(24);
  }
  return true;
}

async function runAgent(task) {
  const provider = chosenProvider();
  if (!provider) { noKeyMessage(); return; }
  if (snippetMode) { runSnippet(task, provider); return; }

  const plan = planFor(task);
  const planDiv = document.createElement('div'); planDiv.className = 'msg ai';
  planDiv.innerHTML = '<span class="who">◆ AK Qrni</span><div class="plan-box"><b>📋 PEHLE PLAN</b><br>' +
    'Maine task samajh liya hai. Is ke liye sirf ye files chahiye hain:<br>' +
    plan.files.map(f => '• ' + f).join('<br>') +
    (plan.interactive ? '<br>Is task mein click/interaction hai, is liye JavaScript bhi shamil hai.' : '<br>Ye static kaam hai — JavaScript ki zaroorat nahi, is liye app.js nahi banega.') +
    '</div>';
  $('#chatLog').appendChild(planDiv); scrollChat();

  const rec = addHistory(task, 'generate');
  const card = document.createElement('div'); card.className = 'msg ai';
  card.innerHTML = '<div class="activity"><div class="activity-head"><span class="live-dot"></span> AK Qrni kaam kar raha hai <span class="timer">0s</span></div>' +
    '<div class="progress"><div></div></div><div class="steps"></div>' +
    '<pre class="live-code hidden"></pre>' +
    '<div style="display:flex;gap:8px;margin-top:10px"><button class="btn stop">⏹ Stop — Roko</button></div>' +
    '<button class="eye-btn">👁️ Live Preview dekho</button></div>';
  $('#chatLog').appendChild(card); scrollChat();

  const stepsEl = card.querySelector('.steps');
  const stepNames = ['Soch raha hai', 'Project files parh raha hai'].concat(plan.files.map(f => f + ' likh raha hai'));
  stepsEl.innerHTML = stepNames.map((s, i) => '<div class="step" data-i="' + i + '">○ ' + s + '</div>').join('');
  const setStep = (i, state) => { const el = stepsEl.querySelector('[data-i="' + i + '"]'); if (!el) return; el.className = 'step ' + state; el.textContent = (state === 'done' ? '✓ ' : state === 'now' ? '● ' : '○ ') + stepNames[i]; };
  const bar = card.querySelector('.progress > div');
  const timerEl = card.querySelector('.timer');
  const codeEl = card.querySelector('.live-code');
  const run = { stopped: false, controller: new AbortController(), t0: Date.now() };
  activeRun = run;
  const timer = setInterval(() => { timerEl.textContent = Math.round((Date.now() - run.t0) / 1000) + 's'; }, 500);
  card.querySelector('.stop').addEventListener('click', () => { run.stopped = true; try { run.controller.abort(); } catch (e) {} });
  card.querySelector('.eye-btn').addEventListener('click', openPreview);

  const files = {}; let failed = null;
  try {
    for (let s = 0; s < stepNames.length; s++) {
      if (run.stopped) break;
      setStep(s, 'now'); bar.style.width = Math.round((s / stepNames.length) * 100) + '%';
      if (s < 2) { await sleep(650); setStep(s, 'done'); continue; }
      const fname = plan.files[s - 2];
      const ctx = Object.assign({}, files); if (plan.interactive) ctx.__needsJs = true;
      const raw = await callAI(provider, filePrompt(task, fname, ctx), run.controller.signal);
      if (run.stopped) break;
      const code = extractCode(raw);
      if (!code) throw new Error(fname + ' ka code khaali aya.');
      codeEl.classList.remove('hidden');
      const ok = await revealCode(codeEl, code, run, files, fname);
      files[fname] = code;
      if (!ok) break;
      pushPreview(files, fname + ' tayyar');
      setStep(s, 'done');
    }
  } catch (err) { if (!run.stopped) failed = err; }
  clearInterval(timer);
  card.querySelector('.activity-head').innerHTML = run.stopped ? '⏹ Roka gaya' : failed ? '⚠️ Run ruk gaya' : '✓ Ho gaya';
  const dot = card.querySelector('.live-dot'); if (dot) dot.style.display = 'none';
  const stopBtn = card.querySelector('.stop'); if (stopBtn) stopBtn.remove();
  activeRun = null;

  if (run.stopped) {
    setHistory(rec.id, 'stopped');
    aiSay('Run rok diya gaya hai. Aadhi files project mein nahi lagi hain — jab chaho dobara keh sakte ho.');
    return;
  }
  if (failed) {
    setHistory(rec.id, 'failed');
    aiSay('Maaf karna, masla aya: ' + failed.message + ' Thodi dair baad dobara koshish karo, ya doosra model chuno.');
    return;
  }
  bar.style.width = '100%';
  setHistory(rec.id, 'done');
  const name = task.length > 34 ? task.slice(0, 34) + '…' : task;
  const proj = { id: 'p' + Date.now(), name, files, activeFile: 'index.html' };
  const projects = store.projects(); projects.unshift(proj); LS.set('akq_projects', projects.slice(0, 20));
  currentProjectId = proj.id;
  const done = aiSay('Ho gaya! "' + name + '" ka project ban gaya hai — files Builder mein save ho gayi hain. Preview dekho, ya Builder mein khud code badlo.');
  const eb = document.createElement('button'); eb.className = 'eye-btn'; eb.textContent = '👁️ Preview dekho';
  eb.addEventListener('click', () => { previewFiles = files; openPreview(); });
  const bb = document.createElement('button'); bb.className = 'eye-btn'; bb.textContent = '🛠️ Builder mein kholo';
  bb.addEventListener('click', () => showView('builder'));
  done.appendChild(document.createElement('br')); done.appendChild(eb); done.appendChild(bb);
}

async function runSnippet(task, provider) {
  const rec = addHistory(task, 'snippet');
  const wait = aiSay('✂️ Sirf wahi code la raha hoon — project ko haath nahi lagega…');
  try {
    const raw = await callAI(provider, 'User wants ONLY a small standalone code snippet for: "' + task + '". Return ONLY that one snippet in a single fenced code block (html/css/js as fits). No project, no extra files, no long explanation. If it is a UI element, include its minimal CSS inside a <style> tag in the same block so it works when pasted anywhere.', null);
    const code = extractCode(raw);
    wait.remove();
    const d = document.createElement('div'); d.className = 'msg ai';
    d.innerHTML = '<span class="who">◆ AK Qrni — Sirf code</span>Ye lo, sirf usi cheez ka code hai. Copy karke jahan chaho paste kar do:' + codeBlockHTML(code, 'code');
    $('#chatLog').appendChild(d); scrollChat();
    setHistory(rec.id, 'done');
  } catch (err) {
    wait.remove(); setHistory(rec.id, 'failed');
    aiSay('Snippet nahi ban saka: ' + err.message);
  }
}

/* ---------- Composer ---------- */
$('#plusBtn').addEventListener('click', () => $('#plusMenu').classList.toggle('hidden'));
function setModeChip() {
  const chip = $('#modeChip');
  if (snippetMode) { chip.classList.remove('hidden'); chip.textContent = '✂️ Snippet mode ON — sirf ek cheez ka code milega (band karne ke liye + menu)'; }
  else chip.classList.add('hidden');
}
$('#pmSnippet').addEventListener('click', () => { snippetMode = !snippetMode; $('#plusMenu').classList.add('hidden'); setModeChip(); if (snippetMode) aiSay('✂️ Snippet mode on hai. Ab jo mango ge, sirf usi ek cheez ka code dunga — Copy button ke saath.'); });
$('#pmStudent').addEventListener('click', () => { $('#plusMenu').classList.add('hidden'); openStudent(); });
$('#sendBtn').addEventListener('click', submitComposer);
$('#composerInput').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitComposer(); } });
function submitComposer() {
  const inp = $('#composerInput'); const text = inp.value.trim();
  if (!text || activeRun) return;
  inp.value = '';
  userSay(text);
  runAgent(text);
}

/* ---------- Builder ---------- */
let projects = store.projects();
let currentProjectId = projects.length ? projects[0].id : null;
function starterFiles() {
  return {
    'index.html': '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1.0">\n<title>Meri Website</title>\n<link rel="stylesheet" href="styles.css">\n</head>\n<body>\n<h1>Assalam-o-Alaikum!</h1>\n<p>Ye meri pehli website hai. Code badlo, preview neeche khud badlega.</p>\n<button id="btn">Click karo</button>\n<p id="msg"></p>\n<script src="app.js"></script>\n</body>\n</html>',
    'styles.css': 'body{font-family:sans-serif;background:#faf6ee;color:#222;padding:30px;text-align:center}\nh1{color:#d9622b}\nbutton{background:#d9622b;color:#fff;border:none;padding:12px 22px;border-radius:10px;font-size:16px;cursor:pointer}',
    'app.js': "document.getElementById('btn').addEventListener('click', function(){\n  document.getElementById('msg').textContent = 'Shabash! Button chal gaya.';\n});"
  };
}
function ensureProject() {
  if (!projects.length) {
    const p = { id: 'p' + Date.now(), name: 'Mera Pehla Project', files: starterFiles(), activeFile: 'index.html' };
    projects = [p]; LS.set('akq_projects', projects);
  }
  if (!projects.some(p => p.id === currentProjectId)) currentProjectId = projects[0].id;
}
function curProject() { ensureProject(); return projects.find(p => p.id === currentProjectId); }
function persistProjects() { LS.set('akq_projects', projects); $('#saveState').textContent = '✓ Save ho gaya — ' + nowTime(); }
let previewTimer = null;
function scheduleBuilderPreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => setFrameDoc($('#builderPreview'), buildPreview(curProject().files)), 400);
}
function renderBuilder() {
  ensureProject();
  const sel = $('#projectSelect');
  sel.innerHTML = projects.map(p => '<option value="' + p.id + '"' + (p.id === currentProjectId ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('');
  const proj = curProject();
  const tabs = $('#fileTabs');
  tabs.innerHTML = Object.keys(proj.files).map(f => '<button class="file-tab' + (f === proj.activeFile ? ' active' : '') + '" data-file="' + esc(f) + '">' + esc(f) + '</button>').join('');
  tabs.querySelectorAll('.file-tab').forEach(b => b.addEventListener('click', () => { proj.activeFile = b.dataset.file; renderBuilder(); }));
  $('#codeEditor').value = proj.files[proj.activeFile] || '';
  scheduleBuilderPreview();
}
$('#projectSelect').addEventListener('change', (e) => { currentProjectId = e.target.value; renderBuilder(); });
$('#codeEditor').addEventListener('input', (e) => {
  const proj = curProject();
  proj.files[proj.activeFile] = e.target.value;
  $('#saveState').textContent = '• Save nahi hua — Save karo dabao';
  scheduleBuilderPreview();
});
$('#saveProjectBtn').addEventListener('click', persistProjects);
$('#newProjectBtn').addEventListener('click', () => {
  const p = { id: 'p' + Date.now(), name: 'Naya Project ' + (projects.length + 1), files: starterFiles(), activeFile: 'index.html' };
  projects.unshift(p); currentProjectId = p.id; persistProjects(); renderBuilder();
});
$('#deleteProjectBtn').addEventListener('click', () => {
  projects = projects.filter(p => p.id !== currentProjectId);
  currentProjectId = projects.length ? projects[0].id : null;
  persistProjects(); renderBuilder();
});
$('#downloadBtn').addEventListener('click', () => {
  const proj = curProject();
  const blob = new Blob([buildPreview(proj.files)], { type: 'text/html' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = proj.name.replace(/[^\w\- ]/g, '').trim().replace(/\s+/g, '-').toLowerCase() + '.html';
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});
/* + Nayi File */
function normalizeFileName(raw) {
  let n = (raw || '').trim().toLowerCase().replace(/\s+/g, '-');
  if (!n) return { err: 'Naam khaali hai — pehle naam likho.' };
  if (!/\.(html|css|js)$/.test(n)) n += '.html';
  if (!/^[a-z0-9][a-z0-9\-]*\.(html|css|js)$/.test(n)) return { err: 'Naam mein sirf a-z, 0-9 aur - chalega (jaise: admin, about-us).' };
  return { name: n };
}
function createNamedFile(raw) {
  const proj = curProject();
  const r = normalizeFileName(raw);
  const msg = $('#addFileMsg');
  if (r.err) { msg.innerHTML = '⚠️ ' + r.err; return; }
  if (proj.files[r.name] != null) { msg.innerHTML = '⚠️ "' + esc(r.name) + '" pehle se hai — doosra naam likho.'; return; }
  if (r.name.endsWith('.html')) proj.files[r.name] = '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1.0">\n<title>' + r.name + '</title>\n<link rel="stylesheet" href="styles.css">\n</head>\n<body>\n<h1>' + r.name + '</h1>\n<p>Ye nayi file hai — yahan apna content likho.</p>\n<script src="app.js"></script>\n</body>\n</html>';
  else if (r.name.endsWith('.css')) proj.files[r.name] = '/* ' + r.name + ' — apni styles yahan likho */\n';
  else proj.files[r.name] = '// ' + r.name + ' — apna JavaScript yahan likho\n';
  proj.activeFile = r.name;
  $('#newFileName').value = '';
  $('#addFilePanel').classList.add('hidden');
  $('#saveState').textContent = '✓ ' + r.name + ' ban gayi aur editor mein khul gayi hai — Save karna na bhoolna';
  renderBuilder();
}
$('#addFileBtn').addEventListener('click', () => { $('#addFilePanel').classList.toggle('hidden'); $('#newFileName').focus(); });
$('#cancelFileBtn').addEventListener('click', () => $('#addFilePanel').classList.add('hidden'));
$('#createFileBtn').addEventListener('click', () => createNamedFile($('#newFileName').value));
$$('#addFilePanel .chip').forEach(c => c.addEventListener('click', () => createNamedFile(c.dataset.filename)));

/* ---------- Student Mode ---------- */
function openStudent() {
  $('#studentPanel').classList.remove('hidden');
  const ed = $('#practiceEditor');
  if (!ed.value) {
    ed.value = '<!DOCTYPE html>\n<html>\n<head><style>\nbody{font-family:sans-serif;text-align:center;padding:30px;background:#fff7ea}\nh1{color:#d9622b}\n</style></head>\n<body>\n<h1>Practice Area</h1>\n<p>Is code ko badlo — neeche preview khud badlega.</p>\n</body>\n</html>';
    setFrameDoc($('#practicePreview'), ed.value);
  }
  $('#studentTopic').focus();
  window.scrollTo(0, 0);
}
$('#studentClose').addEventListener('click', () => $('#studentPanel').classList.add('hidden'));
let practiceTimer = null;
$('#practiceEditor').addEventListener('input', (e) => {
  clearTimeout(practiceTimer);
  practiceTimer = setTimeout(() => setFrameDoc($('#practicePreview'), e.target.value), 400);
});
$('#studentGo').addEventListener('click', async () => {
  const topic = $('#studentTopic').value.trim();
  const out = $('#studentOut');
  if (!topic) { out.textContent = 'Pehle upar topic likho — jaise: HTML forms'; return; }
  const provider = chosenProvider();
  if (!provider) { out.textContent = 'Seekhne ke liye pehle Admin Settings mein ek FREE API key (Gemini ya Groq) lagani hogi. Tab tak neeche Practice Area mein khud code likh kar seekh sakte ho.'; return; }
  out.textContent = '🎓 "' + topic + '" samjhaya ja raha hai…';
  try {
    const txt = await callAI(provider, 'You are a kind coding teacher. Topic: "' + topic + '". Reply in simple Roman Urdu mixed with English technical terms, in this exact structure:\n1) DANCHA (STRUCTURE): the skeleton/structure of this topic in a few lines.\n2) CODE: one small complete example in a fenced code block.\n3) LINE BY LINE SAMJHAAO: explain the example line by line, simply.\n4) TUMHARI PRACTICE: one small exercise the student should try himself in the practice area.\nKeep it short and clear for a beginner on a phone.', null);
    out.textContent = txt;
  } catch (err) { out.textContent = 'Masla aya: ' + err.message; }
});

/* ---------- Settings ---------- */
function renderSettings() {
  const s = store.session();
  const isAdmin = !!(s && s.isAdmin);
  $('#settingsLocked').classList.toggle('hidden', isAdmin);
  $('#settingsBody').classList.toggle('hidden', !isAdmin);
  if (isAdmin) {
    const k = store.keys();
    $('#keyGemini').value = k.gemini || '';
    $('#keyGroq').value = k.groq || '';
    $('#profileInfo').textContent = 'Tum Admin ho: ' + s.email + '. Keys is device par mehfooz hain.';
    $('#keysMsg').textContent = '';
  }
}
$('#saveKeysBtn').addEventListener('click', () => {
  LS.set('akq_keys', { gemini: $('#keyGemini').value.trim(), groq: $('#keyGroq').value.trim() });
  const m = $('#keysMsg'); m.textContent = '✓ Keys save ho gayi hain. Ab Agent mein ja kar kaam shuru karo.'; m.className = 'auth-msg ok';
});
$('#logoutBtn').addEventListener('click', () => {
  localStorage.removeItem('akq_session');
  renderProfile(); showView('welcome');
});

/* ---------- Init ---------- */
(function init() {
  const h = store.history();
  let changed = false;
  h.forEach(r => { if (r.status === 'running') { r.status = 'interrupted'; changed = true; } });
  if (changed) LS.set('akq_history', h);
  ensureProject();
  renderProfile();
  if (store.session()) { showView('agent'); if (!chatStarted) { chatStarted = true; aiSay('Wapas khush amdeed! Jo banana hai likho — pehle PLAN dunga, phir code.'); } }
  else showView('welcome');
})();
