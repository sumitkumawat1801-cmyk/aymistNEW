const $ = (id) => document.getElementById(id);

const bag = $('bag');
const grid = $('grid');
const tabs = $('tabs');
const searchInput = $('q');
const dialog = $('pd');
const cartCount = $('n');
const cartList = $('list');
const cartTotal = $('total');
const waButton = $('wa');
const waChat = $('wa-chat');
const orderNote = $('order-note');
const slider = $('s');

const CART_STORAGE_KEY = 'aymist-cart';

let store = {
  name: 'AYMIST',
  whatsappNumber: '916375864957',
  currencySymbol: '₹',
  orderNote: 'Price, delivery aur payment WhatsApp par confirm honge.',
};
let products = [];
let categories = ['All'];
let activeTab = 'All';
let cart = {};
let lastOrderRequest = 0;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function money(price) {
  return price > 0 ? `${store.currencySymbol}${price}` : 'Price on request';
}

function findProduct(id) {
  return products.find((product) => product.id === id) || null;
}

function loadCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_STORAGE_KEY)) || {};
    const valid = {};
    for (const [id, qty] of Object.entries(saved)) {
      if (findProduct(id) && Number.isInteger(qty) && qty > 0) {
        valid[id] = qty;
      }
    }
    cart = valid;
  } catch {
    cart = {};
  }
}

function saveCart() {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  } catch {
    // Ignore storage errors (e.g. private browsing restrictions).
  }
}

function renderTabs() {
  tabs.innerHTML = categories
    .map(
      (cat) =>
        `<button type="button" class="${cat === activeTab ? 'on' : ''}" data-tab="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`
    )
    .join('');
}

function renderProducts(list) {
  if (!list.length) {
    grid.innerHTML = '<p>No products found.</p>';
    return;
  }

  grid.innerHTML = list
    .map((p) => {
      const firstImage = escapeHtml(p.img[0] || '');
      const meta = escapeHtml(p.size ? `${p.cat}, ${p.size}` : p.cat);
      const id = escapeHtml(p.id);
      const name = escapeHtml(p.name);
      return `<article class="card">
  <button type="button" class="pic" data-action="view" data-id="${id}" aria-label="View ${name}">
    <img src="${firstImage}" alt="${name}">
  </button>
  <div class="body">
    <small>${meta}</small>
    <h3>${name}</h3>
    <p>${escapeHtml(p.short)}</p>
    <span class="price">${escapeHtml(money(p.price))}</span>
    <div class="acts">
      <button type="button" data-action="add" data-id="${id}">Add to Cart</button>
      <button type="button" class="alt" data-action="view" data-id="${id}">View details</button>
    </div>
  </div>
</article>`;
    })
    .join('');
}

function renderFilteredProducts() {
  const query = searchInput.value.trim().toLowerCase();
  const filtered = products.filter((p) => {
    const matchesTab = activeTab === 'All' || p.cat === activeTab;
    const matchesQuery =
      !query ||
      `${p.name} ${p.cat} ${p.short || ''} ${p.info || ''}`.toLowerCase().includes(query);
    return matchesTab && matchesQuery;
  });

  renderTabs();
  renderProducts(filtered);
}

function openProductModal(id) {
  const p = findProduct(id);
  if (!p) return;

  const thumbs = p.img
    .map(
      (src) =>
        `<img src="${escapeHtml(src)}" alt="Another view" data-thumb="${escapeHtml(src)}">`
    )
    .join('');
  const sizeLabel = p.size ? ` | ${escapeHtml(p.size)}` : '';

  dialog.innerHTML = `<button type="button" class="alt" data-action="close-modal">Close</button>
<div class="pv" style="margin-top:14px">
  <div>
    <img id="big" src="${escapeHtml(p.img[0] || '')}" alt="${escapeHtml(p.name)}">
    <div class="th">${thumbs}</div>
  </div>
  <div>
    <h3>${escapeHtml(p.name)}</h3>
    <p class="price">${escapeHtml(money(p.price))}${sizeLabel}</p>
    <p>${escapeHtml(p.info)}</p>
    <p><b>How to use:</b> ${escapeHtml(p.use)}</p>
    <button type="button" style="margin-top:16px" data-action="modal-add" data-id="${escapeHtml(p.id)}">Add to Cart</button>
  </div>
</div>`;
  dialog.showModal();
}

function buildFallbackWhatsAppUrl(entries, totalText) {
  const num = String(store.whatsappNumber || '').replace(/\D/g, '');
  const message =
    `Hello ${store.name}, mujhe yeh order karna hai:\n` +
    entries.map(([id, qty]) => `• ${findProduct(id).name} × ${qty}`).join('\n') +
    (totalText ? `\n${totalText}` : '') +
    '\n\nName:\nDelivery address:';
  return `https://wa.me/${num}?text=${encodeURIComponent(message)}`;
}

async function syncWhatsAppLink(entries, totalText) {
  if (!entries.length) {
    waButton.hidden = true;
    waButton.style.display = 'none';
    waButton.removeAttribute('href');
    return;
  }

  waButton.hidden = false;
  waButton.style.display = 'block';
  waButton.href = buildFallbackWhatsAppUrl(entries, totalText);

  const requestId = ++lastOrderRequest;
  try {
    const res = await fetch('/api/orders/whatsapp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: entries.map(([id, qty]) => ({ id, qty })),
      }),
    });
    if (!res.ok) return;
    const data = await res.json();
    if (requestId === lastOrderRequest && data.url) {
      waButton.href = data.url;
      cartTotal.textContent =
        typeof data.total === 'number' ? `Total: ${data.currencySymbol}${data.total}` : '';
    }
  } catch {
    // Keep client-generated WhatsApp fallback link so checkout remains available.
  }
}

