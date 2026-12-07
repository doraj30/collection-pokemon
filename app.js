const STORAGE_KEY = 'poke-collection-v1';
const API_BASE = 'https://api.pokemontcg.io/v2';
const PROXY_BASE = 'https://api.allorigins.win/raw?url=';
const FETCH_TIMEOUT = 15000;
const API_SELECT = 'id,name,set,number,rarity,images,cardmarket,tcgplayer';
const SOURCES = ['eBay', 'Vinted', 'Cardmarket'];
const CONDITIONS = ['Neuve (Mint)', 'Excellent', 'Bon état', 'Correct', 'Abîmé'];
const SEALED_TYPES = [
  'Booster',
  'Pack de 3 boosters',
  'Booster Box (36 boosters)',
  'ETB (Elite Trainer Box)',
  'Display / Bundle',
  'Boîte collection',
  'Tin (boîte métal)',
  'Pack premium / Duo',
  'Autre'
];

const eurFmt = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });

let state = { items: [] };
let searchResults = [];
let editingId = null;
let modalDraftPrices = [];

const $ = (sel) => document.querySelector(sel);

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) state = JSON.parse(raw);
    if (!Array.isArray(state.items)) state.items = [];
  } catch (e) {
    state = { items: [] };
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function uid() {
  return (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(36).slice(2));
}

function eur(n) {
  return n == null || isNaN(n) ? '—' : eurFmt.format(n);
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function apiFetch(path) {
  const url = `${API_BASE}${path}`;
  const options = { signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(FETCH_TIMEOUT) : undefined };
  try {
    const res = await fetch(url, options);
    if (res.status === 429) throw new Error('ratelimit');
    if (!res.ok) throw new Error('http-' + res.status);
    return await res.json();
  } catch (e) {
    if (e && e.message === 'ratelimit') throw e;
    if (location.protocol === 'file:') throw new Error('file-protocol');
    const proxied = await fetch(PROXY_BASE + encodeURIComponent(url), { signal: options.signal });
    if (!proxied.ok) throw new Error('proxy-' + proxied.status);
    return await proxied.json();
  }
}

function apiErrorMessage(e) {
  if (e && e.message === 'ratelimit') return 'Limite d’appels à l’API gratuite atteinte : réessaie dans quelques minutes.';
  if (e && e.message === 'file-protocol') return 'Tu as ouvert le fichier en double-cliquant dessus : le navigateur bloque alors les appels aux API. Ouvre le site en ligne (https://doraj30.github.io/collection-pokemon/) ou passe par un petit serveur local.';
  if (navigator.onLine === false) return 'Tu n’as pas de connexion Internet : reconnecte-toi puis réessaie.';
  return 'Erreur réseau : impossible de joindre l’API Pokémon TCG. Vérifie ta connexion puis réessaie.';
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => t.classList.add('hidden'), 2600);
}

function priceInfo(item) {
  const parts = [];
  if (item.includeAuto !== false && item.autoPrice != null) {
    parts.push({ source: item.autoSource || 'Auto', price: item.autoPrice, auto: true });
  }
  (item.manualPrices || []).forEach((p) => {
    if (p.price != null && p.price !== '') parts.push({ source: p.source, price: Number(p.price), auto: false, label: p.label || '' });
  });
  const avg = parts.length ? parts.reduce((s, p) => s + p.price, 0) / parts.length : null;
  return { avg, parts };
}

function itemValue(item) {
  const { avg } = priceInfo(item);
  return avg == null ? null : avg * (item.quantity || 1);
}

function itemInvested(item) {
  return item.purchasePrice != null && item.purchasePrice !== '' ? Number(item.purchasePrice) * (item.quantity || 1) : null;
}

function autoPriceFromCard(card) {
  const cm = card.cardmarket && card.cardmarket.prices;
  if (cm) {
    const p = cm.trendPrice || cm.averageSellPrice || cm.lowPriceExPlus || null;
    if (p) return { autoPrice: p, autoSource: 'Cardmarket', autoUpdatedAt: card.cardmarket.updatedAt || null };
  }
  const tp = card.tcgplayer && card.tcgplayer.prices;
  if (tp) {
    const v = Object.values(tp)[0];
    if (v && v.market) return { autoPrice: v.market, autoSource: 'TCGPlayer', autoUpdatedAt: card.tcgplayer.updatedAt || null };
  }
  return { autoPrice: null, autoSource: null, autoUpdatedAt: null };
}

function sourceClass(source) {
  const s = (source || '').toLowerCase();
  if (s.includes('vinted')) return 'src-vinted';
  if (s.includes('cardmarket')) return 'src-cardmarket';
  if (s.includes('ebay')) return 'src-ebay';
  return 'src-auto';
}

function switchTab(name) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.id === name));
}

