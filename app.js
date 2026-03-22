/* ============================================
   نافع ستور - نظام الولاء
   app.js - Main Application Logic
   ============================================ */

'use strict';

// ===== STATE =====
const STATE = {
  apiUrl: localStorage.getItem('nafe3_api_url') || '',
  settings: { pointsRate: 5, pointsValue: 0.5, minRedeemPoints: 50 },
  customers: [],
  products: [],
  invoiceItems: [],
  selectedCustomer: null,
  isGuest: false,
  currentProfileId: null,
};

// ===== API =====
async function api(action, payload = {}) {
  if (!STATE.apiUrl) throw new Error('⚠️ لازم تحدد رابط الـ API في الإعدادات أولاً');
  const res = await fetch(STATE.apiUrl, {
    method: 'POST',
    body: JSON.stringify({ action, payload }),
    headers: { 'Content-Type': 'text/plain' },
  });
  const json = await res.json();
  if (!json.success) throw new Error(json.data?.error || 'حصل خطأ غير متوقع');
  return json.data;
}

// ===== TOAST =====
let toastTimer;
function showToast(msg, type = 'info', duration = 3000) {
  const t = document.getElementById('toast');
  clearTimeout(toastTimer);
  t.textContent = msg;
  t.className = `toast ${type}`;
  setTimeout(() => t.classList.add('show'), 10);
  toastTimer = setTimeout(() => t.classList.remove('show'), duration);
}

// ===== NAVIGATION =====
function navigate(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  const pageEl = document.getElementById(`page-${page}`);
  if (pageEl) pageEl.classList.add('active');
  const navEl = document.querySelector(`.nav-btn[data-page="${page}"]`);
  if (navEl) navEl.classList.add('active');
  // Load page data
  if (page === 'dashboard') loadDashboard();
  if (page === 'customers') renderCustomers();
  if (page === 'products') renderProducts();
  if (page === 'reports') initReportDates();
  if (page === 'purchase') resetInvoice();
  if (page === 'settings') loadSettingsUI();
}

// ===== MODALS =====
function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }
function closeModalOutside(e, id) { if (e.target === e.currentTarget) closeModal(id); }

// ===== INIT =====
async function init() {
  loadSettingsLocal();
  await Promise.all([loadSettings(), loadCustomers(), loadProducts()]);
  loadDashboard();
  // Set today's date for reports
  const today = new Date().toISOString().split('T')[0];
  document.getElementById('report-from').value = today;
  document.getElementById('report-to').value = today;
}

// ===== SETTINGS =====
function loadSettingsLocal() {
  const saved = localStorage.getItem('nafe3_settings');
  if (saved) Object.assign(STATE.settings, JSON.parse(saved));
}

async function loadSettings() {
  try {
    const data = await api('getSettings');
    Object.assign(STATE.settings, data);
    localStorage.setItem('nafe3_settings', JSON.stringify(STATE.settings));
  } catch (e) { /* use local */ }
}

function loadSettingsUI() {
  document.getElementById('set-rate').value = STATE.settings.pointsRate ?? 5;
  document.getElementById('set-value').value = STATE.settings.pointsValue ?? 0.5;
  document.getElementById('set-min').value = STATE.settings.minRedeemPoints ?? 50;
  document.getElementById('set-api-url').value = STATE.apiUrl;
}

async function saveSettings() {
  const payload = {
    pointsRate: parseFloat(document.getElementById('set-rate').value) || 5,
    pointsValue: parseFloat(document.getElementById('set-value').value) || 0.5,
    minRedeemPoints: parseInt(document.getElementById('set-min').value) || 50,
  };
  Object.assign(STATE.settings, payload);
  localStorage.setItem('nafe3_settings', JSON.stringify(STATE.settings));
  try {
    await api('saveSettings', payload);
    showToast('✅ تم حفظ الإعدادات', 'success');
  } catch (e) {
    showToast('💾 تم الحفظ محلياً فقط', 'warning');
  }
}

function saveApiUrl() {
  const url = document.getElementById('set-api-url').value.trim();
  STATE.apiUrl = url;
  localStorage.setItem('nafe3_api_url', url);
  showToast('✅ تم حفظ الرابط', 'success');
}

