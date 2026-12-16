import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

/* ---------------- constantes ---------------- */
const SERVICOS = [
  ['sites', 'Sites institucionais', '#4C7DFF'],
  ['landing', 'Landing pages', '#FF6A1A'],
  ['identidade', 'Identidade visual', '#FF8FB1'],
  ['posts', 'Posts para Instagram', '#E0A2FF'],
  ['sistemas', 'Sistemas e plataformas', '#5AA9FF'],
  ['cardapio', 'Cardápio digital e catálogo', '#FFC24B'],
  ['atendimento', 'Atendimento automático', '#3DDC97'],
  ['google', 'Perfil no Google', '#4FD1E8'],
  ['trafego', 'Tráfego pago', '#FF9F43'],
  ['reels', 'Edição de Reels', '#F368E0'],
  ['automacoes', 'Automações', '#7BE495'],
  ['manutencao', 'Manutenção e hospedagem', '#A3ABC6'],
];
const SVC = Object.fromEntries(SERVICOS.map(([id, nome, cor]) => [id, { id, nome, cor }]));
const STATUS = [
  ['novo', 'Novo', '#4C7DFF'],
  ['enviado', 'Mensagem enviada', '#5AA9FF'],
  ['respondeu', 'Respondeu', '#FFC24B'],
  ['negociando', 'Negociando', '#FF9F43'],
  ['fechado', 'Fechado', '#3DDC97'],
  ['perdido', 'Perdido', '#67708F'],
];
const ST = Object.fromEntries(STATUS.map(([id, nome, cor]) => [id, { id, nome, cor }]));
const VIEWS = { painel: ['Hoje', 'Painel'], leads: ['Prospecção', 'Leads'], funil: ['Pipeline', 'Funil'] };

/* ---------------- estado ---------------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const state = { leads: [], view: 'painel', svc: 'todos', status: 'todos', q: '', editing: null };
let db;

/* ---------------- utilidades ---------------- */
const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const initials = n => (n || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
const digits = s => (s || '').replace(/\D/g, '');
const waNumber = s => { let d = digits(s); if (d.startsWith('0')) d = d.replace(/^0+/, ''); if (d.length <= 11) d = '55' + d; return d; };
const waLink = l => `https://wa.me/${waNumber(l.whatsapp)}${l.mensagem ? '?text=' + encodeURIComponent(l.mensagem) : ''}`;
const igLink = s => { if (!s) return ''; if (/^https?:/.test(s)) return s; return 'https://instagram.com/' + s.replace(/^@/, ''); };
const fmtPhone = s => { const d = digits(s).replace(/^55(?=\d{10,11}$)/, ''); if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`; if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`; return s || ''; };
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const fmtDate = iso => { const [y, m, d] = iso.split('-'); return `${d}/${m}`; };
const svcOf = l => SVC[l.servico] || { id: 'outro', nome: 'Outro', cor: '#A3ABC6' };
const stOf = l => ST[l.status] || ST.novo;

function toast(msg, actLabel, act) {
  const t = $('#toast'), b = $('#toast-act');
  $('#toast-msg').textContent = msg;
  b.hidden = !actLabel; b.textContent = actLabel || ''; b.onclick = () => { act?.(); t.hidden = true; };
  t.hidden = false; t.style.animation = 'none'; t.offsetHeight; t.style.animation = '';
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), actLabel ? 6000 : 2600);
}

function setConn(ok, text) {
  $('#conn-dot').className = 'dot ' + (ok ? 'ok' : 'err');
  $('#conn-text').textContent = text;
}

/* ---------------- acesso ---------------- */
function getKey() {
  const m = location.hash.match(/k=([^&]+)/);
  if (m) {
    localStorage.setItem('elovik_k', decodeURIComponent(m[1]));
    history.replaceState(null, '', location.pathname + '#painel');
  }
  return localStorage.getItem('elovik_k');
}

async function boot() {
  const cfg = window.ELOVIK || {};
  const key = KEY;
  if (!key) {
    $('#gate').hidden = false;
    $('#gate-form').onsubmit = e => { e.preventDefault(); const v = $('#gate-key').value.trim(); if (v) { localStorage.setItem('elovik_k', v); location.reload(); } };
    return;
  }
  db = createClient(cfg.url, cfg.anonKey, { global: { headers: { 'x-elovik-key': key } }, auth: { persistSession: false } });
  await load();
}