function renderAll() {
  renderDashboard();
  renderCollection();
  $('#tab-count').textContent = state.items.length ? state.items.length : '';
  saveState();
}

function renderDashboard() {
  let total = 0, hasValue = false, invested = 0, hasInvested = false;
  let cardCount = 0, sealedCount = 0, units = 0;
  const valued = [];

  state.items.forEach((item) => {
    const v = itemValue(item);
    const inv = itemInvested(item);
    if (v != null) { total += v; hasValue = true; }
    if (inv != null) { invested += inv; hasInvested = true; }
    units += item.quantity || 1;
    if (item.kind === 'card') cardCount++; else sealedCount++;
    if (v != null) valued.push({ item, v });
  });

  $('#stat-total').textContent = hasValue ? eur(total) : '—';
  $('#stat-total-sub').textContent = hasValue ? 'Somme des moyennes de prix de vente' : 'Ajoute des prix pour estimer la valeur';

  $('#stat-invested').textContent = hasInvested ? eur(invested) : '—';
  $('#stat-invested-sub').textContent = hasInvested ? 'Prix payés à l\u2019achat' : 'Renseigne tes prix d\u2019achat';

  const pl = hasValue && hasInvested ? total - invested : null;
  const plEl = $('#stat-pl');
  plEl.textContent = pl == null ? '—' : (pl >= 0 ? '+' : '') + eur(pl).replace('-', '-');
  plEl.classList.toggle('pl-pos', pl != null && pl >= 0);
  plEl.classList.toggle('pl-neg', pl != null && pl < 0);
  $('#stat-pl-sub').textContent = pl == null
    ? 'Nécessite valeur + investissement'
    : (pl >= 0 ? '📈 ' : '📉 ') + (invested ? ((pl / invested) * 100).toFixed(1) + ' %' : '');

  $('#stat-count').textContent = state.items.length;
  $('#stat-count-sub').textContent = `${cardCount} carte(s) • ${sealedCount} produit(s) scellé(s) • ${units} unité(s)`;

  const top = valued.sort((a, b) => b.v - a.v).slice(0, 8);
  const topEl = $('#top-items');
  if (!top.length) {
    topEl.innerHTML = '<div class="empty">Aucun objet valorisé pour l\u2019instant.<br>Ajoute des cartes dans l\u2019onglet « ➕ Ajouter une carte ».</div>';
    return;
  }
  topEl.innerHTML = top.map(({ item, v }) => `
    <div class="top-row">
      ${item.image ? `<img src="${esc(item.image)}" alt="" loading="lazy" />` : '<div style="width:44px"></div>'}
      <div>
        <div class="t-name">${esc(item.name)}</div>
        <div class="t-set">${esc(item.setName || item.type || '')}${item.number ? ' • n° ' + esc(item.number) : ''}</div>
      </div>
      <div class="t-qty">× ${item.quantity}</div>
      <div class="t-value">${eur(v)}</div>
    </div>
  `).join('');
}