// ===== CUSTOMERS =====
async function loadCustomers() {
  try {
    STATE.customers = await api('getCustomers');
    renderCustomers();
  } catch (e) { /* offline mode */ }
}

function renderCustomers(list = null) {
  const data = list ?? STATE.customers;
  const container = document.getElementById('customers-list');
  if (!data.length) {
    container.innerHTML = '<div class="empty-state"><div class="empty-icon">👥</div><p>لا يوجد عملاء بعد<br>اضغط + إضافة لبدء التسجيل</p></div>';
    return;
  }
  container.innerHTML = data.map(c => `
    <div class="customer-item" onclick="openCustomerProfile('${c.id}')">
      <div class="customer-avatar">${c.name.charAt(0)}</div>
      <div class="customer-info">
        <div class="customer-name">${c.name}</div>
        <div class="customer-phone">${c.phone}</div>
      </div>
      <div class="customer-pts-badge">
        <div class="pts-num">${formatNum(c.points)}</div>
        <div class="pts-txt">نقطة</div>
      </div>
    </div>
  `).join('');
}

function filterCustomers() {
  const q = document.getElementById('customers-search').value.toLowerCase().trim();
  if (!q) { renderCustomers(); return; }
  const filtered = STATE.customers.filter(c =>
    c.name.toLowerCase().includes(q) || c.phone.includes(q)
  );
  renderCustomers(filtered);
}

async function addCustomer() {
  const name = document.getElementById('new-name').value.trim();
  const phone = document.getElementById('new-phone').value.trim();
  const notes = document.getElementById('new-notes').value.trim();
  if (!name || !phone) { showToast('⚠️ الاسم والموبايل مطلوبين', 'error'); return; }
  if (!/^01[0-9]{9}$/.test(phone)) { showToast('⚠️ رقم الموبايل غير صحيح', 'error'); return; }
  try {
    const res = await api('addCustomer', { name, phone, notes });
    STATE.customers.unshift({ id: res.id, name, phone, points: 0, totalPurchases: 0, notes });
    renderCustomers();
    closeModal('modal-add-customer');
    ['new-name','new-phone','new-notes'].forEach(id => document.getElementById(id).value = '');
    showToast('✅ تم إضافة العميل', 'success');
  } catch (e) { showToast(e.message, 'error'); }
}

async function openCustomerProfile(id) {
  const c = STATE.customers.find(x => x.id === id);
  if (!c) return;
  STATE.currentProfileId = id;
  document.getElementById('profile-name').textContent = `👤 ${c.name}`;
  document.getElementById('profile-points').textContent = formatNum(c.points);
  document.getElementById('profile-phone').textContent = c.phone;
  document.getElementById('profile-total').textContent = `${formatNum(c.totalPurchases)} ج`;
  document.getElementById('profile-date').textContent = c.joinDate || '-';
  document.getElementById('profile-notes').textContent = c.notes || '-';
  const disc = (c.points * (STATE.settings.pointsValue || 0.5)).toFixed(1);
  document.getElementById('profile-points-val').textContent = `تساوي ${disc} جنيه خصم`;
  openModal('modal-customer-profile');
  // Load history
  try {
    const hist = await api('getCustomerHistory', { customerId: id });
    renderHistory(hist);
  } catch (e) {
    document.getElementById('profile-history').innerHTML = '<div class="empty-state"><div class="empty-icon">📭</div><p>تعذر تحميل السجل</p></div>';
  }
}

function renderHistory(hist) {
  const el = document.getElementById('profile-history');
  if (!hist.length) {
    el.innerHTML = '<div class="empty-state"><div class="empty-icon">📭</div><p>لا توجد عمليات بعد</p></div>';
    return;
  }
  el.innerHTML = hist.slice(0, 20).map(h => {
    const isRedeem = h.type === 'استبدال';
    return `
      <div class="history-item">
        <div class="history-icon ${isRedeem ? 'redeem' : 'purchase'}">${isRedeem ? '🎁' : '🛒'}</div>
        <div class="history-text">
          <div class="history-title">${h.type}</div>
          <div class="history-sub">${h.date} ${h.amount ? '· ' + formatNum(h.amount) + ' ج' : ''}</div>
        </div>
        <div class="history-pts ${isRedeem ? 'use' : 'earn'}">
          ${isRedeem ? '-' + h.pointsUsed : '+' + h.pointsEarned} ⭐
        </div>
      </div>
    `;
  }).join('');
}