async function load() {
  $('#lead-list').innerHTML = '<div class="skel"></div><div class="skel"></div><div class="skel"></div>';
  const all = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('leads').select('*').order('created_at', { ascending: false }).range(from, from + 999);
    if (error) { setConn(false, 'Erro ao conectar'); toast('Não consegui carregar: ' + error.message); return; }
    all.push(...data);
    if (data.length < 1000) break;
  }
  state.leads = all;
  setConn(true, 'Sincronizado');
  render();
}

/* ---------------- filtros ---------------- */
function filtered() {
  const q = norm(state.q);
  return state.leads.filter(l =>
    (state.svc === 'todos' || l.servico === state.svc) &&
    (state.status === 'todos' || l.status === state.status) &&
    (!q || norm([l.nome, l.segmento, l.cidade, l.uf, l.instagram, l.motivo, l.notas].join(' ')).includes(q)));
}

/* ---------------- render ---------------- */
function render() {
  renderCounts();
  if (state.view === 'painel') renderPainel();
  if (state.view === 'leads') renderLeads();
  if (state.view === 'funil') renderBoard();
}

function renderCounts() {
  const L = state.leads, n = s => L.filter(l => l.status === s).length;
  const hoje = today();
  const c = {
    total: L.length, novos: n('novo'), conversa: n('respondeu') + n('negociando'), fechados: n('fechado'),
    hoje: L.filter(l => l.proximo_contato && l.proximo_contato <= hoje && !['fechado', 'perdido'].includes(l.status)).length,
  };
  $$('[data-count]').forEach(el => (el.textContent = c[el.dataset.count]));
  const contatados = L.filter(l => l.status !== 'novo').length;
  $('#taxa').textContent = `${contatados ? Math.round((c.fechados / contatados) * 100) : 0}% dos contatados`;
}

function renderPainel() {
  const L = state.leads, max = Math.max(1, ...STATUS.map(([id]) => L.filter(l => l.status === id).length));
  $('#funnel').innerHTML = STATUS.map(([id, nome, cor]) => {
    const k = L.filter(l => l.status === id).length;
    return `<div class="fn-row" style="--c:${cor}" data-goto-status="${id}"><span>${nome}</span><div class="fn-bar"><i data-w="${(k / max) * 100}"></i></div><b>${k}</b></div>`;
  }).join('');
  requestAnimationFrame(() => $$('#funnel i').forEach(i => (i.style.width = i.dataset.w + '%')));

  const hoje = today();
  const fu = L.filter(l => l.proximo_contato && !['fechado', 'perdido'].includes(l.status)).sort((a, b) => a.proximo_contato.localeCompare(b.proximo_contato)).slice(0, 6);
  $('#followups').innerHTML = fu.length ? fu.map(l => {
    const cls = l.proximo_contato < hoje ? 'late' : l.proximo_contato === hoje ? 'today' : '';
    return `<li data-open="${l.id}"><div class="avatar" style="--c:${svcOf(l).cor}">${esc(initials(l.nome))}</div><div class="mi-t"><b>${esc(l.nome)}</b><small>${esc(stOf(l).nome)}</small></div><span class="date ${cls}">${l.proximo_contato === hoje ? 'Hoje' : fmtDate(l.proximo_contato)}</span></li>`;
  }).join('') : `<li class="empty" style="cursor:default"><div><img class="empty-polvo" src="img/polvo-calendario.webp" alt="" width="300" height="300"><b>Nada agendado</b>Marque um próximo retorno dentro do lead.</div></li>`;

  $('#services-grid').innerHTML = SERVICOS.map(([id, nome, cor]) => {
    const ls = L.filter(l => l.servico === id), tot = ls.length, cont = ls.filter(l => l.status !== 'novo').length;
    return `<button class="svc" style="--c:${cor}" data-goto-svc="${id}"><b>${nome}</b><strong>${tot}<small>${cont} contatados</small></strong><div class="bar"><i style="width:${tot ? (cont / tot) * 100 : 0}%"></i></div></button>`;
  }).join('');
}