function renderCollection() {
  const grid = $('#items-grid');
  const filterText = ($('#filter-text').value || '').toLowerCase().trim();
  const kind = $('#filter-kind').value;

  const items = state.items.filter((it) => {
    if (kind !== 'all' && it.kind !== kind) return false;
    if (!filterText) return true;
    const hay = `${it.name} ${it.setName || ''} ${it.number || ''} ${it.rarity || ''} ${it.type || ''}`.toLowerCase();
    return hay.includes(filterText);
  });

  if (!state.items.length) {
    grid.innerHTML = '<div class="empty">Ta collection est vide.<br>Commence par ajouter une carte ou un produit scellé. 🎴</div>';
    return;
  }
  if (!items.length) {
    grid.innerHTML = '<div class="empty">Aucun objet ne correspond au filtre.</div>';
    return;
  }

  grid.innerHTML = items.map((item) => {
    const { avg, parts } = priceInfo(item);
    const v = itemValue(item);
    const inv = itemInvested(item);
    const pl = v != null && inv != null ? v - inv : null;
    const badges = parts.map((p) => `<span class="badge ${sourceClass(p.source)}">${esc(p.source)} : ${eur(p.price)}</span>`).join('');
    return `
      <div class="item-card" data-id="${esc(item.id)}">
        <div class="img-wrap">${item.image ? `<img src="${esc(item.image)}" alt="${esc(item.name)}" loading="lazy" />` : '<span style="font-size:2.4rem">📦</span>'}</div>
        <div>
          <div class="i-name">${esc(item.name)}</div>
          <div class="i-set">${esc(item.setName || item.type || '')}${item.number ? ' • n° ' + esc(item.number) : ''}${item.condition ? ' • ' + esc(item.condition) : ''}</div>
        </div>
        <div class="i-badges">${badges || '<span class="badge">Aucun prix renseigné</span>'}</div>
        <div class="i-price-row">
          <span class="i-avg">${avg == null ? '—' : eur(avg)}</span>
          <span class="i-avg-label">moyenne × ${item.quantity}</span>
          ${pl != null ? `<span class="i-pl ${pl >= 0 ? 'pl-pos' : 'pl-neg'}">${(pl >= 0 ? '+' : '') + eur(pl)}</span>` : ''}
        </div>
        <div class="i-meta">Achat : ${inv == null ? '—' : eur(inv)}${item.autoUpdatedAt ? ` • MAJ auto : ${esc(item.autoUpdatedAt.slice(0, 10))}` : ''}</div>
        <div class="i-actions">
          <button class="btn btn-small act-edit" data-id="${esc(item.id)}">✏️ Prix / détails</button>
          ${item.kind === 'card' ? `<button class="btn btn-small act-refresh" data-id="${esc(item.id)}" title="Actualiser le prix automatique">🔄</button>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

function renderResults() {
  const grid = $('#results-grid');
  if (!searchResults.length) {
    grid.innerHTML = '';
    return;
  }
  grid.innerHTML = searchResults.map((card) => {
    const auto = autoPriceFromCard(card);
    const cm = card.cardmarket && card.cardmarket.prices;
    return `
      <div class="item-card">
        <div class="img-wrap"><img src="${esc(card.images.small)}" alt="${esc(card.name)}" loading="lazy" /></div>
        <div>
          <div class="i-name">${esc(card.name)}</div>
          <div class="i-set">${esc(card.set.name)} • n° ${esc(card.number)}${card.rarity ? ' • ' + esc(card.rarity) : ''}</div>
        </div>
        <div class="i-badges">
          ${cm && (cm.trendPrice || cm.averageSellPrice) ? `<span class="badge src-cardmarket">Cardmarket : ${eur(cm.trendPrice || cm.averageSellPrice)}</span>` : ''}
          ${auto && auto.autoSource === 'TCGPlayer' ? `<span class="badge src-auto">TCGPlayer : ${eur(auto.autoPrice)}</span>` : ''}
          ${!auto || auto.autoPrice == null ? '<span class="badge">Pas de prix auto</span>' : ''}
        </div>
        <div class="i-price-row">
          <span class="i-avg">${auto && auto.autoPrice != null ? eur(auto.autoPrice) : '—'}</span>
          <span class="i-avg-label">prix auto</span>
        </div>
        <div class="i-actions">
          <button class="btn btn-small btn-primary act-add-card" data-id="${esc(card.id)}">➕ Ajouter</button>
        </div>
      </div>
    `;
  }).join('');
}

async function doSearch(query) {
  const status = $('#search-status');
  status.textContent = 'Recherche en cours…';
  let data = [];
  try {
    const path1 = `/cards?q=${encodeURIComponent(`name:"${query}"`)}&pageSize=24&orderBy=name&select=${API_SELECT}`;
    let json = await apiFetch(path1);
    data = json.data || [];
    if (!data.length) {
      const path2 = `/cards?q=${encodeURIComponent(query)}&pageSize=24&select=${API_SELECT}`;
      json = await apiFetch(path2);
      data = json.data || [];
    }
  } catch (e) {
    status.textContent = apiErrorMessage(e);
    return;
  }
  searchResults = data;
  status.textContent = data.length
    ? `${data.length} carte(s) trouvée(s) pour « ${query} ». Clique sur « Ajouter » pour l\u2019ajouter à ta collection.`
    : `Aucun résultat pour « ${query} ». Essaie le nom anglais (ex. Dracaufeu → Charizard).`;
  renderResults();
}

function addCardToCollection(card) {
  const auto = autoPriceFromCard(card);
  state.items.push({
    id: uid(),
    kind: 'card',
    cardId: card.id,
    name: card.name,
    setName: card.set ? card.set.name : '',
    number: card.number || '',
    rarity: card.rarity || '',
    image: card.images ? card.images.small : '',
    quantity: 1,
    condition: CONDITIONS[0],
    purchasePrice: null,
    purchaseDate: '',
    includeAuto: true,
    manualPrices: [],
    ...auto
  });
  renderAll();
  toast(`« ${card.name} » ajouté à ta collection 🎉`);
}

async function refreshItemAutoPrice(id) {
  const item = state.items.find((i) => i.id === id);
  if (!item || item.kind !== 'card') return;
  try {
    const json = await apiFetch(`/cards/${item.cardId}?select=${API_SELECT}`);
    if (!json.data) throw new Error('not found');
    Object.assign(item, autoPriceFromCard(json.data));
    renderAll();
    toast(`Prix actualisé : ${item.name}`);
  } catch (e) {
    toast('Impossible d\u2019actualiser le prix pour le moment.');
  }
}

async function refreshAllPrices() {
  const btn = $('#refresh-all');
  const cards = state.items.filter((i) => i.kind === 'card');
  if (!cards.length) {
    toast('Aucune carte à actualiser (les produits scellés sont saisis manuellement).');
    return;
  }
  btn.disabled = true;
  let done = 0;
  for (const item of cards) {
    btn.textContent = `⏳ Actualisation… ${done + 1}/${cards.length}`;
    await refreshItemAutoPrice(item.id);
    done++;
    await new Promise((r) => setTimeout(r, 120));
  }
  btn.disabled = false;
  btn.textContent = '🔄 Actualiser tous les prix';
  toast(`${cards.length} carte(s) actualisée(s) ✅`);
}

function openModal(id) {
  const item = state.items.find((i) => i.id === id);
  if (!item) return;
  editingId = id;
  modalDraftPrices = JSON.parse(JSON.stringify(item.manualPrices || []));

  $('#modal-title').textContent = item.kind === 'card' ? 'Modifier la carte' : 'Modifier le produit scellé';
  $('#modal-item-header').innerHTML = `
    ${item.image ? `<img src="${esc(item.image)}" alt="" />` : ''}
    <div>
      <div style="font-weight:700">${esc(item.name)}</div>
      <div class="hint" style="margin:0">${esc(item.setName || item.type || '')}${item.number ? ' • n° ' + esc(item.number) : ''}</div>
    </div>`;

  $('#m-qty').value = item.quantity || 1;
  const condWrap = $('#m-condition-wrap');
  if (item.kind === 'card') {
    condWrap.style.display = '';
    $('#m-condition').innerHTML = CONDITIONS.map((c) => `<option value="${esc(c)}" ${c === item.condition ? 'selected' : ''}>${esc(c)}</option>`).join('');
  } else {
    condWrap.style.display = 'none';
  }
  $('#m-buy').value = item.purchasePrice ?? '';
  $('#m-date').value = item.purchaseDate || '';

  const autoBlock = $('#m-auto-block');
  if (item.kind === 'card') {
    autoBlock.style.display = '';
    $('#m-include-auto').checked = item.includeAuto !== false;
    $('#m-auto-info').innerHTML = item.autoPrice != null
      ? `Prix automatique : <strong>${eur(item.autoPrice)}</strong> via ${esc(item.autoSource)}${item.autoUpdatedAt ? ` (mis à jour le ${esc(item.autoUpdatedAt.slice(0, 10))})` : ''}`
      : 'Aucun prix automatique disponible pour cette carte.';
  } else {
    autoBlock.style.display = 'none';
  }

  renderModalPrices();
  updateModalSummary();
  $('#modal-overlay').classList.remove('hidden');
}

function closeModal() {
  $('#modal-overlay').classList.add('hidden');
  editingId = null;
}

function renderModalPrices() {
  const tbody = $('#m-prices-body');
  if (!modalDraftPrices.length) {
    tbody.innerHTML = '<tr><td colspan="4" class="hint" style="text-align:center;padding:10px">Aucun prix observé pour le moment.</td></tr>';
    return;
  }
  tbody.innerHTML = modalDraftPrices.map((p, idx) => `
    <tr>
      <td style="width:32%">
        <select data-idx="${idx}" class="mp-source">
          ${SOURCES.map((s) => `<option value="${s}" ${p.source === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </td>
      <td style="width:22%"><input type="number" min="0" step="0.01" value="${esc(p.price ?? '')}" data-idx="${idx}" class="mp-price" placeholder="0.00" /></td>
      <td><input type="text" value="${esc(p.label || '')}" data-idx="${idx}" class="mp-label" placeholder="Ex. vente aux enchères, lot de 3…" /></td>
      <td style="width:36px"><button type="button" class="remove-btn mp-remove" data-idx="${idx}" title="Supprimer">✕</button></td>
    </tr>
  `).join('');
}

function updateModalSummary() {
  const box = $('#m-summary');
  const item = state.items.find((i) => i.id === editingId);
  if (!item) return;
  const qty = Number($('#m-qty').value) || 1;
  const buy = $('#m-buy').value === '' ? null : Number($('#m-buy').value);
  const parts = [];
  if (item.kind === 'card' && $('#m-include-auto').checked && item.autoPrice != null) {
    parts.push({ source: item.autoSource || 'Auto', price: item.autoPrice });
  }
  modalDraftPrices.forEach((p) => {
    if (p.price != null && p.price !== '') parts.push({ source: p.source, price: Number(p.price) });
  });
  const avg = parts.length ? parts.reduce((s, p) => s + p.price, 0) / parts.length : null;
  const val = avg == null ? null : avg * qty;
  const inv = buy == null ? null : buy * qty;
  const pl = val != null && inv != null ? val - inv : null;

  const detail = parts.length
    ? parts.map((p) => `<span class="badge ${sourceClass(p.source)}" style="margin-right:6px">${esc(p.source)} : ${eur(p.price)}</span>`).join('')
    : '<span class="hint">Aucune source de prix active.</span>';

  box.innerHTML = `
    <div>${detail}</div>
    <div style="margin-top:8px">Moyenne des prix de vente : <strong>${avg == null ? '—' : eur(avg)}</strong></div>
    <div>Valeur totale (× ${qty}) : <strong>${val == null ? '—' : eur(val)}</strong></div>
    <div>Investissement : <strong>${inv == null ? '—' : eur(inv)}</strong>${pl != null ? ` • <span class="${pl >= 0 ? 'pl-pos' : 'pl-neg'}">Plus/moins-value : ${(pl >= 0 ? '+' : '') + eur(pl)}</span>` : ''}</div>
  `;
}

function saveModal(e) {
  e.preventDefault();
  const item = state.items.find((i) => i.id === editingId);
  if (!item) return;
  item.quantity = Math.max(1, Number($('#m-qty').value) || 1);
  if (item.kind === 'card') item.condition = $('#m-condition').value;
  item.purchasePrice = $('#m-buy').value === '' ? null : Number($('#m-buy').value);
  item.purchaseDate = $('#m-date').value;
  if (item.kind === 'card') item.includeAuto = $('#m-include-auto').checked;
  item.manualPrices = modalDraftPrices.filter((p) => p.price != null && p.price !== '');
  closeModal();
  renderAll();
  toast('Modifications enregistrées 💾');
}

function exportJson() {
  if (!state.items.length) {
    toast('La collection est vide, rien à exporter.');
    return;
  }
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `collection-pokemon-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast('Export téléchargé ⬇️');
}

function importJson(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!data || !Array.isArray(data.items)) throw new Error('format');
      const existing = new Set(state.items.map((i) => i.id));
      let added = 0;
      data.items.forEach((it) => {
        if (!it.id || !existing.has(it.id)) {
          if (!it.id) it.id = uid();
          state.items.push(it);
          existing.add(it.id);
          added++;
        }
      });
      renderAll();
      toast(`${added} objet(s) importé(s) ✅`);
    } catch (e) {
      toast('Fichier invalide : export JSON attendu.');
    }
  };
  reader.readAsText(file);
}

function initSealedForm() {
  $('#sealed-type').innerHTML = SEALED_TYPES.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('');
}

function submitSealed(e) {
  e.preventDefault();
  const name = $('#sealed-name').value.trim();
  const type = $('#sealed-type').value;
  const qty = Math.max(1, Number($('#sealed-qty').value) || 1);
  const buy = $('#sealed-buy').value === '' ? null : Number($('#sealed-buy').value);
  const date = $('#sealed-date').value;
  const market = $('#sealed-market').value === '' ? null : Number($('#sealed-market').value);
  const source = $('#sealed-market-source').value;

  const manualPrices = [];
  if (market != null) manualPrices.push({ id: uid(), source, price: market, label: 'Saisi à la création' });

  state.items.push({
    id: uid(),
    kind: 'sealed',
    name,
    type,
    setName: '',
    number: '',
    rarity: '',
    image: '',
    quantity: qty,
    condition: '',
    purchasePrice: buy,
    purchaseDate: date,
    includeAuto: false,
    autoPrice: null,
    autoSource: null,
    autoUpdatedAt: null,
    manualPrices
  });
  $('#sealed-form').reset();
  $('#sealed-qty').value = 1;
  renderAll();
  toast(`« ${name} » ajouté à ta collection 📦`);
}

function bindEvents() {
  $('#tabs').addEventListener('click', (e) => {
    const tab = e.target.closest('.tab');
    if (tab) switchTab(tab.dataset.tab);
  });

  $('#search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('#search-input').value.trim();
    if (q) doSearch(q);
  });

  $('#results-grid').addEventListener('click', (e) => {
    const btn = e.target.closest('.act-add-card');
    if (!btn) return;
    const card = searchResults.find((c) => c.id === btn.dataset.id);
    if (card) addCardToCollection(card);
  });

  $('#sealed-form').addEventListener('submit', submitSealed);

  $('#items-grid').addEventListener('click', (e) => {
    const edit = e.target.closest('.act-edit');
    if (edit) { openModal(edit.dataset.id); return; }
    const ref = e.target.closest('.act-refresh');
    if (ref) refreshItemAutoPrice(ref.dataset.id);
  });

  $('#filter-text').addEventListener('input', renderCollection);
  $('#filter-kind').addEventListener('change', renderCollection);

  $('#refresh-all').addEventListener('click', refreshAllPrices);
  $('#export-btn').addEventListener('click', exportJson);
  $('#import-file').addEventListener('change', (e) => {
    if (e.target.files[0]) importJson(e.target.files[0]);
    e.target.value = '';
  });

  $('#modal-close').addEventListener('click', closeModal);
  $('#modal-overlay').addEventListener('click', (e) => {
    if (e.target === $('#modal-overlay')) closeModal();
  });
  $('#modal-form').addEventListener('submit', saveModal);

  $('#m-qty').addEventListener('input', updateModalSummary);
  $('#m-buy').addEventListener('input', updateModalSummary);
  $('#m-include-auto').addEventListener('change', updateModalSummary);

  $('#m-add-price').addEventListener('click', () => {
    modalDraftPrices.push({ id: uid(), source: 'eBay', price: '', label: '' });
    renderModalPrices();
    updateModalSummary();
  });

  $('#m-prices-body').addEventListener('input', (e) => {
    const idx = Number(e.target.dataset.idx);
    const p = modalDraftPrices[idx];
    if (!p) return;
    if (e.target.classList.contains('mp-source')) p.source = e.target.value;
    if (e.target.classList.contains('mp-price')) p.price = e.target.value;
    if (e.target.classList.contains('mp-label')) p.label = e.target.value;
    updateModalSummary();
  });

  $('#m-prices-body').addEventListener('click', (e) => {
    const btn = e.target.closest('.mp-remove');
    if (!btn) return;
    modalDraftPrices.splice(Number(btn.dataset.idx), 1);
    renderModalPrices();
    updateModalSummary();
  });

  $('#m-delete').addEventListener('click', () => {
    const item = state.items.find((i) => i.id === editingId);
    if (!item) return;
    if (!confirm(`Supprimer « ${item.name} » de ta collection ?`)) return;
    state.items = state.items.filter((i) => i.id !== editingId);
    closeModal();
    renderAll();
    toast('Objet supprimé 🗑️');
  });

  $('#m-refresh-auto').addEventListener('click', async () => {
    const item = state.items.find((i) => i.id === editingId);
    if (!item || item.kind !== 'card') return;
    await refreshItemAutoPrice(item.id);
    openModal(editingId);
  });
}

loadState();
initSealedForm();
bindEvents();
renderAll();