async function deleteCustomer() {
  if (!confirm('هل تريد حذف هذا العميل؟ لا يمكن التراجع')) return;
  try {
    await api('deleteCustomer', { customerId: STATE.currentProfileId });
    STATE.customers = STATE.customers.filter(c => c.id !== STATE.currentProfileId);
    renderCustomers();
    closeModal('modal-customer-profile');
    showToast('✅ تم حذف العميل', 'success');
  } catch (e) { showToast(e.message, 'error'); }
}

// ===== PRODUCTS =====
async function loadProducts() {
  try {
    STATE.products = await api('getProducts');
    renderProducts();
  } catch (e) { /* offline */ }
}

function renderProducts(list = null) {
  const data = list ?? STATE.products;
  const container = document.getElementById('products-list');
  if (!data.length) {
    container.innerHTML = '<div class="empty-state"><div class="empty-icon">📦</div><p>لا توجد منتجات بعد<br>اضغط + إضافة لبدء الإضافة</p></div>';
    return;
  }
  container.innerHTML = data.map(p => `
    <div class="product-item">
      <div class="product-item-info">
        <div class="product-item-name">${p.name}</div>
        <div class="product-item-meta">
          <span class="product-category-badge">${p.category || 'أخرى'}</span>
          <span>مخزون: ${p.stock ?? 0}</span>
        </div>
      </div>
      <div class="product-item-price">${formatNum(p.price)} ج</div>
      <button class="product-del-btn" onclick="deleteProduct('${p.id}')">🗑️</button>
    </div>
  `).join('');
}

function filterProducts() {
  const q = document.getElementById('products-search').value.toLowerCase().trim();
  if (!q) { renderProducts(); return; }
  renderProducts(STATE.products.filter(p => p.name.toLowerCase().includes(q) || (p.category || '').includes(q)));
}

async function addProduct() {
  const name = document.getElementById('prod-name').value.trim();
  const category = document.getElementById('prod-category').value;
  const price = parseFloat(document.getElementById('prod-price').value) || 0;
  const stock = parseInt(document.getElementById('prod-stock').value) || 0;
  if (!name || !price) { showToast('⚠️ الاسم والسعر مطلوبين', 'error'); return; }
  try {
    const res = await api('addProduct', { name, category, price, stock });
    STATE.products.unshift({ id: res.id, name, category, price, stock });
    renderProducts();
    closeModal('modal-add-product');
    ['prod-name','prod-price','prod-stock'].forEach(id => document.getElementById(id).value = '');
    showToast('✅ تم إضافة المنتج', 'success');
  } catch (e) { showToast(e.message, 'error'); }
}

async function deleteProduct(id) {
  if (!confirm('حذف المنتج؟')) return;
  try {
    await api('deleteProduct', { productId: id });
    STATE.products = STATE.products.filter(p => p.id !== id);
    renderProducts();
    showToast('✅ تم الحذف', 'success');
  } catch (e) { showToast(e.message, 'error'); }
}

// ===== INVOICE =====
function resetInvoice() {
  STATE.invoiceItems = [];
  STATE.selectedCustomer = null;
  STATE.isGuest = false;
  document.getElementById('inv-customer-phone').value = '';
  document.getElementById('inv-customer-result').innerHTML = '';
  document.getElementById('product-search-inv').value = '';
  document.getElementById('product-search-results').innerHTML = '';
  document.getElementById('inv-notes').value = '';
  document.getElementById('inv-redeem-pts').value = '';
  document.getElementById('redeem-section').style.display = 'none';
  document.getElementById('discount-row').style.display = 'none';
  document.getElementById('points-earn-preview').textContent = '';
  renderInvoiceItems();
  updateInvoiceSummary();
}