function renderChips() {
  const L = state.leads;
  $('#svc-chips').innerHTML = [['todos', 'Todos', ''], ...SERVICOS].map(([id, nome, cor]) => {
    const k = id === 'todos' ? L.length : L.filter(l => l.servico === id).length;
    return `<button class="chip ${state.svc === id ? 'on' : ''}" ${cor ? `style="--c:${cor}"` : ''} data-svc="${id}">${cor ? '<i></i>' : ''}${nome}<small>${k}</small></button>`;
  }).join('');
  $('#status-seg').innerHTML = [['todos', 'Todos'], ...STATUS].map(([id, nome]) =>
    `<button class="${state.status === id ? 'on' : ''}" data-status="${id}">${nome}</button>`).join('');
}

function leadCard(l, i) {
  const s = svcOf(l), st = stOf(l);
  return `<article class="lead" data-open="${l.id}" style="animation-delay:${Math.min(i, 12) * 30}ms">
    <div class="lead-h"><div class="avatar" style="--c:${s.cor}">${esc(initials(l.nome))}</div>
      <div class="t"><b>${esc(l.nome)}</b><small><svg><use href="#i-pin"/></svg>${esc([l.segmento, [l.cidade, l.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ') || 'Sem localização')}</small></div>
      <span class="pill" style="--c:${st.cor}">${st.nome}</span></div>
    <p class="why">${esc(l.motivo || 'Sem motivo anotado.')}</p>
    <div class="lead-tags"><span class="tag" style="--c:${s.cor}">${s.nome}</span>${l.proximo_contato ? `<span class="tag" style="--c:#FFC24B">↻ ${fmtDate(l.proximo_contato)}</span>` : ''}</div>
    <div class="lead-f">
      <a class="btn btn-wa" href="${waLink(l)}" target="_blank" rel="noopener" data-wa="${l.id}"><svg><use href="#i-wa"/></svg>WhatsApp</a>
      <button class="btn btn-sent ${l.status === 'novo' ? '' : 'on'}" data-sent="${l.id}" aria-pressed="${l.status !== 'novo'}" title="${l.status === 'novo' ? 'Marcar como mensagem enviada' : 'Mensagem já enviada'}"><svg><use href="#i-check"/></svg><span>${l.status === 'novo' ? 'Enviei' : 'Enviada'}</span></button>
      <button class="btn btn-ghost" data-copy="${l.id}" aria-label="Copiar mensagem"><svg><use href="#i-copy"/></svg></button>
      ${l.instagram ? `<a class="btn btn-ghost" href="${esc(igLink(l.instagram))}" target="_blank" rel="noopener" aria-label="Instagram"><svg><use href="#i-ig"/></svg></a>` : ''}
    </div></article>`;
}

function renderLeads() {
  renderChips();
  const list = filtered();
  $('#result-count').textContent = `${list.length} ${list.length === 1 ? 'lead' : 'leads'}`;
  $('#clear-filters').hidden = state.svc === 'todos' && state.status === 'todos' && !state.q;
  $('#lead-list').innerHTML = list.length ? list.map(leadCard).join('')
    : `<div class="empty card" style="grid-column:1/-1"><img class="empty-polvo" src="img/polvo.webp" alt="" width="660" height="720"><b>Nenhum lead aqui</b>Ajuste os filtros ou adicione um novo cliente.</div>`;
}

function renderBoard() {
  const list = filtered();
  $('#board').innerHTML = STATUS.map(([id, nome, cor]) => {
    const ls = list.filter(l => l.status === id);
    return `<section class="col" style="--c:${cor}" data-col="${id}"><header class="col-h"><i></i>${nome}<em>${ls.length}</em></header>
      <div class="col-body">${ls.map(l => `<div class="kc" draggable="true" data-id="${l.id}" data-open="${l.id}"><b>${esc(l.nome)}</b><small>${esc([l.cidade, l.uf].filter(Boolean).join('/') || l.segmento || '')}</small><span class="tag" style="--c:${svcOf(l).cor}">${svcOf(l).nome}</span></div>`).join('')}</div></section>`;
  }).join('');
}