function drawCart() {
  const entries = Object.entries(cart).filter(([id, qty]) => findProduct(id) && qty > 0);
  cartCount.textContent = entries.reduce((sum, [, qty]) => sum + qty, 0);

  if (!entries.length) {
    cartList.innerHTML = '<li>Your cart is empty.</li>';
    cartTotal.textContent = '';
    saveCart();
    syncWhatsAppLink([], '');
    return;
  }

  cartList.innerHTML = entries
    .map(([id, qty]) => {
      const product = findProduct(id);
      const safeId = escapeHtml(id);
      return `<li>
  <span>${escapeHtml(product.name)}</span>
  <span style="white-space:nowrap">
    <button type="button" aria-label="Remove one" data-action="qty" data-id="${safeId}" data-delta="-1">−</button>
    <b>${qty}</b>
    <button type="button" aria-label="Add one" data-action="qty" data-id="${safeId}" data-delta="1">+</button>
  </span>
</li>`;
    })
    .join('');

  const allPriced = entries.every(([id]) => (findProduct(id)?.price || 0) > 0);
  const totalText = allPriced
    ? `Total: ${store.currencySymbol}${entries.reduce(
        (sum, [id, qty]) => sum + findProduct(id).price * qty,
        0
      )}`
    : '';
  cartTotal.textContent = totalText;

  saveCart();
  syncWhatsAppLink(entries, totalText);
}

function addToCart(id) {
  if (!findProduct(id)) return;
  cart[id] = (cart[id] || 0) + 1;
  drawCart();
  bag.classList.add('open');
}

function changeQty(id, delta) {
  if (!cart[id]) return;
  cart[id] += delta;
  if (cart[id] < 1) delete cart[id];
  drawCart();
}

function goToSlide(index) {
  slider.scrollTo({ left: index * slider.clientWidth, behavior: 'smooth' });
}

function bindEvents() {
  $('open-cart').addEventListener('click', () => bag.classList.add('open'));
  $('close-cart').addEventListener('click', () => bag.classList.remove('open'));
  searchInput.addEventListener('input', renderFilteredProducts);

  tabs.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-tab]');
    if (!btn) return;
    activeTab = btn.dataset.tab;
    renderFilteredProducts();
  });

  grid.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-action]');
    if (!btn) return;
    const { action, id } = btn.dataset;
    if (action === 'add') addToCart(id);
    if (action === 'view') openProductModal(id);
  });

  dialog.addEventListener('click', (event) => {
    const thumb = event.target.closest('img[data-thumb]');
    if (thumb) {
      const big = $('big');
      if (big) big.src = thumb.dataset.thumb;
      return;
    }
    const btn = event.target.closest('button[data-action]');
    if (!btn) return;
    const { action, id } = btn.dataset;
    if (action === 'close-modal') dialog.close();
    if (action === 'modal-add') {
      dialog.close();
      addToCart(id);
    }
  });

  cartList.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-action="qty"]');
    if (!btn) return;
    changeQty(btn.dataset.id, Number(btn.dataset.delta));
  });

  $('dots').addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-slide]');
    if (!btn) return;
    goToSlide(Number(btn.dataset.slide));
  });

  document.querySelectorAll('a[data-category]').forEach((link) => {
    link.addEventListener('click', () => {
      const cat = link.dataset.category;
      if (categories.includes(cat)) {
        activeTab = cat;
        renderFilteredProducts();
      }
    });
  });
}

async function init() {
  bindEvents();

  try {
    const [configRes, productsRes, categoriesRes] = await Promise.all([
      fetch('/api/config'),
      fetch('/api/products'),
      fetch('/api/categories'),
    ]);

    if (!configRes.ok || !productsRes.ok || !categoriesRes.ok) {
      throw new Error('Failed to load storefront data');
    }

    const [configData, productsData, categoriesData] = await Promise.all([
      configRes.json(),
      productsRes.json(),
      categoriesRes.json(),
    ]);

    if (configData.store) {
      store = { ...store, ...configData.store };
      if (waChat && store.whatsappNumber) {
        waChat.href = `https://wa.me/${String(store.whatsappNumber).replace(/\D/g, '')}`;
      }
      if (orderNote && store.orderNote) {
        orderNote.textContent = store.orderNote;
      }
    }

    products = Array.isArray(productsData.products) ? productsData.products : [];
    const apiCategories = Array.isArray(categoriesData.categories)
      ? categoriesData.categories
      : [];
    categories = ['All', ...apiCategories];

    loadCart();
    renderFilteredProducts();
    drawCart();
  } catch (err) {
    console.error(err);
    grid.innerHTML = '<p>Unable to load products right now. Please refresh the page.</p>';
  }

  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    setInterval(() => {
      if (!slider.clientWidth) return;
      goToSlide((Math.round(slider.scrollLeft / slider.clientWidth) + 1) % 3);
    }, 5000);
  }
}

init();