function searchCustomerForInvoice() {
  const phone = document.getElementById('inv-customer-phone').value.trim();
  const res = document.getElementById('inv-customer-result');
  if (phone.length < 5) { res.innerHTML = ''; STATE.selectedCustomer = null; document.getElementById('redeem-section').style.display = 'none'; return; }
  const c = STATE.customers.find(x => x.phone.includes(phone));
  if (c) {
    STATE.selectedCustomer = c;
    STATE.isGuest = false;
    const disc = (c.points * (STATE.settings.pointsValue || 0.5)).toFixed(1);
    res.innerHTML = `
      <div class="inv-customer-card">
        <div class="cust-avatar">${c.name.charAt(0)}</div>
        <div>
          <div class="cust-name">${c.name}</div>
          <div class="cust-pts">⭐ ${formatNum(c.points)} نقطة (${disc} ج خصم)</div>
        </div>
      </div>
    `;
    document.getElementById('inv-customer-pts').textContent = `${formatNum(c.points)} نقطة`;
    document.getElementById('redeem-section').style.display = 'block';
    updateInvoiceSummary();
  } else {
    STATE.selectedCustomer = null;
    res.innerHTML = phone.length >= 11 ? '<p style="color:var(--text-muted);font-size:13px;padding:8px 0">❌ عميل غير مسجل</p>' : '';
    document.getElementById('redeem-section').style.display = 'none';
  }
}

function setGuestCustomer() {
  STATE.selectedCustomer = null;
  STATE.isGuest = true;
  document.getElementById('inv-customer-result').innerHTML = `
    <div class="inv-customer-card"><div class="cust-avatar">👤</div><div><div class="cust-name">عميل زائر</div><div class="cust-pts">بدون نقاط</div></div></div>
  `;
  document.getElementById('redeem-section').style.display = 'none';
  updateInvoiceSummary();
}

function searchProductForInvoice() {
  const q = document.getElementById('product-search-inv').value.toLowerCase().trim();
  const res = document.getElementById('product-search-results');
  if (!q) { res.innerHTML = ''; return; }
  const found = STATE.products.filter(p => p.name.toLowerCase().includes(q) || (p.category || '').includes(q)).slice(0, 5);
  if (!found.length) { res.innerHTML = '<p style="color:var(--text-muted);font-size:13px;padding:8px 0">❌ مش لاقي منتج بالاسم ده</p>'; return; }
  res.innerHTML = found.map(p => `
    <div class="product-search-item">
      <div>
        <div class="prod-name">${p.name}</div>
        <div class="prod-price">${formatNum(p.price)} ج</div>
      </div>
      <button class="prod-add-btn" onclick="addToInvoice('${p.id}')">+</button>
    </div>
  `).join('');
}

function addToInvoice(productId) {
  const p = STATE.products.find(x => x.id === productId);
  if (!p) return;
  const existing = STATE.invoiceItems.find(i => i.id === productId);
  if (existing) {
    existing.qty++;
  } else {
    STATE.invoiceItems.push({ id: p.id, name: p.name, price: p.price, qty: 1 });
  }
  renderInvoiceItems();
  updateInvoiceSummary();
  document.getElementById('product-search-inv').value = '';
  document.getElementById('product-search-results').innerHTML = '';
  showToast(`✅ تم إضافة ${p.name}`, 'success', 1500);
}

function changeQty(id, delta) {
  const item = STATE.invoiceItems.find(i => i.id === id);
  if (!item) return;
  item.qty += delta;
  if (item.qty <= 0) {
    STATE.invoiceItems = STATE.invoiceItems.filter(i => i.id !== id);
  }
  renderInvoiceItems();
  updateInvoiceSummary();
}

function removeFromInvoice(id) {
  STATE.invoiceItems = STATE.invoiceItems.filter(i => i.id !== id);
  renderInvoiceItems();
  updateInvoiceSummary();
}

function renderInvoiceItems() {
  const el = document.getElementById('invoice-items');
  if (!STATE.invoiceItems.length) {
    el.innerHTML = '<div class="empty-state" style="padding:20px"><div class="empty-icon">🛒</div><p>لم تضف منتجات بعد</p></div>';
    return;
  }
  el.innerHTML = STATE.invoiceItems.map(item => `
    <div class="invoice-item">
      <div class="inv-item-name">${item.name}</div>
      <div class="inv-item-qty">
        <button class="qty-btn" onclick="changeQty('${item.id}', -1)">−</button>
        <span class="qty-num">${item.qty}</span>
        <button class="qty-btn" onclick="changeQty('${item.id}', 1)">+</button>
      </div>
      <div class="inv-item-price">${formatNum(item.price * item.qty)} ج</div>
      <button class="inv-item-del" onclick="removeFromInvoice('${item.id}')">🗑️</button>
    </div>
  `).join('');
}