/* ---------------- navegação ---------------- */
function go(view) {
  if (!VIEWS[view]) view = 'painel';
  state.view = view;
  $$('.view').forEach(v => (v.hidden = v.id !== 'view-' + view));
  $$('[data-view]').forEach(a => a.classList.toggle('on', a.dataset.view === view));
  $('#top-eyebrow').textContent = view === 'painel' ? new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }) : VIEWS[view][0];
  $('#top-title').textContent = VIEWS[view][1];
  const tp = $('#top-polvo'); tp.hidden = view === 'painel'; if (view !== 'painel') tp.src = `img/polvo-${view === 'funil' ? 'cartoes' : 'celular'}.webp`;
  document.body.className = 'v-' + view;
  if (location.hash !== '#' + view) history.replaceState(null, '', '#' + view);
  render();
  window.scrollTo({ top: 0 });
}

/* ---------------- sheet ---------------- */
const form = $('#lead-form');
function fillServicos() { $('#f-servico').innerHTML = SERVICOS.map(([id, nome]) => `<option value="${id}">${nome}</option>`).join(''); }

function renderStatusPick(cur) {
  $('#status-pick').innerHTML = STATUS.map(([id, nome, cor]) => `<button type="button" role="radio" aria-checked="${cur === id}" class="${cur === id ? 'on' : ''}" style="--c:${cor}" data-pick="${id}">${nome}</button>`).join('');
}

function openSheet(lead) {
  state.editing = lead || null;
  form.reset();
  const l = lead || { status: 'novo', servico: state.svc !== 'todos' ? state.svc : 'sites' };
  for (const el of form.elements) if (el.name) el.value = l[el.name] ?? '';
  if (l.valor != null && l.valor !== '') form.valor.value = String(l.valor).replace('.', ',');
  form.dataset.status = l.status;
  renderStatusPick(l.status);
  $('#sheet-eyebrow').textContent = lead ? svcOf(lead).nome : 'Novo lead';
  $('#sheet-title').textContent = lead ? lead.nome : 'Adicionar cliente';
  const av = $('#sheet-avatar'); av.textContent = lead ? initials(lead.nome) : '+'; av.style.setProperty('--c', svcOf(l).cor);
  $('#del-btn').hidden = !lead;
  $('#quick').hidden = !lead;
  if (lead) {
    $('#q-wa').href = waLink(lead); $('#q-wa').dataset.wa = lead.id;
    $('#q-ig').hidden = !lead.instagram; $('#q-ig').href = igLink(lead.instagram);
  }
  $('#scrim').hidden = false; $('#sheet').hidden = false;
  document.body.style.overflow = 'hidden';
  if (!lead) setTimeout(() => form.nome.focus(), 250);
}
function closeSheet() { $('#scrim').hidden = true; $('#sheet').hidden = true; document.body.style.overflow = ''; state.editing = null; }