function calcDiscount() { updateInvoiceSummary(); }

function updateInvoiceSummary() {
  const total = STATE.invoiceItems.reduce((s, i) => s + i.price * i.qty, 0);
  document.getElementById('inv-total').textContent = `${formatNum(total)} ج`;

  const redeemInput = document.getElementById('inv-redeem-pts');
  const pts = parseInt(redeemInput.value) || 0;
  const discountVal = pts * (STATE.settings.pointsValue || 0.5);
  const final = Math.max(0, total - discountVal);

  document.getElementById('inv-final').textContent = `${formatNum(final)} ج`;

  if (pts > 0) {
    document.getElementById('inv-discount').textContent = `- ${formatNum(discountVal)} ج`;
    document.getElementById('discount-row').style.display = 'flex';
  } else {
    document.getElementById('discount-row').style.display = 'none';
  }

  // Points to earn
  const rate = STATE.settings.pointsRate || 5;
  const toEarn = Math.floor(final * (rate / 100));
  const previewEl = document.getElementById('points-earn-preview');
  if (total > 0 && !STATE.isGuest) {
    previewEl.textContent = `⭐ هيكسب ${toEarn} نقطة من الفاتورة دي`;
  } else {
    previewEl.textContent = '';
  }
}

async function submitInvoice() {
  if (!STATE.invoiceItems.length) { showToast('⚠️ الفاتورة فارغة!', 'error'); return; }
  if (!STATE.selectedCustomer && !STATE.isGuest) { showToast('⚠️ اختار عميل أو زائر أولاً', 'error'); return; }

  const total = STATE.invoiceItems.reduce((s, i) => s + i.price * i.qty, 0);
  const ptsRedeem = parseInt(document.getElementById('inv-redeem-pts').value) || 0;
  const notes = document.getElementById('inv-notes').value.trim();

  // Validate redeem
  if (STATE.selectedCustomer && ptsRedeem > 0) {
    if (ptsRedeem < (STATE.settings.minRedeemPoints || 50)) {
      showToast(`⚠️ أقل حد للاستبدال ${STATE.settings.minRedeemPoints} نقطة`, 'error');
      return;
    }
    if (ptsRedeem > STATE.selectedCustomer.points) {
      showToast('⚠️ النقاط مش كافية', 'error');
      return;
    }
  }

  const payload = {
    customerId: STATE.selectedCustomer?.id || null,
    isGuest: STATE.isGuest,
    items: STATE.invoiceItems,
    total,
    pointsToRedeem: ptsRedeem,
    notes,
  };

  try {
    const res = await api('addInvoice', payload);
    // Update local customer points
    if (STATE.selectedCustomer) {
      const c = STATE.customers.find(x => x.id === STATE.selectedCustomer.id);
      if (c) {
        c.points = res.newPointsBalance;
        c.totalPurchases = (c.totalPurchases || 0) + total;
      }
    }
    showToast(res.message || '✅ تم تسجيل الفاتورة', 'success', 4000);
    resetInvoice();
    navigate('dashboard');
  } catch (e) { showToast(e.message, 'error'); }
}

// ===== DASHBOARD =====
async function loadDashboard() {
  try {
    const data = await api('getDashboard');
    document.getElementById('stat-customers').textContent = formatNum(data.totalCustomers ?? STATE.customers.length);
    document.getElementById('stat-points').textContent = formatNum(data.todayPoints ?? 0);
    document.getElementById('stat-sales').textContent = formatNum(data.todaySales ?? 0);
    document.getElementById('stat-redeems').textContent = formatNum(data.todayRedeems ?? 0);
    if (data.recentOps?.length) renderRecentOps(data.recentOps);
  } catch (e) {
    // Fallback to local data
    document.getElementById('stat-customers').textContent = STATE.customers.length;
    document.getElementById('stat-points').textContent = '-';
    document.getElementById('stat-sales').textContent = '-';
    document.getElementById('stat-redeems').textContent = '-';
  }
}

function renderRecentOps(ops) {
  const el = document.getElementById('recent-ops');
  if (!ops.length) { el.innerHTML = '<div class="empty-state"><div class="empty-icon">📭</div><p>لا توجد عمليات بعد</p></div>'; return; }
  el.innerHTML = ops.slice(0, 10).map(op => `
    <div class="op-item">
      <div class="op-icon ${op.type === 'فاتورة' ? 'sale' : 'redeem'}">${op.type === 'فاتورة' ? '🛒' : '🎁'}</div>
      <div class="op-text">
        <div class="op-name">${op.customerName || 'زائر'}</div>
        <div class="op-detail">${op.date} · ${op.type}</div>
      </div>
      <div class="op-amount">${formatNum(op.amount)} ج</div>
    </div>
  `).join('');
}

// ===== QUICK SEARCH =====
async function quickSearch() {
  const phone = document.getElementById('quick-search').value.trim();
  const res = document.getElementById('quick-result');
  if (!phone) return;
  const c = STATE.customers.find(x => x.phone.includes(phone));
  if (c) {
    const disc = (c.points * (STATE.settings.pointsValue || 0.5)).toFixed(1);
    res.className = 'quick-result show';
    res.innerHTML = `
      <div class="quick-result-name">👤 ${c.name}</div>
      <div class="quick-result-pts">${formatNum(c.points)} ⭐</div>
      <div class="quick-result-sub">تساوي ${disc} جنيه خصم · انضم ${c.joinDate || '-'}</div>
    `;
  } else {
    res.className = 'quick-result show';
    res.innerHTML = '<p style="color:var(--danger);font-weight:700">❌ عميل غير مسجل</p>';
  }
}

// ===== REPORTS =====
function initReportDates() {
  const today = new Date().toISOString().split('T')[0];
  if (!document.getElementById('report-from').value) document.getElementById('report-from').value = today;
  if (!document.getElementById('report-to').value) document.getElementById('report-to').value = today;
}

async function loadReports() {
  const from = document.getElementById('report-from').value;
  const to = document.getElementById('report-to').value;
  if (!from || !to) { showToast('⚠️ اختار فترة الوقت', 'error'); return; }
  try {
    const data = await api('getReports', { from, to });
    document.getElementById('rep-sales').textContent = formatNum(data.totalSales ?? 0);
    document.getElementById('rep-invoices').textContent = formatNum(data.totalInvoices ?? 0);
    document.getElementById('rep-points').textContent = formatNum(data.totalPoints ?? 0);
    document.getElementById('rep-discounts').textContent = formatNum(data.totalDiscounts ?? 0);
    renderReportInvoices(data.invoices || []);
  } catch (e) { showToast(e.message, 'error'); }
}

function renderReportInvoices(invoices) {
  const el = document.getElementById('report-invoices-list');
  if (!invoices.length) { el.innerHTML = '<div class="empty-state"><div class="empty-icon">🧾</div><p>لا توجد فواتير في هذه الفترة</p></div>'; return; }
  el.innerHTML = invoices.map(inv => `
    <div class="invoice-report-item">
      <div class="inv-rep-header">
        <div>
          <div class="inv-rep-customer">${inv.customerName || 'زائر'}</div>
          <div class="inv-rep-meta">
            <span>${inv.date}</span>
            ${inv.pointsEarned ? `<span>+${inv.pointsEarned} ⭐</span>` : ''}
            ${inv.discount ? `<span>خصم ${formatNum(inv.discount)} ج</span>` : ''}
          </div>
        </div>
        <div class="inv-rep-amount">${formatNum(inv.total)} ج</div>
      </div>
      <div class="inv-rep-id"># ${inv.id}</div>
    </div>
  `).join('');
}

// ===== UTILS =====
function formatNum(n) {
  if (n === null || n === undefined || n === '') return '0';
  return Number(n).toLocaleString('ar-EG');
}

// Quick search on enter
document.getElementById('quick-search').addEventListener('keydown', e => { if (e.key === 'Enter') quickSearch(); });

// ===== START =====
init();