async function save(e) {
  e.preventDefault();
  const fd = Object.fromEntries(new FormData(form));
  const row = {
    ...fd, status: form.dataset.status || 'novo', uf: (fd.uf || '').toUpperCase() || null,
    instagram: fd.instagram ? fd.instagram.replace(/^https?:\/\/(www\.)?instagram\.com\//, '@').replace(/\/$/, '') : null,
    valor: fd.valor ? Number(fd.valor.replace(/\./g, '').replace(',', '.')) || null : null,
    proximo_contato: fd.proximo_contato || null,
  };
  for (const k of Object.keys(row)) if (row[k] === '') row[k] = null;
  const btn = form.querySelector('[type=submit]'); btn.disabled = true;
  const q = state.editing ? db.from('leads').update(row).eq('id', state.editing.id).select().single() : db.from('leads').insert(row).select().single();
  const { data, error } = await q; btn.disabled = false;
  if (error) return toast('Erro ao salvar: ' + error.message);
  if (state.editing) state.leads = state.leads.map(l => (l.id === data.id ? data : l)); else state.leads.unshift(data);
  if (row.status === 'fechado' && state.editing?.status !== 'fechado') party(data.nome);
  closeSheet(); render(); toast(state.editing ? 'Lead atualizado' : 'Lead adicionado');
}

let partyT;
function party(nome) {
  const p = $('#party'); $('#party-name').textContent = nome || '';
  p.hidden = false; p.classList.remove('go'); void p.offsetWidth; p.classList.add('go');
  clearTimeout(partyT); partyT = setTimeout(() => (p.hidden = true), 2600);
  p.onclick = () => (p.hidden = true);
}

async function setStatus(id, status, silent) {
  const old = state.leads.find(l => l.id === id); if (!old || old.status === status) return;
  const prev = old.status, patch = { status };
  if (status === 'enviado' && !old.contatado_em) patch.contatado_em = new Date().toISOString();
  Object.assign(old, patch); render();
  const { error } = await db.from('leads').update(patch).eq('id', id);
  if (error) { old.status = prev; render(); return toast('Erro: ' + error.message); }
  if (status === 'fechado' && !silent) party(old.nome);
  if (!silent) toast(`Movido para ${ST[status].nome}`, 'Desfazer', () => setStatus(id, prev, true));
}

async function remove() {
  const l = state.editing; if (!l || !confirm(`Excluir "${l.nome}"? Não dá para desfazer.`)) return;
  const { error } = await db.from('leads').delete().eq('id', l.id);
  if (error) return toast('Erro: ' + error.message);
  state.leads = state.leads.filter(x => x.id !== l.id); closeSheet(); render(); toast('Lead excluído');
}

async function copyMsg(id) {
  const l = state.leads.find(x => x.id === id);
  if (!l?.mensagem) return toast('Esse lead ainda não tem mensagem');
  await navigator.clipboard.writeText(l.mensagem); toast('Mensagem copiada');
}

/* ---------------- eventos ---------------- */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-view],[data-action],[data-svc],[data-status],[data-goto-svc],[data-goto-status],[data-copy],[data-wa],[data-sent],[data-pick],[data-open]');
  if (!t) return;
  const d = t.dataset;
  if (d.sent) { e.preventDefault(); const l = state.leads.find(x => x.id === d.sent); if (!l) return; return setStatus(l.id, l.status === 'novo' ? 'enviado' : l.status === 'enviado' ? 'novo' : l.status); }
  if (d.wa) { const l = state.leads.find(x => x.id === d.wa); if (l?.status === 'novo') setTimeout(() => setStatus(l.id, 'enviado'), 400); return; }
  if (d.view) { e.preventDefault(); return go(d.view); }
  if (d.action === 'novo') return openSheet();
  if (d.action === 'fechar') return closeSheet();
  if (d.action === 'busca') { document.body.classList.add('searching'); $('#q').focus(); return; }
  if (d.svc) { state.svc = d.svc; return renderLeads(); }
  if (d.status && t.closest('#status-seg')) { state.status = d.status; return renderLeads(); }
  if (d.gotoSvc) { state.svc = d.gotoSvc; state.status = 'todos'; return go('leads'); }
  if (d.gotoStatus) { state.status = d.gotoStatus; state.svc = 'todos'; return go('leads'); }
  if (d.copy) { e.stopPropagation(); return copyMsg(d.copy); }
  if (d.pick) { form.dataset.status = d.pick; return renderStatusPick(d.pick); }
  if (d.open && !e.target.closest('a,button')) return openSheet(state.leads.find(l => l.id === d.open));
});

$('#q').addEventListener('input', e => { state.q = e.target.value; if (state.view === 'painel') go('leads'); else render(); });
$('#clear-filters').onclick = () => { state.svc = 'todos'; state.status = 'todos'; state.q = ''; $('#q').value = ''; renderLeads(); };
$('#scrim').onclick = closeSheet;
$('#del-btn').onclick = remove;
$('#q-copy').onclick = () => state.editing && copyMsg(state.editing.id);
form.addEventListener('submit', save);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet();
  if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') { e.preventDefault(); $('#q').focus(); }
});
window.addEventListener('hashchange', () => { if (/k=/.test(location.hash)) { getKey(); return location.reload(); } const v = location.hash.slice(1); if (VIEWS[v] && v !== state.view) go(v); });

// arrastar no quadro
let dragId = null;
document.addEventListener('dragstart', e => { const k = e.target.closest?.('.kc'); if (!k) return; dragId = k.dataset.id; k.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; });
document.addEventListener('dragend', e => { e.target.closest?.('.kc')?.classList.remove('drag'); $$('.col.over').forEach(c => c.classList.remove('over')); });
document.addEventListener('dragover', e => { const c = e.target.closest?.('.col'); if (!c || !dragId) return; e.preventDefault(); $$('.col.over').forEach(x => x !== c && x.classList.remove('over')); c.classList.add('over'); });
document.addEventListener('drop', e => { const c = e.target.closest?.('.col'); if (!c || !dragId) return; e.preventDefault(); setStatus(dragId, c.dataset.col); dragId = null; });

// arrastar o sheet para baixo no celular
(() => {
  const sh = $('#sheet'); let y0 = null, dy = 0;
  sh.addEventListener('touchstart', e => { if (e.target.closest('.fields') && $('.fields').scrollTop > 0) return; if (e.target.closest('input,textarea,select')) return; y0 = e.touches[0].clientY; });
  sh.addEventListener('touchmove', e => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); sh.style.transform = `translateY(${dy}px)`; });
  sh.addEventListener('touchend', () => { if (y0 == null) return; sh.style.transform = ''; if (dy > 120) closeSheet(); y0 = null; dy = 0; });
})();

const KEY = getKey();
fillServicos();
go(location.hash.slice(1).split('&')[0]);
boot();

/* ---------------- minipolvos andando ---------------- */
(() => {
  const POSES = ['polvo', 'polvo-celular', 'polvo-calendario', 'polvo-trofeu', 'polvo-cartoes'];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const walkers = [];
  let poseI = Math.floor(Math.random() * POSES.length);
  const rnd = (a, b) => a + Math.random() * (b - a);

  function track(host) {
    if (!host) return null;
    host.classList.add('has-track');
    const t = document.createElement('div'); t.className = 'track'; host.prepend(t); return t;
  }
  function spawn(t, n, min = 38, max = 52) {
    if (!t) return;
    for (let i = 0; i < n; i++) {
      const el = document.createElement('span'); el.className = 'mini';
      const s = Math.round(rnd(min, max)); el.style.setProperty('--s', s + 'px');
      const img = new Image(); img.src = `img/${POSES[poseI++ % POSES.length]}.webp`; img.alt = ''; img.decoding = 'async';
      img.style.animationDelay = `-${rnd(0, .4).toFixed(2)}s`;
      el.appendChild(img); t.appendChild(el);
      walkers.push({ el, t, s, x: -1, v: rnd(16, 34) * (Math.random() < .5 ? -1 : 1), pause: rnd(0, 2) });
    }
  }

  spawn($('#ground'), 4, 44, 58);
  spawn(track($('.side-foot')), 2, 36, 46);
  spawn(track($('#view-painel .kpis')), 2);
  spawn(track($('#view-painel .grid-2')), 2);
  spawn(track($$('#view-painel > .card').pop()), 1);
  spawn(track($('#view-leads .result-line')), 3);
  spawn(track($('#view-funil')), 3);

  let last = 0, running = false;
  function tick(now) {
    const dt = Math.min(.05, (now - last) / 1000 || 0); last = now;
    for (const w of walkers) {
      if (!w.t.offsetParent && w.t.id !== 'ground') continue;
      const W = Math.max(0, w.t.clientWidth - w.s);
      if (w.x < 0) w.x = rnd(0, W);
      if (calm) { w.el.classList.add('idle'); w.el.style.transform = `translateX(${w.x}px)`; continue; }
      if (w.pause > 0) {
        w.pause -= dt; w.el.classList.add('idle');
      } else {
        w.el.classList.remove('idle');
        w.x += w.v * dt;
        if (w.x <= 0 || w.x >= W) { w.x = Math.max(0, Math.min(W, w.x)); w.v = -w.v; }
        const r = Math.random();
        if (r < .0025) w.pause = rnd(1, 3.5);
        else if (r < .0035) w.v = -w.v;
        else if (r < .0042 && !w.el.classList.contains('hop')) { w.el.classList.add('hop'); setTimeout(() => w.el.classList.toggle('hop', false), 560); }
      }
      w.el.style.transform = `translateX(${w.x.toFixed(1)}px) scaleX(${w.v < 0 ? -1 : 1})`;
    }
    running = !document.hidden;
    if (running) requestAnimationFrame(tick);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !running) { last = performance.now(); running = true; requestAnimationFrame(tick); } });
  running = true; requestAnimationFrame(tick);
})();
