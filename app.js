// ==========================================
// PECC EVENT RENTALS - NEOBRUTALISM ENGINE v2.0
// Real-Time Stock Sync, Anti-Tabrakan, Kalender Jadwal & CRUD Stok ke Google Sheets
// ==========================================

// Global App State
const state = {
  view: 'catalog', // 'catalog' | 'calendar' | 'checkout' | 'nota' | 'admin'
  adminLoggedIn: false,
  items: [],
  loans: [],
  cart: [],

  // Google Spreadsheet Backend URL (Apps Script Web App v2.1)
  appsScriptUrl: (function() {
    const NEW_URL = 'https://script.google.com/macros/s/AKfycbzGVEl2pPh34NXarGhD1BWZbOJ2AmvaJT-V8BHzAvVaGkaTiJHpy4ny9IyOk2CIOo3jHA/exec';
    const OLD_URL = 'https://script.google.com/macros/s/AKfycbwoV2EhBfMwVnVlF7CHpjwoT7ggAhmryQb7dM4jyP3iKNHfOIs7P_Bv9fi4viQ7seNC/exec';
    const saved = localStorage.getItem('pecc_event_apps_script_url');
    if (!saved || saved === OLD_URL) {
      localStorage.setItem('pecc_event_apps_script_url', NEW_URL);
      return NEW_URL;
    }
    return saved;
  })(),
  isSyncing: false,
  isSubmitting: false,
  isOnlineWithSheets: false,
  lastSyncTime: null,

  // Date Availability Checker
  filterStartDate: getTodayStr(),
  filterEndDate: getTomorrowStr(),

  // Calendar View State
  calYear: new Date().getFullYear(),
  calMonth: new Date().getMonth(), // 0-11
  calSelectedDate: getTodayStr(),
  calItemFilter: 'all',

  // Filter & Search
  selectedCategory: 'all',
  searchQuery: '',
  sortBy: 'recommend',

  // Current Active Transaction
  currentNota: null,

  // Form checkout data
  borrowerName: '',
  borrowerNIM: '',
  borrowerOrg: '',
  borrowerPhone: '',
  eventName: '',
  proofImg: '',
  proofName: '',
  spjFile: '',
  spjName: '',
};

// Preset gambar lokal untuk alat
const PRESET_IMAGES = [
  { label: 'Speaker Portable', path: 'images/speaker.jpg' },
  { label: 'Mic Wireless', path: 'images/mic.jpg' },
  { label: 'Bendera Polines', path: 'images/bendera_polines.jpg' },
  { label: 'Bendera Merah Putih', path: 'images/bendera_mp.jpg' },
  { label: 'Taplak Meja', path: 'images/taplak.jpg' },
  { label: 'Green Screen', path: 'images/greenscreen.jpg' },
  { label: 'Akrilik Nama', path: 'images/akrilik.jpg' },
  { label: 'Web Cam HD', path: 'images/webcam.jpg' },
  { label: 'Vas Bunga', path: 'images/vas_bunga.jpg' },
  { label: 'Logo PECC (Default)', path: 'pecc_logo.jpg' }
];

const DEFAULT_IMG_MAP = {
  'itm-speaker': 'images/speaker.jpg',
  'itm-mic': 'images/mic.jpg',
  'itm-bendera-polines': 'images/bendera_polines.jpg',
  'itm-bendera-mp': 'images/bendera_mp.jpg',
  'itm-taplak': 'images/taplak.jpg',
  'itm-greenscreen': 'images/greenscreen.jpg',
  'itm-akrilik': 'images/akrilik.jpg',
  'itm-webcam': 'images/webcam.jpg',
  'itm-vas': 'images/vas_bunga.jpg'
};

// ==========================================
// DATE & FORMAT HELPERS
// ==========================================
function pad2(n) { return String(n).padStart(2, '0'); }

function getTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function getTomorrowStr() {
  const d = new Date(Date.now() + 86400000);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function diffDays(startDateStr, endDateStr) {
  if (!startDateStr || !endDateStr) return 1;
  const d1 = new Date(startDateStr + 'T00:00:00');
  const d2 = new Date(endDateStr + 'T00:00:00');
  const diff = Math.round((d2 - d1) / 86400000) + 1; // inklusif hari pinjam s/d kembali, minimal 1
  return diff > 0 ? diff : 1;
}

function fmt(n) {
  return 'Rp ' + Number(n || 0).toLocaleString('id-ID');
}

function fmtDate(dStr) {
  if (!dStr) return '-';
  const parts = String(dStr).slice(0, 10).split('-');
  if (parts.length !== 3) return dStr;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

function fmtDateShort(dStr) {
  if (!dStr) return '-';
  const parts = String(dStr).slice(0, 10).split('-');
  if (parts.length !== 3) return dStr;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short'
  });
}

function uid(prefix = 'NOTA') {
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${Date.now().toString(36).slice(-4).toUpperCase()}${rand}`;
}

// ==========================================
// STORAGE MANAGEMENT
// ==========================================
const S = k => {
  try {
    const v = localStorage.getItem('pecc_event_' + k);
    return v ? JSON.parse(v) : null;
  } catch (e) {
    return null;
  }
};
const W = (k, v) => {
  try {
    localStorage.setItem('pecc_event_' + k, JSON.stringify(v));
  } catch (e) {}
};

function defaultCatalogItems() {
  return [
    {
      id: 'itm-speaker',
      name: 'Speaker Aktif Polytron Bluetooth',
      category: 'sound',
      categoryLabel: 'Sound & Audio',
      price: 30000,
      stock: 1,
      available: true,
      image: 'images/speaker.jpg',
      desc: 'Speaker aktif Polytron sepasang (Bluetooth, USB, AUX). Suara jernih & bertenaga, cocok untuk seminar & event indoor/outdoor.',
      tag: '🔥 TERLARIS',
      tagColor: 'orange'
    },
    {
      id: 'itm-mic',
      name: 'Microphone Wireless Set (Isi 2 Mic)',
      category: 'sound',
      categoryLabel: 'Sound & Audio',
      price: 20000,
      stock: 1,
      available: true,
      image: 'images/mic.jpg',
      desc: '1 set isi 2 unit mic wireless handheld + receiver UHF anti-storing frekuensi stabil jangkauan 30 meter.',
      tag: '1 SET (2 MIC)',
      tagColor: 'yellow'
    },
    {
      id: 'itm-bendera-polines',
      name: 'Bendera Polines Resmi',
      category: 'atribut',
      categoryLabel: 'Atribut Acara',
      price: 2000,
      stock: 1,
      available: true,
      image: 'images/bendera_polines.jpg',
      desc: 'Bendera institusi Politeknik Negeri Semarang kain satin premium dengan lambang resmi Polines. Wajib untuk sidang, pelantikan & event formal.',
      tag: 'WAJIB RESMI',
      tagColor: 'yellow'
    },
    {
      id: 'itm-bendera-mp',
      name: 'Bendera Merah Putih',
      category: 'atribut',
      categoryLabel: 'Atribut Acara',
      price: 2000,
      stock: 1,
      available: true,
      image: 'images/bendera_mp.jpg',
      desc: 'Bendera Merah Putih standar upacara resmi & panggung acara kampus. Bahan kain tebal tidak mudah kusut.',
      tag: 'STANDARD',
      tagColor: 'yellow'
    },
    {
      id: 'itm-taplak',
      name: 'Taplak Meja Artificial Elegan',
      category: 'dekorasi',
      categoryLabel: 'Dekorasi Meja',
      price: 2000,
      stock: 5,
      available: true,
      image: 'images/taplak.jpg',
      desc: 'Taplak meja motif ornamen hijau floral/batik estetik. Sangat cocok untuk meja narasumber seminar, meja juri, atau registrasi.',
      tag: 'ESTETIK',
      tagColor: 'yellow'
    },
    {
      id: 'itm-greenscreen',
      name: 'Green Screen Mini Backdrop',
      category: 'tech',
      categoryLabel: 'Visual & Tech',
      price: 5000,
      stock: 1,
      available: true,
      image: 'images/greenscreen.jpg',
      desc: 'Background kain green screen polos chroma key anti-pantulan cahaya. Sangat ideal untuk live streaming, webinar hybrid, atau video shooting.',
      tag: 'LIVE STREAM',
      tagColor: 'yellow'
    },
    {
      id: 'itm-akrilik',
      name: 'Akrilik Nama Meja (Stand Name)',
      category: 'dekorasi',
      categoryLabel: 'Dekorasi Meja',
      price: 4000,
      stock: 4,
      available: true,
      image: 'images/akrilik.jpg',
      desc: 'Stand akrilik segitiga bening tebal untuk nama pemateri, juri, meja VIP, atau nomor peserta. Kokoh dan jernih.',
      tag: 'VIP MEJA',
      tagColor: 'yellow'
    },
    {
      id: 'itm-webcam',
      name: 'Web Cam HD 1080p USB',
      category: 'tech',
      categoryLabel: 'Visual & Tech',
      price: 10000,
      stock: 1,
      available: true,
      image: 'images/webcam.jpg',
      desc: 'Webcam Full HD 1080p plug & play USB, autofocus dan mic internal jernih. Sangat cocok untuk hybrid meeting, Zoom, dan Google Meet.',
      tag: 'HIGH QUALITY',
      tagColor: 'orange'
    },
    {
      id: 'itm-vas',
      name: 'Vas Bunga Artificial Meja',
      category: 'dekorasi',
      categoryLabel: 'Dekorasi Meja',
      price: 2000,
      stock: 2,
      available: true,
      image: 'images/vas_bunga.jpg',
      desc: 'Vas keramik putih berisi bunga artificial elegan. Menambah kesan rapi dan profesional untuk meja narasumber & MC acara.',
      tag: 'DEKORASI',
      tagColor: 'yellow'
    }
  ];
}

function initData() {
  const savedItems = S('items');
  state.items = savedItems && savedItems.length ? savedItems : defaultCatalogItems();

  // Muat cache loans (TANPA data demo palsu!)
  const savedLoans = S('loans');
  state.loans = Array.isArray(savedLoans)
    ? savedLoans.filter(l => l.id !== 'PECC-DEMO-01')
    : [];
  saveLoans();

  // Langsung tarik data asli terbaru dari Google Spreadsheet
  if (state.appsScriptUrl) {
    syncWithGoogleSheets(true);
  }
}

function saveItems() { W('items', state.items); }
function saveLoans() { W('loans', state.loans); }

// ==========================================
// GOOGLE SPREADSHEET SYNC & CRUD ENGINE
// ==========================================
async function syncWithGoogleSheets(isSilent = false) {
  if (!state.appsScriptUrl) {
    if (!isSilent) toast('Silakan masukkan URL Web App Google Apps Script terlebih dahulu!', 'error');
    return false;
  }

  state.isSyncing = true;
  updateSyncBannerUI();
  if (!isSilent) toast('Mengambil stok & jadwal terbaru dari Google Spreadsheet...', 'info');

  try {
    const sep = state.appsScriptUrl.includes('?') ? '&' : '?';
    const targetUrl = `${state.appsScriptUrl}${sep}action=getAll&nocache=${Date.now()}`;

    const response = await fetch(targetUrl, { redirect: 'follow' });
    const data = await response.json();

    if (data && data.status === 'success') {
      // 1. GANTI master alat dengan data asli dari Sheet Inventaris_Alat (jika ada)
      if (Array.isArray(data.items) && data.items.length > 0) {
        const defaults = defaultCatalogItems();
        state.items = data.items.map(sItem => {
          const fallback = defaults.find(d => d.id === sItem.id);
          return {
            id: sItem.id,
            name: sItem.name,
            category: sItem.category || (fallback ? fallback.category : 'sound'),
            categoryLabel: sItem.categoryLabel || getCategoryLabel(sItem.category),
            price: Number(sItem.price) || 0,
            stock: Math.max(0, Number(sItem.stock) || 0),
            available: sItem.available !== false,
            image: sItem.image || DEFAULT_IMG_MAP[sItem.id] || (fallback ? fallback.image : 'pecc_logo.jpg'),
            desc: sItem.desc || (fallback ? fallback.desc : ''),
            tag: sItem.tag !== undefined ? sItem.tag : (fallback ? fallback.tag : ''),
            tagColor: sItem.tagColor || (fallback ? fallback.tagColor : 'yellow')
          };
        });
        saveItems();
      }

      // 2. GANTI seluruh daftar peminjaman dengan data asli dari Sheet Peminjaman
      if (Array.isArray(data.loans)) {
        state.loans = data.loans.map(sheetLoan => {
          const itemsArr = Array.isArray(sheetLoan.items) && sheetLoan.items.length
            ? sheetLoan.items
            : parseItemsSummary(sheetLoan.itemsSummary);
          return {
            ...sheetLoan,
            items: itemsArr
          };
        }).reverse(); // terbaru di atas
        saveLoans();
      }

      state.isOnlineWithSheets = true;
      state.lastSyncTime = new Date();
      validateCartStock();

      if (!isSilent) {
        toast(`✅ Sinkron! ${state.items.length} alat & ${state.loans.length} data peminjaman termuat.`, 'success');
      }

      render();
      return true;
    } else {
      if (!isSilent) toast('Gagal membaca Spreadsheet: ' + (data.message || 'Respons tidak valid'), 'error');
      return false;
    }
  } catch (err) {
    console.warn('Sync Google Sheets error:', err);
    if (!isSilent) {
      toast('Gagal terhubung ke Spreadsheet. Pastikan Web App di-deploy "Anyone"!', 'error');
    }
    return false;
  } finally {
    state.isSyncing = false;
    updateSyncBannerUI();
  }
}

function updateSyncBannerUI() {
  const el = document.getElementById('sync-status-indicator');
  if (!el) return;
  if (state.isSyncing) {
    el.innerHTML = '⏳ Menyinkronkan stok asli...';
    el.style.color = '#b45309';
  } else if (state.isOnlineWithSheets) {
    const t = state.lastSyncTime ? state.lastSyncTime.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '';
    el.innerHTML = `🟢 Stok Asli Sinkron (${t})`;
    el.style.color = '#15803d';
  }
}

/**
 * Helper POST ke Google Apps Script (mendukung pembacaan JSON response untuk anti-tabrakan & CRUD)
 */
async function postToGoogleSheets(payload) {
  if (!state.appsScriptUrl) {
    return { status: 'local', message: 'Mode lokal (tanpa Spreadsheet URL)' };
  }

  try {
    const response = await fetch(state.appsScriptUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify(payload)
    });

    const text = await response.text();
    try {
      return JSON.parse(text);
    } catch (e) {
      return { status: 'success', message: 'Terkirim ke Spreadsheet' };
    }
  } catch (err) {
    // Fallback no-cors jika browser memblokir redirect CORS
    console.warn('CORS POST fallback to no-cors:', err);
    await fetch(state.appsScriptUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    return { status: 'sent_opaque', message: 'Data terkirim ke Spreadsheet!' };
  }
}

function getCategoryLabel(cat) {
  const map = {
    sound: 'Sound & Audio',
    tech: 'Visual & Tech',
    atribut: 'Atribut Acara',
    dekorasi: 'Dekorasi Meja'
  };
  return map[cat] || 'Alat Event';
}

function parseItemsSummary(summaryStr) {
  if (!summaryStr) return [];
  const parts = summaryStr.split(',');
  return parts.map(p => {
    const trimmed = p.trim();
    const match = trimmed.match(/^(.*?)\s*\(x(\d+)/i);
    if (match) {
      const name = match[1].trim();
      const qty = parseInt(match[2], 10) || 1;
      const matched = state.items.find(i =>
        i.name.toLowerCase() === name.toLowerCase() ||
        i.name.toLowerCase().includes(name.toLowerCase()) ||
        name.toLowerCase().includes(i.name.toLowerCase())
      );
      return {
        itemId: matched ? matched.id : ('itm-' + name.slice(0, 6).toLowerCase()),
        name: name,
        qty: qty,
        price: matched ? matched.price : 0
      };
    }
    return { itemId: 'itm-custom', name: trimmed, qty: 1, price: 0 };
  }).filter(x => x.name);
}

// ==========================================
// CORE AVAILABILITY & ANTI-TABRAKAN ENGINE
// ==========================================
function getBookedQtyOnRange(itemId, startDateStr, endDateStr) {
  const sStart = startDateStr || state.filterStartDate;
  const sEnd = endDateStr || state.filterEndDate;
  let bookedCount = 0;

  state.loans.forEach(loan => {
    if (loan.status !== 'active') return;
    const lStart = loan.borrowDate;
    const lEnd = loan.returnDate;
    if (!lStart || !lEnd) return;

    // Overlap check: [sStart, sEnd] beririsan dengan [lStart, lEnd]
    if (sStart <= lEnd && sEnd >= lStart) {
      if (Array.isArray(loan.items)) {
        loan.items.forEach(it => {
          if (it.itemId === itemId) {
            bookedCount += Number(it.qty) || 0;
          }
        });
      }
    }
  });
  return bookedCount;
}

function getAvailableStock(itemId, startDateStr, endDateStr) {
  const item = state.items.find(i => i.id === itemId);
  if (!item || !item.available) return 0;
  const booked = getBookedQtyOnRange(itemId, startDateStr, endDateStr);
  return Math.max(0, Number(item.stock) - booked);
}

function getItemBookings(itemId, upcomingOnly = false) {
  const today = getTodayStr();
  const bookings = [];
  state.loans.forEach(loan => {
    if (loan.status !== 'active') return;
    if (upcomingOnly && loan.returnDate < today) return;
    if (Array.isArray(loan.items)) {
      const found = loan.items.find(i => i.itemId === itemId);
      if (found) {
        bookings.push({
          loanId: loan.id,
          borrower: loan.borrowerName,
          org: loan.borrowerOrg || '',
          event: loan.eventName || 'Acara Kampus',
          start: loan.borrowDate,
          end: loan.returnDate,
          qty: Number(found.qty) || 1
        });
      }
    }
  });
  bookings.sort((a, b) => (a.start > b.start ? 1 : -1));
  return bookings;
}

function getLoansOnDate(dateStr, itemFilter = 'all') {
  return state.loans.filter(loan => {
    if (loan.status !== 'active') return false;
    if (!loan.borrowDate || !loan.returnDate) return false;
    if (!(dateStr >= loan.borrowDate && dateStr <= loan.returnDate)) return false;
    if (itemFilter !== 'all') {
      return Array.isArray(loan.items) && loan.items.some(i => i.itemId === itemFilter);
    }
    return true;
  });
}

// ==========================================
// TOAST NOTIFICATIONS
// ==========================================
function toast(msg, type = 'info') {
  let c = document.getElementById('toasts');
  if (!c) {
    c = document.createElement('div');
    c.id = 'toasts';
    c.className = 'toast-container no-print';
    document.body.appendChild(c);
  }
  const icons = { success: '✅', error: '❌', info: '⚡' };
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span>${icons[type] || 'ℹ️'}</span> <span>${msg}</span>`;
  c.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 250);
  }, 4000);
}

// ==========================================
// RENDER ROUTER
// ==========================================
function render() {
  const app = document.getElementById('app');
  if (!app) return;
  app.innerHTML = '';

  app.appendChild(renderTicker());
  app.appendChild(renderNavbar());

  const container = document.createElement('main');
  container.className = 'container';

  if (state.view === 'catalog') {
    renderCatalogView(container);
  } else if (state.view === 'calendar') {
    renderCalendarView(container);
  } else if (state.view === 'checkout') {
    renderCheckoutView(container);
  } else if (state.view === 'nota') {
    renderNotaView(container);
  } else if (state.view === 'admin') {
    renderAdminView(container);
  }

  app.appendChild(container);

  if (state.view === 'catalog' && state.cart.length > 0) {
    app.appendChild(renderFloatingCartBar());
  }
}

// ==========================================
// COMPONENT: TICKER BAR
// ==========================================
function renderTicker() {
  const el = document.createElement('div');
  el.className = 'ticker-bar no-print';
  el.innerHTML = `
    <div class="ticker-content">
      <span>📢 RESMI: Sistem Peminjaman Alat Event PECC Politeknik Negeri Semarang</span>
      <span>🛡️ ANTI-TABRAKAN: Stok otomatis berkurang sesuai tanggal peminjaman aktif</span>
      <span>📅 CEK KALENDER JADWAL: Lihat tanggal yang sudah dibooking sebelum memesan</span>
      <span>📊 TERHUBUNG REAL-TIME KE GOOGLE SPREADSHEET & DRIVE</span>
    </div>
  `;
  return el;
}

// ==========================================
// COMPONENT: NAVBAR
// ==========================================
function renderNavbar() {
  const nav = document.createElement('header');
  nav.className = 'navbar no-print';

  const totalCartUnits = state.cart.reduce((s, c) => s + c.qty, 0);
  const activeBookingsCount = state.loans.filter(l => l.status === 'active' && l.returnDate >= getTodayStr()).length;

  nav.innerHTML = `
    <div class="navbar-inner">
      <div class="nav-brand" onclick="switchView('catalog')">
        <div class="nav-logos">
          <div class="nav-logo-box" title="PECC Logo">
            <img src="pecc_logo.jpg" alt="PECC" onerror="this.src='images/polines_logo.jpg'"/>
          </div>
          <div class="nav-logo-box" title="Polines Logo">
            <img src="images/polines_logo.jpg" alt="Polines"/>
          </div>
        </div>
        <div class="nav-brand-text">
          <h1>PECC Rentals</h1>
          <p>Peminjaman Alat Event</p>
        </div>
      </div>

      <div class="nav-search-wrap">
        <span class="nav-search-icon">🔍</span>
        <input
          type="text"
          class="nav-search-input"
          id="global-search"
          placeholder="Cari speaker, mic, bendera, webcam..."
          value="${state.searchQuery}"
          oninput="handleSearch(this.value)"
        />
      </div>

      <div class="nav-actions">
        <button class="nav-btn ${state.view === 'calendar' ? 'active-nav' : ''}" onclick="switchView(state.view === 'calendar' ? 'catalog' : 'calendar')" title="Lihat Kalender Jadwal Peminjaman">
          📅 Jadwal
          ${activeBookingsCount > 0 ? `<span class="cart-badge-count" style="background:var(--pecc-blue);color:#fff">${activeBookingsCount}</span>` : ''}
        </button>

        <button class="nav-btn primary" onclick="openCartModal()">
          🛒 Keranjang
          <span class="cart-badge-count" id="cart-counter">${totalCartUnits}</span>
        </button>

        <button class="nav-btn admin-toggle" onclick="toggleAdminView()">
          ${state.view === 'admin' ? '🏪 Katalog' : '⚙️ Admin'}
        </button>
      </div>
    </div>
  `;
  return nav;
}

function handleSearch(val) {
  state.searchQuery = val.trim().toLowerCase();
  if (state.view !== 'catalog') {
    switchView('catalog');
  } else {
    refreshCatalogGrid();
  }
}

function switchView(v) {
  state.view = v;
  window.scrollTo({ top: 0, behavior: 'smooth' });
  render();
}

function toggleAdminView() {
  if (state.view === 'admin') {
    switchView('catalog');
  } else {
    switchView('admin');
  }
}

// ==========================================
// VIEW: CATALOG (Shopee Style + Cek Tanggal + Info Booking)
// ==========================================
function renderCatalogView(container) {
  // 1. Header Banner Kop Surat Form
  const headerCard = document.createElement('div');
  headerCard.className = 'form-header-card';
  headerCard.innerHTML = `
    <div class="header-top-tag">FORM RESMI INVENTARIS PECC</div>
    <div class="header-logos">
      <div class="header-logo-box"><img src="pecc_logo.jpg" alt="PECC Logo"/></div>
      <div class="header-logo-box"><img src="images/polines_logo.jpg" alt="Polines Logo"/></div>
    </div>
    <h1>PEMINJAMAN ALAT EVENT</h1>
    <p class="subtitle">
      Daftar peralatan resmi PECC Politeknik Negeri Semarang. Pilih tanggal acara Anda untuk melihat <strong>stok asli yang tersisa</strong> agar tidak bentrok dengan jadwal lain.
    </p>
    <div class="form-header-badges">
      <span class="badge-pill yellow">🛡️ Anti-Tabrakan Real-Time</span>
      <span class="badge-pill green" id="sync-status-indicator">
        ${state.isSyncing ? '⏳ Menyinkronkan stok asli...' : (state.isOnlineWithSheets ? '🟢 Stok Asli Sinkron' : '📊 Terhubung Spreadsheet')}
      </span>
      <button class="badge-pill blue" style="cursor:pointer" onclick="switchView('calendar')">
        📅 Lihat Kalender Jadwal Peminjaman &rarr;
      </button>
    </div>
  `;
  container.appendChild(headerCard);

  // 2. Date Availability Checker Form (FITUR UTAMA)
  const durationDays = diffDays(state.filterStartDate, state.filterEndDate);
  const checkerCard = document.createElement('div');
  checkerCard.className = 'availability-checker-card';
  checkerCard.innerHTML = `
    <div class="checker-tag">📅 1. PILIH TANGGAL ACARA UNTUK CEK STOK ASLI</div>
    <div class="checker-grid">
      <div class="form-field">
        <label>Tanggal Mulai Pinjam <span style="color:var(--shopee-orange)">*</span></label>
        <input
          type="date"
          id="date-start"
          value="${state.filterStartDate}"
          min="${getTodayStr()}"
          onchange="updateDateFilter(this.value, null)"
        />
      </div>
      <div class="form-field">
        <label>Tanggal Selesai / Kembali <span style="color:var(--shopee-orange)">*</span></label>
        <input
          type="date"
          id="date-end"
          value="${state.filterEndDate}"
          min="${state.filterStartDate}"
          onchange="updateDateFilter(null, this.value)"
        />
      </div>
      <button class="btn-checker" onclick="refreshFromSheetsAndCheck()">
        🔄 Cek Stok Terbaru
      </button>
      <button class="btn btn-secondary" onclick="switchView('calendar')" title="Buka Kalender Jadwal">
        📅 Kalender
      </button>
    </div>
    <div class="checker-result-notice">
      <span>
        🗓️ Jadwal Dipilih: <strong>${fmtDate(state.filterStartDate)} s/d ${fmtDate(state.filterEndDate)}</strong>
        (${durationDays} Hari)
      </span>
      <span style="color:#15803d">
        ✅ Stok di bawah otomatis dikurangi peminjaman aktif pada tanggal ini.
      </span>
    </div>
  `;
  container.appendChild(checkerCard);

  // 3. Category Chips & Sort Controls
  const filterWrap = document.createElement('div');
  filterWrap.className = 'filter-tabs-wrap';

  const categories = [
    { id: 'all', label: '🏷️ Semua Alat' },
    { id: 'sound', label: '🔊 Sound & Audio' },
    { id: 'tech', label: '🖥️ Visual & Tech' },
    { id: 'atribut', label: '🚩 Atribut Acara' },
    { id: 'dekorasi', label: '🌸 Dekorasi Meja' }
  ];

  const chipsHtml = categories.map(cat => `
    <button
      class="chip-btn ${state.selectedCategory === cat.id ? 'active' : ''}"
      onclick="setCategory('${cat.id}')"
    >
      ${cat.label}
    </button>
  `).join('');

  filterWrap.innerHTML = `
    <div class="category-chips">${chipsHtml}</div>
    <div class="sort-wrap">
      <span>Urutkan:</span>
      <select class="sort-select" onchange="setSort(this.value)">
        <option value="recommend" ${state.sortBy === 'recommend' ? 'selected' : ''}>⭐ Rekomendasi</option>
        <option value="price-asc" ${state.sortBy === 'price-asc' ? 'selected' : ''}>💵 Termurah</option>
        <option value="price-desc" ${state.sortBy === 'price-desc' ? 'selected' : ''}>💎 Termahal</option>
        <option value="stock-desc" ${state.sortBy === 'stock-desc' ? 'selected' : ''}>📦 Stok Terbanyak</option>
      </select>
    </div>
  `;
  container.appendChild(filterWrap);

  // 4. Products Grid Container
  const grid = document.createElement('div');
  grid.className = 'products-grid';
  grid.id = 'products-grid';
  container.appendChild(grid);

  renderProductCards(grid);
}

function updateDateFilter(newStart, newEnd) {
  if (newStart) state.filterStartDate = newStart;
  if (newEnd) state.filterEndDate = newEnd;

  if (state.filterEndDate < state.filterStartDate) {
    state.filterEndDate = state.filterStartDate;
  }

  validateCartStock();
  render();
}

async function refreshFromSheetsAndCheck() {
  await syncWithGoogleSheets(false);
}

function setCategory(catId) {
  state.selectedCategory = catId;
  render();
}

function setSort(sortVal) {
  state.sortBy = sortVal;
  refreshCatalogGrid();
}

function validateCartStock() {
  let changed = false;
  state.cart.forEach(c => {
    const avail = getAvailableStock(c.itemId, state.filterStartDate, state.filterEndDate);
    if (c.qty > avail) {
      c.qty = Math.max(0, avail);
      changed = true;
    }
  });
  if (changed) {
    state.cart = state.cart.filter(c => c.qty > 0);
    toast('Jumlah di keranjang disesuaikan dengan sisa stok asli pada tanggal terpilih!', 'info');
  }
}

function updateCartUI() {
  const totalUnits = state.cart.reduce((s, c) => s + c.qty, 0);

  const counter = document.getElementById('cart-counter');
  if (counter) {
    counter.textContent = totalUnits;
  }

  const existingBar = document.getElementById('float-cart-bar');
  if (existingBar) existingBar.remove();

  if (state.view === 'catalog' && state.cart.length > 0) {
    const app = document.getElementById('app');
    if (app) {
      app.appendChild(renderFloatingCartBar());
    }
  }
}

function refreshCatalogGrid() {
  const grid = document.getElementById('products-grid');
  if (grid) renderProductCards(grid);
  updateCartUI();
}

// ==========================================
// RENDER PRODUCT CARDS (Dengan Info Tanggal Terbooking)
// ==========================================
function renderProductCards(gridEl) {
  let list = [...state.items];

  if (state.selectedCategory !== 'all') {
    list = list.filter(i => i.category === state.selectedCategory);
  }

  if (state.searchQuery) {
    list = list.filter(i =>
      i.name.toLowerCase().includes(state.searchQuery) ||
      (i.desc && i.desc.toLowerCase().includes(state.searchQuery))
    );
  }

  if (state.sortBy === 'price-asc') {
    list.sort((a, b) => a.price - b.price);
  } else if (state.sortBy === 'price-desc') {
    list.sort((a, b) => b.price - a.price);
  } else if (state.sortBy === 'stock-desc') {
    list.sort((a, b) => {
      const aStock = getAvailableStock(a.id, state.filterStartDate, state.filterEndDate);
      const bStock = getAvailableStock(b.id, state.filterStartDate, state.filterEndDate);
      return bStock - aStock;
    });
  }

  if (list.length === 0) {
    gridEl.innerHTML = `
      <div class="empty-state-box">
        <div class="icon">🔍</div>
        <h3>Alat Tidak Ditemukan</h3>
        <p>Tidak ada alat yang sesuai dengan pencarian atau filter yang dipilih.</p>
        <button class="btn btn-primary" onclick="resetFilters()">Reset Filter Pencarian</button>
      </div>
    `;
    return;
  }

  gridEl.innerHTML = list.map(item => {
    const bookedOnSelected = getBookedQtyOnRange(item.id, state.filterStartDate, state.filterEndDate);
    const availStock = Math.max(0, Number(item.stock) - bookedOnSelected);
    const isItemDisabled = !item.available;
    const isOutOfStock = isItemDisabled || availStock <= 0;

    const inCart = state.cart.find(c => c.itemId === item.id);
    const cartQty = inCart ? inCart.qty : 0;

    // Ambil jadwal booking mendatang agar user langsung lihat tanggal terpakai
    const upcomingBookings = getItemBookings(item.id, true);

    let stockBanner = '';
    if (isItemDisabled) {
      stockBanner = `
        <div class="product-stock-banner empty">
          <span>⛔ Nonaktif Sementara</span>
          <span>0/${item.stock} Unit</span>
        </div>
      `;
    } else if (availStock <= 0) {
      stockBanner = `
        <div class="product-stock-banner empty">
          <span>🔴 Habis di Tanggal Ini</span>
          <span>0/${item.stock} Unit</span>
        </div>
      `;
    } else if (bookedOnSelected > 0 || availStock === 1) {
      stockBanner = `
        <div class="product-stock-banner limited">
          <span>⚠️ Sisa ${availStock} Unit ${bookedOnSelected > 0 ? `(Dipinjam ${bookedOnSelected})` : ''}</span>
          <span>${availStock}/${item.stock}</span>
        </div>
      `;
    } else {
      stockBanner = `
        <div class="product-stock-banner available">
          <span>🟢 Tersedia</span>
          <span>Sisa ${availStock}/${item.stock} Unit</span>
        </div>
      `;
    }

    // Strip info jadwal terbooking langsung di kartu produk
    let bookedStripHtml = '';
    if (upcomingBookings.length > 0) {
      const previewList = upcomingBookings.slice(0, 2).map(b => {
        const rangeTxt = b.start === b.end
          ? fmtDateShort(b.start)
          : `${fmtDateShort(b.start)}-${fmtDateShort(b.end)}`;
        return `${rangeTxt} (${b.qty})`;
      }).join(', ');
      const moreTxt = upcomingBookings.length > 2 ? ` +${upcomingBookings.length - 2} lainnya` : '';
      bookedStripHtml = `
        <div class="booked-dates-strip" onclick="openScheduleModal('${item.id}')" title="Klik untuk detail jadwal booking">
          📅 Terpakai: <strong>${previewList}${moreTxt}</strong>
        </div>
      `;
    } else {
      bookedStripHtml = `
        <div class="booked-dates-strip free" onclick="openScheduleModal('${item.id}')" title="Klik untuk cek kalender">
          ✨ Belum ada jadwal booking
        </div>
      `;
    }

    const tagHtml = item.tag ? `
      <div class="tag-badge-top ${item.tagColor === 'yellow' ? 'yellow' : ''}">${item.tag}</div>
    ` : '';

    return `
      <div class="product-card ${isOutOfStock ? 'out-of-stock' : ''}">
        <div class="product-img-box" onclick="openProductQuickView('${item.id}')">
          ${tagHtml}
          <img src="${item.image || 'pecc_logo.jpg'}" alt="${item.name}" onerror="this.src='pecc_logo.jpg'"/>
          <button class="btn-quick-view" title="Lihat detail">👁️ Detail</button>
        </div>

        <div class="product-body">
          <div class="product-category-text">${item.categoryLabel || 'Alat Event'}</div>
          <h3 class="product-title" title="${item.name}" onclick="openProductQuickView('${item.id}')" style="cursor:pointer">
            ${item.name}
          </h3>
          ${item.desc ? `<p class="product-desc-preview" onclick="openProductQuickView('${item.id}')" title="${item.desc}">${item.desc}</p>` : ''}

          <div class="product-price-row">
            <span class="price-currency">${fmt(item.price)}</span>
            <span class="price-unit">/ hari</span>
          </div>

          ${stockBanner}
          ${bookedStripHtml}

          <div class="product-actions">
            ${isOutOfStock ? `
              <button class="btn-add-cart" disabled>
                ❌ Penuh / Habis
              </button>
            ` : (inCart ? `
              <button class="btn-add-cart" style="background:var(--shopee-orange)" onclick="openCartModal()">
                ✅ Masuk (${cartQty})
              </button>
            ` : `
              <button class="btn-add-cart" onclick="addToCart('${item.id}')">
                🛒 + Keranjang
              </button>
            `)}
            <button class="btn-detail-item" onclick="openScheduleModal('${item.id}')" title="Cek jadwal booking alat ini">
              📅
            </button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function resetFilters() {
  state.searchQuery = '';
  state.selectedCategory = 'all';
  const searchInput = document.getElementById('global-search');
  if (searchInput) searchInput.value = '';
  render();
}

// ==========================================
// VIEW: KALENDER JADWAL PEMINJAMAN (ANTI-TABRAKAN)
// ==========================================
function renderCalendarView(container) {
  const monthNames = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

  const year = state.calYear;
  const month = state.calMonth;
  const firstDayOfWeek = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayStr = getTodayStr();

  // Header
  const headerCard = document.createElement('div');
  headerCard.className = 'form-header-card';
  headerCard.style.padding = '1.5rem';
  headerCard.innerHTML = `
    <div class="header-top-tag">KALENDER JADWAL PEMINJAMAN REAL-TIME</div>
    <h1 style="font-size:1.75rem">📅 KALENDER BOOKING ALAT PECC</h1>
    <p class="subtitle" style="margin-bottom:1rem">
      Pantau tanggal peminjaman aktif agar jadwal acara Anda tidak tabrakan. Klik tanggal pada kalender untuk melihat detail alat yang sedang dipinjam.
    </p>
    <div style="display:flex;justify-content:center;gap:.6rem;flex-wrap:wrap">
      <button class="btn btn-primary" onclick="switchView('catalog')">🏪 Kembali ke Katalog</button>
      <button class="btn btn-yellow" onclick="syncWithGoogleSheets(false)">🔄 Refresh Data Spreadsheet</button>
    </div>
  `;
  container.appendChild(headerCard);

  // Filter & Month Controls
  const calCard = document.createElement('div');
  calCard.className = 'form-section';

  let cellsHtml = dayNames.map(d => `<div class="cal-weekday">${d}</div>`).join('');

  // Empty cells before day 1
  for (let i = 0; i < firstDayOfWeek; i++) {
    cellsHtml += `<div class="cal-day empty"></div>`;
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${year}-${pad2(month + 1)}-${pad2(day)}`;
    const loansOnDay = getLoansOnDate(dateStr, state.calItemFilter);
    const isToday = dateStr === todayStr;
    const isSelected = dateStr === state.calSelectedDate;
    const hasBooking = loansOnDay.length > 0;

    // Jika filter alat spesifik dipilih, cek apakah penuh
    let isFullOnDay = false;
    if (state.calItemFilter !== 'all') {
      isFullOnDay = getAvailableStock(state.calItemFilter, dateStr, dateStr) <= 0;
    }

    const pillsHtml = loansOnDay.slice(0, 2).map(l => {
      const label = l.borrowerOrg || l.borrowerName;
      return `<div class="cal-event-pill" title="${l.borrowerName} - ${l.eventName}">${label}</div>`;
    }).join('');
    const moreHtml = loansOnDay.length > 2 ? `<div class="cal-event-more">+${loansOnDay.length - 2} lagi</div>` : '';

    cellsHtml += `
      <div
        class="cal-day ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''} ${hasBooking ? 'has-booking' : ''} ${isFullOnDay ? 'full-booked' : ''}"
        onclick="selectCalendarDate('${dateStr}')"
      >
        <div class="cal-day-num">
          <span>${day}</span>
          ${hasBooking ? `<span class="cal-count-dot">${loansOnDay.length}</span>` : ''}
        </div>
        <div class="cal-day-events">
          ${pillsHtml}${moreHtml}
        </div>
      </div>
    `;
  }

  // Detail untuk tanggal terpilih
  const selectedLoans = getLoansOnDate(state.calSelectedDate, state.calItemFilter);
  const selectedDetailHtml = selectedLoans.length > 0
    ? selectedLoans.map(l => `
        <div class="cal-detail-item">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:.5rem;flex-wrap:wrap">
            <div>
              <strong style="font-size:.95rem">${l.eventName || 'Acara Peminjaman'}</strong>
              <div style="font-size:.82rem;color:var(--gray-600);font-weight:700">
                👤 ${l.borrowerName} (${l.borrowerOrg || '-'})
              </div>
            </div>
            <span class="badge-pill yellow">📅 ${fmtDateShort(l.borrowDate)} s/d ${fmtDateShort(l.returnDate)}</span>
          </div>
          <div style="margin-top:.5rem;display:flex;flex-wrap:wrap;gap:.35rem">
            ${(l.items || []).map(it => `<span class="badge-pill blue">${it.name} (x${it.qty})</span>`).join('')}
          </div>
        </div>
      `).join('')
    : `
      <div style="text-align:center;padding:1.25rem;background:var(--neo-green-soft);border:2px dashed #15803d;border-radius:6px;font-weight:800;color:#15803d">
        🎉 Tanggal ${fmtDate(state.calSelectedDate)} KOSONG! Semua alat tersedia penuh untuk dipinjam.
        <div style="margin-top:.75rem">
          <button class="btn btn-primary" onclick="bookFromCalendarDate('${state.calSelectedDate}')">
            🛒 Pesan Alat untuk Tanggal Ini &rarr;
          </button>
        </div>
      </div>
    `;

  // Ringkasan sisa stok semua alat pada tanggal terpilih
  const stockSummaryHtml = state.items.map(it => {
    const avail = getAvailableStock(it.id, state.calSelectedDate, state.calSelectedDate);
    const booked = Math.max(0, Number(it.stock) - avail);
    return `
      <div class="cal-stock-row">
        <span style="font-weight:800">${it.name}</span>
        <span class="badge-pill ${avail <= 0 ? 'red' : (booked > 0 ? 'yellow' : 'green')}">
          ${avail <= 0 ? '🔴 Habis' : `🟢 Sisa ${avail}/${it.stock}`}
        </span>
      </div>
    `;
  }).join('');

  // Daftar semua peminjaman aktif mendatang
  const upcomingLoans = state.loans
    .filter(l => l.status === 'active' && l.returnDate >= todayStr)
    .sort((a, b) => (a.borrowDate > b.borrowDate ? 1 : -1));

  calCard.innerHTML = `
    <div class="section-tag">KALENDER BULANAN</div>

    <div class="cal-toolbar">
      <div style="display:flex;align-items:center;gap:.5rem">
        <button class="btn btn-secondary" style="padding:.45rem .8rem" onclick="changeCalMonth(-1)">◀</button>
        <h3 class="cal-month-title">${monthNames[month]} ${year}</h3>
        <button class="btn btn-secondary" style="padding:.45rem .8rem" onclick="changeCalMonth(1)">▶</button>
        <button class="btn btn-yellow" style="padding:.45rem .75rem;font-size:.78rem" onclick="goCalToday()">Hari Ini</button>
      </div>

      <div style="display:flex;align-items:center;gap:.5rem;flex-wrap:wrap">
        <label style="font-family:'Space Grotesk',sans-serif;font-weight:800;font-size:.8rem">Filter Alat:</label>
        <select class="sort-select" onchange="setCalItemFilter(this.value)">
          <option value="all" ${state.calItemFilter === 'all' ? 'selected' : ''}>🏷️ Semua Alat</option>
          ${state.items.map(i => `<option value="${i.id}" ${state.calItemFilter === i.id ? 'selected' : ''}>${i.name} (Stok: ${i.stock})</option>`).join('')}
        </select>
      </div>
    </div>

    <div class="cal-legend">
      <span><i class="legend-box free"></i> Kosong / Tersedia</span>
      <span><i class="legend-box booked"></i> Ada Peminjaman</span>
      <span><i class="legend-box full"></i> Stok Alat Penuh</span>
      <span><i class="legend-box selected"></i> Tanggal Dipilih</span>
    </div>

    <div class="cal-grid">
      ${cellsHtml}
    </div>

    <div class="cal-selected-panel">
      <div class="cal-selected-left">
        <h4 style="font-family:'Space Grotesk',sans-serif;font-size:1.05rem;font-weight:900;margin-bottom:.75rem">
          📋 Jadwal pada ${fmtDate(state.calSelectedDate)}
        </h4>
        ${selectedDetailHtml}
        ${selectedLoans.length > 0 ? `
          <div style="margin-top:.85rem">
            <button class="btn btn-orange btn-full" onclick="bookFromCalendarDate('${state.calSelectedDate}')">
              🛒 Cek & Pesan Alat Sisa untuk Tanggal Ini &rarr;
            </button>
          </div>
        ` : ''}
      </div>

      <div class="cal-selected-right">
        <h4 style="font-family:'Space Grotesk',sans-serif;font-size:1.05rem;font-weight:900;margin-bottom:.75rem">
          📦 Sisa Stok pada ${fmtDateShort(state.calSelectedDate)}
        </h4>
        <div class="cal-stock-list">
          ${stockSummaryHtml}
        </div>
      </div>
    </div>
  `;
  container.appendChild(calCard);

  // Upcoming Bookings Table
  const listCard = document.createElement('div');
  listCard.className = 'form-section';
  listCard.innerHTML = `
    <div class="section-tag">🗓️ DAFTAR SEMUA JADWAL PEMINJAMAN AKTIF (${upcomingLoans.length})</div>
    ${upcomingLoans.length > 0 ? `
      <div style="overflow-x:auto">
        <table class="cart-items-table">
          <thead>
            <tr>
              <th>Tanggal Peminjaman</th>
              <th>Peminjam & Organisasi</th>
              <th>Kegiatan / Acara</th>
              <th>Alat yang Dipinjam</th>
            </tr>
          </thead>
          <tbody>
            ${upcomingLoans.map(l => `
              <tr>
                <td style="white-space:nowrap">
                  <strong>${fmtDate(l.borrowDate)}</strong><br/>
                  <small style="color:var(--pecc-blue);font-weight:800">s/d ${fmtDate(l.returnDate)} (${l.days} hr)</small>
                </td>
                <td>
                  <strong>${l.borrowerName}</strong><br/>
                  <small style="color:var(--gray-600)">${l.borrowerOrg || '-'}</small>
                </td>
                <td style="font-weight:700">${l.eventName || '-'}</td>
                <td>
                  ${(l.items || []).map(it => `<span class="badge-pill yellow" style="margin:.15rem">${it.name} (x${it.qty})</span>`).join('')}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    ` : `
      <div style="text-align:center;padding:2rem;color:var(--gray-600);font-weight:700">
        ✨ Belum ada jadwal peminjaman aktif mendatang. Semua alat tersedia!
      </div>
    `}
  `;
  container.appendChild(listCard);
}

function changeCalMonth(delta) {
  state.calMonth += delta;
  if (state.calMonth < 0) {
    state.calMonth = 11;
    state.calYear -= 1;
  } else if (state.calMonth > 11) {
    state.calMonth = 0;
    state.calYear += 1;
  }
  render();
}

function goCalToday() {
  const now = new Date();
  state.calYear = now.getFullYear();
  state.calMonth = now.getMonth();
  state.calSelectedDate = getTodayStr();
  render();
}

function selectCalendarDate(dateStr) {
  state.calSelectedDate = dateStr;
  render();
}

function setCalItemFilter(itemId) {
  state.calItemFilter = itemId;
  render();
}

function bookFromCalendarDate(dateStr) {
  const today = getTodayStr();
  const chosen = dateStr < today ? today : dateStr;
  state.filterStartDate = chosen;
  state.filterEndDate = chosen;
  validateCartStock();
  switchView('catalog');
  toast(`Jadwal katalog diatur ke ${fmtDate(chosen)}!`, 'success');
}

// ==========================================
// CART OPERATIONS
// ==========================================
function addToCart(itemId) {
  const item = state.items.find(i => i.id === itemId);
  if (!item) return;

  const avail = getAvailableStock(itemId, state.filterStartDate, state.filterEndDate);
  if (avail <= 0) {
    toast(`Maaf, ${item.name} habis untuk tanggal yang dipilih!`, 'error');
    return;
  }

  const existing = state.cart.find(c => c.itemId === itemId);
  if (existing) {
    if (existing.qty < avail) {
      existing.qty += 1;
      toast(`Jumlah ${item.name} ditambah (${existing.qty})`, 'success');
    } else {
      toast(`Maksimal hanya tersedia ${avail} unit di tanggal ini!`, 'error');
    }
  } else {
    state.cart.push({
      itemId: item.id,
      name: item.name,
      price: item.price,
      image: item.image,
      qty: 1
    });
    toast(`+ ${item.name} masuk keranjang!`, 'success');
  }

  refreshCatalogGrid();
}

function changeCartQty(itemId, delta) {
  const cartItem = state.cart.find(c => c.itemId === itemId);
  if (!cartItem) return;

  const avail = getAvailableStock(itemId, state.filterStartDate, state.filterEndDate);
  const newQty = cartItem.qty + delta;

  if (newQty <= 0) {
    removeFromCart(itemId);
    return;
  }

  if (newQty > avail) {
    toast(`Maksimal ${avail} unit tersedia untuk tanggal yang dipilih!`, 'error');
    return;
  }

  cartItem.qty = newQty;
  renderCartModalContent();
  refreshCatalogGrid();
}

function removeFromCart(itemId) {
  state.cart = state.cart.filter(c => c.itemId !== itemId);
  toast('Item dihapus dari keranjang.', 'info');
  renderCartModalContent();
  refreshCatalogGrid();
}

// ==========================================
// COMPONENT: STICKY FLOATING CART BAR (Shopee)
// ==========================================
function renderFloatingCartBar() {
  const existing = document.getElementById('float-cart-bar');
  if (existing) existing.remove();

  const bar = document.createElement('div');
  bar.id = 'float-cart-bar';
  bar.className = 'shopee-float-bar no-print';

  const totalUnits = state.cart.reduce((s, c) => s + c.qty, 0);
  const totalDayPrice = state.cart.reduce((s, c) => s + (c.price * c.qty), 0);
  const days = diffDays(state.filterStartDate, state.filterEndDate);
  const grandTotal = totalDayPrice * days;

  bar.innerHTML = `
    <div class="float-bar-inner">
      <div class="float-bar-left">
        <div class="float-cart-icon-btn" onclick="openCartModal()">
          🛒
          <span class="float-cart-count-badge">${totalUnits}</span>
        </div>
        <div class="float-bar-summary">
          <h4>${totalUnits} Alat Terpilih di Keranjang</h4>
          <p>Sewa ${days} Hari (${fmtDateShort(state.filterStartDate)} - ${fmtDateShort(state.filterEndDate)})</p>
        </div>
      </div>

      <div class="float-bar-right">
        <div class="float-total-box">
          <div class="float-total-label">Estimasi Total (${days} Hari)</div>
          <div class="float-total-amount">${fmt(grandTotal)}</div>
        </div>
        <button class="btn-checkout-float" onclick="goToCheckout()">
          ⚡ Checkout Sekarang →
        </button>
      </div>
    </div>
  `;
  return bar;
}

// ==========================================
// MODAL: CART DRAWER / MODAL
// ==========================================
function openCartModal() {
  let modal = document.getElementById('cart-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.id = 'cart-modal';
    document.body.appendChild(modal);
  }

  modal.onclick = e => {
    if (e.target === modal) closeCartModal();
  };

  renderCartModalContent();
}

function closeCartModal() {
  const m = document.getElementById('cart-modal');
  if (m) m.remove();
}

function renderCartModalContent() {
  const modal = document.getElementById('cart-modal');
  if (!modal) return;

  if (state.cart.length === 0) {
    modal.innerHTML = `
      <div class="modal-container">
        <div class="modal-header">
          <h3>🛒 Keranjang Peminjaman</h3>
          <button class="modal-close-btn" onclick="closeCartModal()">✕</button>
        </div>
        <div class="modal-body" style="text-align:center;padding:3rem 1.5rem">
          <div style="font-size:3.5rem;margin-bottom:1rem">🛒</div>
          <h3 style="font-family:'Space Grotesk',sans-serif;font-size:1.3rem;font-weight:900;margin-bottom:.5rem">Keranjang Masih Kosong</h3>
          <p style="color:var(--gray-600);font-weight:700;margin-bottom:1.5rem">Silakan pilih alat dari katalog peminjaman untuk memulai.</p>
          <button class="btn btn-primary" onclick="closeCartModal()">Lihat Katalog Alat →</button>
        </div>
      </div>
    `;
    return;
  }

  const days = diffDays(state.filterStartDate, state.filterEndDate);
  const totalDayPrice = state.cart.reduce((s, c) => s + (c.price * c.qty), 0);
  const grandTotal = totalDayPrice * days;

  const rows = state.cart.map(c => {
    const avail = getAvailableStock(c.itemId, state.filterStartDate, state.filterEndDate);
    return `
      <tr>
        <td>
          <div class="cart-item-info">
            <img src="${c.image || 'pecc_logo.jpg'}" class="cart-item-thumb" alt="${c.name}"/>
            <div>
              <div class="cart-item-name">${c.name}</div>
              <div class="cart-item-unit-price">${fmt(c.price)} / hari • <span style="color:#15803d">Maks ${avail} unit</span></div>
            </div>
          </div>
        </td>
        <td>
          <div class="qty-stepper">
            <button class="qty-btn" onclick="changeCartQty('${c.itemId}', -1)">−</button>
            <span class="qty-val">${c.qty}</span>
            <button class="qty-btn" onclick="changeCartQty('${c.itemId}', 1)">+</button>
          </div>
        </td>
        <td style="font-weight:900;color:var(--shopee-orange)">
          ${fmt(c.price * c.qty)}/hr
        </td>
        <td>
          <button class="btn-delete-cart" onclick="removeFromCart('${c.itemId}')" title="Hapus">🗑️</button>
        </td>
      </tr>
    `;
  }).join('');

  modal.innerHTML = `
    <div class="modal-container large">
      <div class="modal-header">
        <h3>🛒 Keranjang Peminjaman (${state.cart.length} Jenis Alat)</h3>
        <button class="modal-close-btn" onclick="closeCartModal()">✕</button>
      </div>

      <div class="modal-body">
        <div style="background:#eff6ff;border:2px dashed var(--pecc-blue);border-radius:6px;padding:.75rem 1rem;margin-bottom:1rem;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:.5rem;font-size:.85rem;font-weight:800">
          <span>📅 Jadwal Sewa: <strong>${fmtDate(state.filterStartDate)} s/d ${fmtDate(state.filterEndDate)}</strong></span>
          <span style="color:var(--pecc-blue)">Durasi: <strong>${days} Hari</strong></span>
        </div>

        <div style="overflow-x:auto">
          <table class="cart-items-table">
            <thead>
              <tr>
                <th>Alat</th>
                <th>Jumlah</th>
                <th>Subtotal/Hari</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${rows}
            </tbody>
          </table>
        </div>

        <div style="margin-top:1.5rem;background:var(--gray-50);border:2px solid var(--black);border-radius:6px;padding:1rem">
          <div style="display:flex;justify-content:space-between;font-weight:700;font-size:.88rem;margin-bottom:.4rem">
            <span>Total Tarif per Hari:</span>
            <span>${fmt(totalDayPrice)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;font-weight:700;font-size:.88rem;margin-bottom:.4rem">
            <span>Durasi Kegiatan:</span>
            <span>${days} Hari</span>
          </div>
          <div style="border-top:2px dashed var(--black);padding-top:.75rem;margin-top:.5rem;display:flex;justify-content:space-between;align-items:center">
            <span style="font-family:'Space Grotesk',sans-serif;font-size:1.05rem;font-weight:900;text-transform:uppercase">
              Total Biaya Sewa:
            </span>
            <span style="font-family:'Space Grotesk',sans-serif;font-size:1.45rem;font-weight:900;color:var(--shopee-orange)">
              ${fmt(grandTotal)}
            </span>
          </div>
        </div>
      </div>

      <div class="modal-footer">
        <button class="btn btn-secondary" onclick="closeCartModal()">← Tambah Alat Lain</button>
        <button class="btn btn-orange" onclick="goToCheckout()">⚡ Lanjut ke Form Peminjaman →</button>
      </div>
    </div>
  `;
}

function goToCheckout() {
  closeCartModal();
  switchView('checkout');
}

// ==========================================
// MODAL: QUICK VIEW DETAIL
// ==========================================
function openProductQuickView(itemId) {
  const item = state.items.find(i => i.id === itemId);
  if (!item) return;

  const avail = getAvailableStock(itemId, state.filterStartDate, state.filterEndDate);

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'quick-view-modal';
  overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };

  overlay.innerHTML = `
    <div class="modal-container large">
      <div class="modal-header">
        <h3>🔍 Detail Peralatan Event</h3>
        <button class="modal-close-btn" onclick="this.closest('.modal-overlay').remove()">✕</button>
      </div>
      <div class="modal-body">
        <div class="detail-grid">
          <div>
            <div class="detail-photo-box">
              <img src="${item.image || 'pecc_logo.jpg'}" alt="${item.name}" onerror="this.src='pecc_logo.jpg'"/>
            </div>
            <div style="margin-top:.75rem;text-align:center">
              <span class="badge-pill yellow">${item.tag || 'PECC INVENTORY'}</span>
            </div>
          </div>
          <div class="detail-info-box">
            <span style="font-size:.78rem;font-weight:800;color:var(--pecc-blue);text-transform:uppercase">${item.categoryLabel || 'Alat'}</span>
            <h2>${item.name}</h2>
            <div class="detail-price-tag">${fmt(item.price)} <span style="font-size:.85rem;color:var(--gray-600)">/ hari</span></div>

            <table class="detail-specs-table">
              <tr>
                <td class="label">Total Stok Asli:</td>
                <td class="val">${item.stock} Unit</td>
              </tr>
              <tr>
                <td class="label">Sisa di Jadwal Ini:</td>
                <td class="val" style="font-weight:900;color:${avail > 0 ? '#15803d' : '#b91c1c'}">
                  ${avail > 0 ? `🟢 ${avail} Unit Siap Dipinjam` : `🔴 0 Unit (Penuh Terbooking)`}
                </td>
              </tr>
              <tr>
                <td class="label">Periode Pengecekan:</td>
                <td class="val">${fmtDate(state.filterStartDate)} s/d ${fmtDate(state.filterEndDate)}</td>
              </tr>
            </table>

            <div style="font-size:.88rem;font-weight:700;color:var(--gray-600);line-height:1.6;margin-bottom:1.25rem">
              ${item.desc || 'Peralatan resmi PECC untuk menunjang kelancaran kegiatan mahasiswa dan kampus.'}
            </div>

            <div style="display:flex;gap:.75rem;flex-wrap:wrap">
              ${avail > 0 ? `
                <button class="btn btn-primary" style="flex:1" onclick="addToCart('${item.id}');document.getElementById('quick-view-modal').remove()">
                  🛒 Masukkan ke Keranjang
                </button>
              ` : `
                <button class="btn" style="flex:1;background:var(--gray-200);cursor:not-allowed" disabled>
                  ❌ Tidak Tersedia di Jadwal Ini
                </button>
              `}
              <button class="btn btn-secondary" onclick="openScheduleModal('${item.id}');document.getElementById('quick-view-modal').remove()">
                📅 Cek Jadwal Booking
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
}

// ==========================================
// MODAL: SCHEDULE & BOOKING LIST PER ITEM
// ==========================================
function openScheduleModal(itemId) {
  const item = state.items.find(i => i.id === itemId);
  if (!item) return;

  const bookings = getItemBookings(itemId, true);

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'schedule-modal';
  overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };

  const bookingRows = bookings.length > 0 ? bookings.map(b => `
    <tr>
      <td><strong>${fmtDate(b.start)} s/d ${fmtDate(b.end)}</strong></td>
      <td>${b.borrower}<br/><small style="color:var(--gray-600)">${b.org}</small></td>
      <td>${b.event}</td>
      <td><span class="badge-pill yellow">${b.qty}/${item.stock} Unit</span></td>
    </tr>
  `).join('') : `
    <tr>
      <td colspan="4" style="text-align:center;padding:1.5rem;color:#15803d;font-weight:800">
        🎉 Belum ada jadwal peminjaman aktif mendatang untuk alat ini. Stok asli ${item.stock} unit penuh tersedia!
      </td>
    </tr>
  `;

  overlay.innerHTML = `
    <div class="modal-container large">
      <div class="modal-header">
        <h3>📅 Jadwal Booking: ${item.name}</h3>
        <button class="modal-close-btn" onclick="this.closest('.modal-overlay').remove()">✕</button>
      </div>
      <div class="modal-body">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:.5rem;margin-bottom:1rem">
          <p style="font-size:.85rem;font-weight:700">
            Total stok fisik: <strong>${item.stock} Unit</strong>. Berikut tanggal saat alat ini sedang dipinjam:
          </p>
          <button class="btn btn-yellow" style="padding:.4rem .8rem;font-size:.78rem" onclick="document.getElementById('schedule-modal').remove();state.calItemFilter='${item.id}';switchView('calendar')">
            📅 Buka di Kalender Bulanan
          </button>
        </div>
        <div style="overflow-x:auto">
          <table class="cart-items-table">
            <thead>
              <tr>
                <th>Rentang Tanggal</th>
                <th>Peminjam</th>
                <th>Acara</th>
                <th>Dipinjam</th>
              </tr>
            </thead>
            <tbody>
              ${bookingRows}
            </tbody>
          </table>
        </div>
        <div style="margin-top:1rem;background:#eff6ff;padding:.75rem;border-radius:6px;border:2px dashed var(--pecc-blue);font-size:.82rem;font-weight:700">
          💡 Pilih tanggal di luar rentang jadwal penuh di atas agar peminjaman Anda tidak tabrakan.
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" onclick="this.closest('.modal-overlay').remove()">Tutup</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
}

// ==========================================
// VIEW: CHECKOUT FORM
// ==========================================
function renderCheckoutView(container) {
  if (state.cart.length === 0) {
    switchView('catalog');
    return;
  }

  const days = diffDays(state.filterStartDate, state.filterEndDate);
  const totalDayPrice = state.cart.reduce((s, c) => s + (c.price * c.qty), 0);
  const grandTotal = totalDayPrice * days;

  const headerCard = document.createElement('div');
  headerCard.className = 'form-header-card';
  headerCard.innerHTML = `
    <div class="header-top-tag">LANGKAH 2: FORMULIR PEMINJAMAN RESMI</div>
    <h1>FORMULIR PEMINJAMAN ALAT</h1>
    <p class="subtitle">Sistem akan memvalidasi ulang ketersediaan stok di Google Spreadsheet sebelum menyimpan agar 100% bebas tabrakan.</p>
  `;
  container.appendChild(headerCard);

  const formWrap = document.createElement('div');
  formWrap.innerHTML = `
    <!-- SECTION 1: DATA PEMINJAM -->
    <div class="form-section">
      <div class="section-tag">BAGIAN 1: IDENTITAS PEMINJAM & ACARA</div>
      <div class="form-grid-2">
        <div class="form-group">
          <label class="form-label">Nama Lengkap Penanggung Jawab <span class="req">*</span></label>
          <input
            type="text"
            class="form-input"
            id="inp-name"
            placeholder="Contoh: Muhammad Davy"
            value="${state.borrowerName}"
          />
        </div>
        <div class="form-group">
          <label class="form-label">NIM / NIK / No. Identitas <span class="req">*</span></label>
          <input
            type="text"
            class="form-input"
            id="inp-nim"
            placeholder="Contoh: 3.33.22.0.15"
            value="${state.borrowerNIM}"
          />
        </div>
      </div>
      <div class="form-grid-2">
        <div class="form-group">
          <label class="form-label">Jurusan / Ormawa / Divisi / Instansi <span class="req">*</span></label>
          <input
            type="text"
            class="form-input"
            id="inp-org"
            placeholder="Contoh: Teknik Elektro / PECC / BEM"
            value="${state.borrowerOrg}"
          />
        </div>
        <div class="form-group">
          <label class="form-label">Nomor WhatsApp Aktif <span class="req">*</span></label>
          <input
            type="tel"
            class="form-input"
            id="inp-phone"
            placeholder="Contoh: 088215444940"
            value="${state.borrowerPhone}"
          />
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">Nama Kegiatan / Event Acara <span class="req">*</span></label>
        <input
          type="text"
          class="form-input"
          id="inp-event"
          placeholder="Contoh: Seminar Nasional PECC English Fair 2026"
          value="${state.eventName}"
        />
      </div>
    </div>

    <!-- SECTION 2: JADWAL & RINCIAN SEWA -->
    <div class="form-section">
      <div class="section-tag">BAGIAN 2: JADWAL & ALAT YANG DIPINJAM</div>
      <div class="form-grid-2">
        <div class="form-group">
          <label class="form-label">Tanggal Ambil / Mulai Pinjam</label>
          <input
            type="date"
            class="form-input"
            id="checkout-start"
            value="${state.filterStartDate}"
            min="${getTodayStr()}"
            onchange="handleCheckoutDateChange(this.value, null)"
          />
        </div>
        <div class="form-group">
          <label class="form-label">Tanggal Pengembalian</label>
          <input
            type="date"
            class="form-input"
            id="checkout-end"
            value="${state.filterEndDate}"
            min="${state.filterStartDate}"
            onchange="handleCheckoutDateChange(null, this.value)"
          />
        </div>
      </div>

      <div style="margin-top:1rem">
        <label class="form-label">Daftar Alat di Keranjang:</label>
        <div style="background:var(--gray-50);border:2px solid var(--black);border-radius:6px;padding:.85rem">
          ${state.cart.map(c => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:.4rem 0;border-bottom:1px solid var(--gray-200);font-size:.88rem">
              <div style="font-weight:800">
                ${c.name} <span class="badge-pill yellow" style="padding:.1rem .4rem;font-size:.7rem">x${c.qty} unit</span>
              </div>
              <div style="font-weight:900">${fmt(c.price * c.qty)}/hr</div>
            </div>
          `).join('')}
          <div style="margin-top:.75rem;display:flex;justify-content:space-between;align-items:center;font-weight:900">
            <span>Total Tarif per Hari:</span>
            <span>${fmt(totalDayPrice)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;font-weight:900;color:var(--pecc-blue)">
            <span>Durasi:</span>
            <span>${days} Hari (${fmtDate(state.filterStartDate)} - ${fmtDate(state.filterEndDate)})</span>
          </div>
          <div style="border-top:2px dashed var(--black);padding-top:.5rem;margin-top:.5rem;display:flex;justify-content:space-between;align-items:center">
            <span style="font-family:'Space Grotesk',sans-serif;font-size:1.1rem;font-weight:900">TOTAL PEMBAYARAN:</span>
            <span style="font-family:'Space Grotesk',sans-serif;font-size:1.45rem;font-weight:900;color:var(--shopee-orange)">${fmt(grandTotal)}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- SECTION 3: PEMBAYARAN QRIS & UPLOAD BUKTI -->
    <div class="form-section">
      <div class="section-tag">BAGIAN 3: PEMBAYARAN VIA QRIS</div>
      <div class="qris-card-wrap">
        <div class="qris-box" onclick="zoomQris('qris.png')" title="Klik untuk perbesar QRIS">
          <img src="qris.png" alt="Scan QRIS PECC" onerror="this.src='pecc_logo.jpg'"/>
          <p>🔍 Klik untuk Memperbesar QRIS</p>
        </div>

        <div style="flex:1;min-width:240px">
          <div class="badge-pill yellow" style="margin-bottom:.75rem">💳 Scan & Bayar Tepat Nominal</div>
          <div style="font-size:1.25rem;font-weight:900;font-family:'Space Grotesk',sans-serif;color:var(--shopee-orange);margin-bottom:.5rem">
            Nominal Transfer: ${fmt(grandTotal)}
          </div>
          <ol style="padding-left:1.2rem;font-size:.85rem;font-weight:700;color:var(--gray-600);line-height:1.8">
            <li>Buka m-Banking (BCA, Mandiri, BRI, BNI) atau e-Wallet (Gopay, OVO, ShopeePay, DANA).</li>
            <li>Scan kode QRIS di samping.</li>
            <li>Pastikan nama merchant: <strong>PECC POLINES</strong>.</li>
            <li>Masukkan nominal <strong>${fmt(grandTotal)}</strong> lalu bayar.</li>
            <li>Simpan bukti transfer dan unggah di kotak bawah ini.</li>
          </ol>
        </div>
      </div>

      <div style="margin-top:1.5rem">
        <label class="form-label">Unggah Bukti Transfer / Pembayaran <span class="req">*</span></label>
        <div
          class="upload-dropzone ${state.proofImg ? 'has-file' : ''}"
          id="dropzone"
          onclick="document.getElementById('proof-file-inp').click()"
        >
          <input
            type="file"
            id="proof-file-inp"
            accept="image/*,application/pdf"
            style="display:none"
            onchange="handleProofUpload(event)"
          />
          <div style="font-size:2.2rem;margin-bottom:.4rem">📎</div>
          <div style="font-family:'Space Grotesk',sans-serif;font-weight:800;font-size:1rem" id="dropzone-text">
            ${state.proofName ? '✅ File Terpilih: ' + state.proofName : 'Klik di sini untuk Unggah Bukti Pembayaran'}
          </div>
          <div style="font-size:.78rem;font-weight:700;color:var(--gray-600);margin-top:.3rem">
            Format file: JPG, PNG, atau PDF (Maksimal 5MB)
          </div>
        </div>

        <div class="preview-img-box" id="proof-preview-box" style="display:${state.proofImg && state.proofImg.startsWith('data:image') ? 'block' : 'none'}">
          <img id="proof-preview-img" src="${state.proofImg || ''}" alt="Preview Bukti"/>
        </div>
      </div>
    </div>

    <!-- SECTION 4: UPLOAD SPJ / SURAT PEMINJAMAN (OPSIONAL) -->
    <div class="form-section">
      <div class="section-tag" style="background:#7c3aed">📄 BAGIAN 4: UPLOAD SPJ / SURAT PEMINJAMAN (OPSIONAL)</div>
      <p style="font-size:.84rem;font-weight:700;color:var(--gray-600);margin-bottom:.85rem">
        Jika kegiatan/ormawa Anda membutuhkan lampiran <strong>SPJ / Surat Tugas / Surat Peminjaman</strong>, Anda bisa langsung mengunggahnya di sini (atau menyusul nanti). Sistem juga akan otomatis membuatkan <strong>Surat Bukti Resmi (Google Docs)</strong>.
      </p>
      <div
        class="upload-dropzone ${state.spjFile ? 'has-file' : ''}"
        id="spj-dropzone"
        onclick="document.getElementById('spj-file-inp').click()"
      >
        <input
          type="file"
          id="spj-file-inp"
          accept=".pdf,.doc,.docx,image/*"
          style="display:none"
          onchange="handleSpjUpload(event)"
        />
        <div style="font-size:2rem;margin-bottom:.35rem">📑</div>
        <div style="font-family:'Space Grotesk',sans-serif;font-weight:800;font-size:.95rem" id="spj-dropzone-text">
          ${state.spjName ? '✅ File SPJ Terpilih: ' + state.spjName : 'Klik di sini untuk Unggah File SPJ (Opsional)'}
        </div>
        <div style="font-size:.76rem;font-weight:700;color:var(--gray-600);margin-top:.25rem">
          Format file: PDF, DOC/DOCX, JPG, atau PNG (Maksimal 5MB)
        </div>
      </div>
      ${state.spjFile ? `
        <div style="margin-top:.6rem;text-align:right">
          <button class="btn btn-secondary" style="padding:.3rem .75rem;font-size:.75rem" onclick="clearSpjFile()">✖ Hapus File SPJ</button>
        </div>
      ` : ''}
    </div>

    <!-- SUBMIT ACTIONS -->
    <div style="display:flex;justify-content:space-between;gap:1rem;flex-wrap:wrap;margin-bottom:2rem">
      <button class="btn btn-secondary" onclick="switchView('catalog')" ${state.isSubmitting ? 'disabled' : ''}>
        ← Kembali ke Katalog
      </button>
      <button class="btn btn-orange" id="btn-submit-loan" style="font-size:1rem;padding:.85rem 2rem" onclick="submitLoanForm()" ${state.isSubmitting ? 'disabled' : ''}>
        ${state.isSubmitting ? '⏳ Memverifikasi Stok & Menyimpan...' : '✅ Submit Peminjaman & Simpan ke Spreadsheet →'}
      </button>
    </div>
  `;
  container.appendChild(formWrap);
}

function handleCheckoutDateChange(start, end) {
  if (start) state.filterStartDate = start;
  if (end) state.filterEndDate = end;

  if (state.filterEndDate < state.filterStartDate) {
    state.filterEndDate = state.filterStartDate;
  }

  validateCartStock();
  render();
}

function handleProofUpload(e) {
  const file = e.target.files[0];
  if (!file) return;

  state.proofName = file.name;

  if (file.type.startsWith('image/')) {
    const reader = new FileReader();
    reader.onload = ev => {
      // Kompres gambar agar upload ke Apps Script cepat & ringan
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 1200;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) { h = Math.round(h * maxDim / w); w = maxDim; }
          else { w = Math.round(w * maxDim / h); h = maxDim; }
        }
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/jpeg', 0.78);
        state.proofImg = compressed;

        const prevBox = document.getElementById('proof-preview-box');
        const prevImg = document.getElementById('proof-preview-img');
        const dzText = document.getElementById('dropzone-text');
        const dz = document.getElementById('dropzone');
        if (prevBox && prevImg) {
          prevBox.style.display = 'block';
          prevImg.src = compressed;
        }
        if (dzText) dzText.textContent = '✅ File Terpilih: ' + file.name;
        if (dz) dz.classList.add('has-file');
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  } else {
    const reader = new FileReader();
    reader.onload = ev => {
      state.proofImg = ev.target.result;
      const dzText = document.getElementById('dropzone-text');
      const dz = document.getElementById('dropzone');
      if (dzText) dzText.textContent = '✅ File Dokumen: ' + file.name;
      if (dz) dz.classList.add('has-file');
    };
    reader.readAsDataURL(file);
  }
  toast('Bukti transfer berhasil dipilih!', 'success');
}

function handleSpjUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) {
    toast('Ukuran file SPJ maksimal 5MB!', 'error');
    return;
  }
  state.spjName = file.name;
  const reader = new FileReader();
  reader.onload = ev => {
    state.spjFile = ev.target.result;
    const dzText = document.getElementById('spj-dropzone-text');
    const dz = document.getElementById('spj-dropzone');
    if (dzText) dzText.textContent = '✅ File SPJ Terpilih: ' + file.name;
    if (dz) dz.classList.add('has-file');
    toast('File SPJ siap diunggah ke Google Drive!', 'success');
  };
  reader.readAsDataURL(file);
}

function clearSpjFile() {
  state.spjFile = '';
  state.spjName = '';
  render();
}

function zoomQris(src) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };
  overlay.innerHTML = `
    <div class="modal-container" style="max-width:420px;text-align:center">
      <div class="modal-header">
        <h3>📱 Scan QRIS / Bukti</h3>
        <button class="modal-close-btn" onclick="this.closest('.modal-overlay').remove()">✕</button>
      </div>
      <div class="modal-body" style="padding:1.5rem">
        <img src="${src}" alt="Preview" style="width:100%;border:3px solid var(--black);border-radius:6px;box-shadow:4px 4px 0 var(--black)"/>
      </div>
      <div class="modal-footer">
        <button class="btn btn-primary" style="width:100%" onclick="this.closest('.modal-overlay').remove()">Tutup</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
}

async function submitLoanForm() {
  if (state.isSubmitting) return;

  const name = document.getElementById('inp-name')?.value.trim();
  const nim = document.getElementById('inp-nim')?.value.trim();
  const org = document.getElementById('inp-org')?.value.trim();
  const phone = document.getElementById('inp-phone')?.value.trim();
  const event = document.getElementById('inp-event')?.value.trim();

  // Simpan input agar tidak hilang saat re-render
  state.borrowerName = name || '';
  state.borrowerNIM = nim || '';
  state.borrowerOrg = org || '';
  state.borrowerPhone = phone || '';
  state.eventName = event || '';

  if (!name || !nim || !org || !phone || !event) {
    toast('Harap lengkapi semua data identitas peminjam!', 'error');
    return;
  }

  if (!state.proofImg) {
    toast('Harap unggah bukti pembayaran transfer/QRIS!', 'error');
    return;
  }

  state.isSubmitting = true;
  const btn = document.getElementById('btn-submit-loan');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Memverifikasi Stok Anti-Tabrakan...';
  }

  try {
    // 1. Cek ulang lokal sebelum kirim
    for (const c of state.cart) {
      const avail = getAvailableStock(c.itemId, state.filterStartDate, state.filterEndDate);
      if (c.qty > avail) {
        toast(`TABRAKAN! Stok ${c.name} hanya tersisa ${avail} unit di tanggal ini.`, 'error');
        state.isSubmitting = false;
        render();
        return;
      }
    }

    const days = diffDays(state.filterStartDate, state.filterEndDate);
    const totalDayPrice = state.cart.reduce((s, c) => s + (c.price * c.qty), 0);
    const grandTotal = totalDayPrice * days;

    const loanRecord = {
      action: 'submitLoan',
      id: uid('NOTA'),
      borrowerName: name,
      borrowerNIM: nim,
      borrowerOrg: org,
      borrowerPhone: phone,
      eventName: event,
      borrowDate: state.filterStartDate,
      returnDate: state.filterEndDate,
      days: days,
      totalPrice: grandTotal,
      status: 'active',
      items: state.cart.map(c => ({
        itemId: c.itemId,
        name: c.name,
        qty: c.qty,
        price: c.price
      })),
      proof: state.proofImg,
      proofName: state.proofName,
      spjFile: state.spjFile || '',
      spjName: state.spjName || '',
      createdAt: Date.now()
    };

    // 2. Kirim & Validasi Anti-Tabrakan langsung di Server Google Sheets!
    const res = await postToGoogleSheets(loanRecord);

    if (res && res.status === 'conflict') {
      toast('⚠️ ' + res.message, 'error');
      alert('⚠️ JADWAL TABRAKAN!\n\n' + res.message + '\n\nStok akan diperbarui otomatis. Silakan cek kalender jadwal untuk memilih tanggal lain.');
      state.isSubmitting = false;
      await syncWithGoogleSheets(true);
      render();
      return;
    }

    if (res && res.status === 'error') {
      toast('Gagal menyimpan ke Spreadsheet: ' + res.message, 'error');
      state.isSubmitting = false;
      render();
      return;
    }

    if (res && res.proofUrl) loanRecord.proofUrl = res.proofUrl;
    if (res && res.docUrl) loanRecord.docUrl = res.docUrl;
    if (res && res.spjUrl) loanRecord.spjUrl = res.spjUrl;

    // 3. Simpan lokal & kurangi stok langsung di UI
    state.loans.unshift(loanRecord);
    saveLoans();

    state.currentNota = loanRecord;
    state.cart = [];
    state.proofImg = '';
    state.proofName = '';
    state.spjFile = '';
    state.spjName = '';
    state.isSubmitting = false;

    toast('✅ Peminjaman tersimpan & Surat Google Docs otomatis dibuat!', 'success');
    switchView('nota');
  } catch (err) {
    console.error(err);
    toast('Terjadi kesalahan jaringan saat mengirim peminjaman.', 'error');
    state.isSubmitting = false;
    render();
  }
}

// ==========================================
// VIEW: NOTA / INVOICE RESMI
// ==========================================
function renderNotaView(container) {
  const loan = state.currentNota;
  if (!loan) {
    switchView('catalog');
    return;
  }

  const itemLines = (loan.items || []).map(i => `• ${i.name} (x${i.qty}) = ${fmt(i.price * i.qty)}/hari`).join('%0A');
  const waText = `Halo Admin PECC Inventory,%0A%0ASaya ingin mengonfirmasi peminjaman alat event:%0A*No. Nota:* %23${loan.id}%0A*Peminjam:* ${encodeURIComponent(loan.borrowerName)} (${encodeURIComponent(loan.borrowerNIM)})%0A*Instansi/Divisi:* ${encodeURIComponent(loan.borrowerOrg)}%0A*Kegiatan:* ${encodeURIComponent(loan.eventName)}%0A*Jadwal:* ${loan.borrowDate} s/d ${loan.returnDate} (${loan.days} Hari)%0A%0A*Rincian Alat:*%0A${itemLines}%0A%0A*Total Biaya:* ${fmt(loan.totalPrice)}%0A*Bukti Pembayaran:* Terlampir di sistem & Google Drive.%0A%0AMohon diverifikasi dan disiapkan alatnya. Terima kasih!`;

  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <!-- SUCCESS BANNER -->
    <div style="background:#dcfce7;border:3px solid var(--black);border-radius:8px;box-shadow:var(--shadow-main);padding:1.5rem;text-align:center;margin-bottom:1.5rem">
      <div style="font-size:3rem;margin-bottom:.4rem">🎉</div>
      <h2 style="font-family:'Space Grotesk',sans-serif;font-size:1.6rem;font-weight:900;text-transform:uppercase;color:#15803d">
        Peminjaman Berhasil Diajukan!
      </h2>
      <p style="font-weight:700;font-size:.95rem;color:#166534">
        Stok alat untuk tanggal acara Anda sudah terkunci di Google Spreadsheet. Silakan konfirmasi ke Admin via WhatsApp di bawah.
      </p>
    </div>

    <!-- WA CONFIRMATION BUTTON -->
    <div class="form-section no-print" style="background:#eff6ff">
      <div class="section-tag" style="background:#22c55e">📱 KONFIRMASI WHATSAPP ADMIN</div>
      <p style="font-size:.88rem;font-weight:700;margin-bottom:.85rem">
        Klik tombol di bawah ini untuk mengirim pesan konfirmasi otomatis ke Admin Davy:
      </p>
      <div style="display:flex;gap:.75rem;flex-wrap:wrap">
        <a
          href="https://wa.me/6288215444940?text=${waText}"
          target="_blank"
          class="btn btn-green"
          style="width:100%;font-size:1rem;padding:.85rem;justify-content:center"
        >
          💬 Konfirmasi ke Admin Davy (0882-1544-4940)
        </a>
      </div>
    </div>

    <!-- GOOGLE DOCS & SPJ ACTIONS -->
    <div class="form-section no-print" style="background:#fefce8">
      <div class="section-tag" style="background:#7c3aed">📝 SURAT RESMI (GOOGLE DOCS) & LAMPIRAN SPJ</div>
      <div style="display:flex;gap:.75rem;flex-wrap:wrap;align-items:center">
        ${loan.docUrl && loan.docUrl.startsWith('http') ? `
          <a href="${loan.docUrl}" target="_blank" class="btn btn-primary" style="flex:1;min-width:200px">
            📝 Buka Surat Resmi (Google Docs)
          </a>
          <a href="${loan.docUrl.replace(/\/edit.*$/, '/export?format=pdf')}" target="_blank" class="btn btn-orange" style="flex:1;min-width:200px">
            📥 Download PDF Surat Resmi
          </a>
        ` : `
          <div style="font-size:.82rem;font-weight:700;color:var(--gray-600);flex:1">
            💡 Surat Google Docs otomatis tersimpan di folder Google Drive PECC & kolom Spreadsheet.
          </div>
        `}
      </div>
      <div style="margin-top:.85rem;padding-top:.85rem;border-top:2px dashed var(--black);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:.5rem">
        ${loan.spjUrl && loan.spjUrl.startsWith('http') ? `
          <span style="font-size:.84rem;font-weight:800;color:#15803d">✅ File SPJ sudah terlampir di Google Drive</span>
          <a href="${loan.spjUrl}" target="_blank" class="btn btn-secondary" style="padding:.4rem .85rem;font-size:.78rem">📂 Lihat File SPJ</a>
        ` : `
          <span style="font-size:.84rem;font-weight:700;color:var(--gray-600)">📑 Perlu melampirkan / menyusulkan file SPJ?</span>
          <button class="btn btn-yellow" style="padding:.45rem .9rem;font-size:.8rem" onclick="triggerSpjUploadForLoan('${loan.id}')">📤 Upload File SPJ Sekarang</button>
        `}
      </div>
    </div>

    <!-- ACTION BUTTONS -->
    <div style="display:flex;justify-content:center;gap:.75rem;flex-wrap:wrap;margin-bottom:1.5rem" class="no-print">
      <button class="btn btn-primary" onclick="window.print()">
        📄 Cetak / Print Nota
      </button>
      <button class="btn btn-yellow" onclick="switchView('calendar')">
        📅 Lihat di Kalender Jadwal
      </button>
      <button class="btn btn-secondary" onclick="switchView('catalog')">
        🏪 Kembali ke Katalog
      </button>
    </div>

    <!-- NOTA PAPER RECEIPT -->
    <div class="nota-paper">
      <div class="nota-header">
        <div style="display:flex;justify-content:center;align-items:center;gap:.75rem;margin-bottom:.5rem">
          <img src="pecc_logo.jpg" style="width:36px;height:36px;border:2px solid var(--black);border-radius:4px" alt="PECC"/>
          <img src="images/polines_logo.jpg" style="width:36px;height:36px;border:2px solid var(--black);border-radius:4px" alt="Polines"/>
        </div>
        <h2 style="font-family:'Space Grotesk',sans-serif;font-size:1.45rem;font-weight:900;text-transform:uppercase">
          PECC INVENTORY
        </h2>
        <p style="font-weight:800;font-size:.85rem;color:var(--gray-600)">BUKTI RESERVASI PEMINJAMAN ALAT</p>
        <div class="nota-id-badge">#${loan.id}</div>
        <div style="margin-top:.4rem">
          <span class="badge-pill yellow">STATUS: TERKUNCI / TERCATAT DI SPREADSHEET</span>
        </div>
      </div>

      <div class="nota-row"><span class="label">Nama Peminjam:</span><span class="val">${loan.borrowerName}</span></div>
      <div class="nota-row"><span class="label">NIM / NIK:</span><span class="val">${loan.borrowerNIM}</span></div>
      <div class="nota-row"><span class="label">Jurusan / Organisasi:</span><span class="val">${loan.borrowerOrg}</span></div>
      <div class="nota-row"><span class="label">No. WhatsApp:</span><span class="val">${loan.borrowerPhone}</span></div>
      <div class="nota-row"><span class="label">Nama Kegiatan:</span><span class="val">${loan.eventName}</span></div>
      <div class="nota-row"><span class="label">Tanggal Pinjam:</span><span class="val">${fmtDate(loan.borrowDate)}</span></div>
      <div class="nota-row"><span class="label">Tanggal Kembali:</span><span class="val">${fmtDate(loan.returnDate)}</span></div>
      <div class="nota-row"><span class="label">Durasi Peminjaman:</span><span class="val">${loan.days} Hari</span></div>

      <div class="nota-items-summary">
        <div style="font-family:'Space Grotesk',sans-serif;font-size:.82rem;font-weight:900;text-transform:uppercase;margin-bottom:.5rem">
          Rincian Peralatan:
        </div>
        ${(loan.items || []).map(i => `
          <div style="display:flex;justify-content:space-between;padding:.3rem 0;font-size:.85rem;border-bottom:1px solid var(--gray-200)">
            <span style="font-weight:800">${i.name} (x${i.qty} unit)</span>
            <span style="font-weight:900">${fmt(i.price * i.qty)}/hr × ${loan.days}hr = ${fmt(i.price * i.qty * loan.days)}</span>
          </div>
        `).join('')}
      </div>

      <div class="nota-total-box">
        <span class="total-title">Total Biaya Sewa:</span>
        <span class="total-val">${fmt(loan.totalPrice)}</span>
      </div>

      <div style="margin-top:1.5rem;text-align:center;font-size:.78rem;font-weight:700;color:var(--gray-600);line-height:1.6">
        Syarat & Ketentuan:<br/>
        1. Harap menunjukkan nota ini dan KTM asli saat pengambilan alat di sekretariat PECC.<br/>
        2. Keterlambatan pengembalian tanpa konfirmasi dikenakan denda sesuai tarif harian.<br/>
        3. Peminjam bertanggung jawab penuh atas keutuhan dan kebersihan peralatan.<br/>
        <br/>
        Dicetak pada: ${new Date().toLocaleString('id-ID')}
      </div>
    </div>
  `;
  container.appendChild(wrap);
}

// ==========================================
// VIEW: ADMIN PANEL (FULL CRUD STOK KE SPREADSHEET)
// ==========================================
function renderAdminView(container) {
  if (!state.adminLoggedIn) {
    const card = document.createElement('div');
    card.className = 'form-header-card';
    card.style.maxWidth = '460px';
    card.style.margin = '2rem auto';
    card.innerHTML = `
      <div class="header-top-tag">PANEL ADMINISTRATOR</div>
      <div class="header-logos">
        <div class="header-logo-box"><img src="pecc_logo.jpg" alt="PECC"/></div>
      </div>
      <h2 style="font-family:'Space Grotesk',sans-serif;font-size:1.5rem;font-weight:900;text-transform:uppercase;margin-bottom:.5rem">
        Login Admin PECC
      </h2>
      <p style="font-size:.85rem;font-weight:700;color:var(--gray-600);margin-bottom:1.5rem">
        Masuk untuk CRUD stok asli alat, kelola jadwal peminjaman & sinkronisasi Spreadsheet.
      </p>

      <div class="form-group" style="text-align:left">
        <label class="form-label">Username</label>
        <input type="text" class="form-input" id="adm-user" placeholder="admin" onkeydown="if(event.key==='Enter')doAdminLogin()"/>
      </div>
      <div class="form-group" style="text-align:left">
        <label class="form-label">Password</label>
        <input type="password" class="form-input" id="adm-pass" placeholder="••••••••" onkeydown="if(event.key==='Enter')doAdminLogin()"/>
      </div>

      <button class="btn btn-primary btn-full" style="margin-top:1rem" onclick="doAdminLogin()">
        Masuk Dashboard Admin →
      </button>
      <div style="margin-top:.75rem;font-size:.8rem;font-weight:700;color:var(--gray-600)">
        Default: <code>admin</code> / <code>admin123</code>
      </div>
    `;
    container.appendChild(card);
    return;
  }

  const activeLoans = state.loans.filter(l => l.status === 'active');
  const doneLoans = state.loans.filter(l => l.status === 'returned');
  const totalUnits = state.items.reduce((s, i) => s + Number(i.stock || 0), 0);

  const adminWrap = document.createElement('div');
  adminWrap.innerHTML = `
    <!-- Top Header -->
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:1rem;margin-bottom:1.5rem">
      <div>
        <h2 style="font-family:'Space Grotesk',sans-serif;font-size:1.8rem;font-weight:900;text-transform:uppercase">
          📊 Dashboard Admin PECC
        </h2>
        <p style="font-weight:700;color:var(--gray-600)">CRUD stok asli peralatan & validasi transaksi (langsung tersimpan ke Google Spreadsheet).</p>
      </div>
      <div style="display:flex;gap:.5rem;flex-wrap:wrap">
        <button class="btn btn-yellow" onclick="syncWithGoogleSheets(false)">🔄 Sync Spreadsheet</button>
        <button class="btn btn-secondary" onclick="exportLoansCSV()">📥 Export Excel</button>
        <button class="btn btn-danger" onclick="adminLogout()">Keluar</button>
      </div>
    </div>

    <!-- Stats Cards -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(180px, 1fr));gap:1rem;margin-bottom:2rem">
      <div style="background:var(--white);border:3px solid var(--black);border-radius:8px;padding:1.25rem;box-shadow:var(--shadow-sm)">
        <div style="font-size:.78rem;font-weight:800;text-transform:uppercase;color:var(--gray-600)">Total Jenis Alat</div>
        <div style="font-family:'Space Grotesk',sans-serif;font-size:1.8rem;font-weight:900">${state.items.length} Macam</div>
      </div>
      <div style="background:var(--white);border:3px solid var(--black);border-radius:8px;padding:1.25rem;box-shadow:var(--shadow-sm)">
        <div style="font-size:.78rem;font-weight:800;text-transform:uppercase;color:var(--gray-600)">Total Stok Fisik</div>
        <div style="font-family:'Space Grotesk',sans-serif;font-size:1.8rem;font-weight:900;color:var(--pecc-blue)">${totalUnits} Unit</div>
      </div>
      <div style="background:var(--white);border:3px solid var(--black);border-radius:8px;padding:1.25rem;box-shadow:var(--shadow-sm)">
        <div style="font-size:.78rem;font-weight:800;text-transform:uppercase;color:var(--gray-600)">Sedang Dipinjam</div>
        <div style="font-family:'Space Grotesk',sans-serif;font-size:1.8rem;font-weight:900;color:var(--shopee-orange)">${activeLoans.length} Transaksi</div>
      </div>
      <div style="background:var(--white);border:3px solid var(--black);border-radius:8px;padding:1.25rem;box-shadow:var(--shadow-sm)">
        <div style="font-size:.78rem;font-weight:800;text-transform:uppercase;color:var(--gray-600)">Sudah Kembali</div>
        <div style="font-family:'Space Grotesk',sans-serif;font-size:1.8rem;font-weight:900;color:#15803d">${doneLoans.length} Transaksi</div>
      </div>
    </div>

    <!-- ITEMS CRUD MANAGEMENT TABLE (UTAMA) -->
    <div class="form-section">
      <div class="section-tag" style="background:var(--shopee-orange)">📦 CRUD STOK ASLI PERALATAN (${state.items.length})</div>
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:.75rem;margin-bottom:1rem">
        <p style="font-size:.84rem;font-weight:700;color:var(--gray-600)">
          Ubah stok asli langsung pakai tombol <strong>− / +</strong> atau klik <strong>Edit</strong>. Perubahan otomatis tersimpan ke sheet <code>Inventaris_Alat</code> di Google Spreadsheet!
        </p>
        <button class="btn btn-primary" onclick="openItemEditModal()">➕ Tambah Alat Baru</button>
      </div>
      <div style="overflow-x:auto">
        <table class="cart-items-table">
          <thead>
            <tr>
              <th>Foto</th>
              <th>Nama Alat</th>
              <th>Tarif/Hari</th>
              <th>Stok Fisik Asli</th>
              <th>Dipinjam Hari Ini</th>
              <th>Status</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            ${state.items.map(it => {
              const bookedToday = getBookedQtyOnRange(it.id, getTodayStr(), getTodayStr());
              return `
                <tr>
                  <td>
                    <img src="${it.image || 'pecc_logo.jpg'}" style="width:44px;height:44px;border:2px solid var(--black);border-radius:4px;object-fit:contain" onerror="this.src='pecc_logo.jpg'"/>
                  </td>
                  <td>
                    <strong>${it.name}</strong><br/>
                    <span class="badge-pill yellow" style="font-size:.66rem;padding:.1rem .45rem">${it.categoryLabel || it.category}</span>
                  </td>
                  <td style="font-weight:900">${fmt(it.price)}/hr</td>
                  <td>
                    <div class="qty-stepper">
                      <button class="qty-btn" onclick="quickAdjustStock('${it.id}', -1)" title="Kurangi stok asli">−</button>
                      <span class="qty-val">${it.stock}</span>
                      <button class="qty-btn" onclick="quickAdjustStock('${it.id}', 1)" title="Tambah stok asli">+</button>
                    </div>
                  </td>
                  <td style="font-weight:800;color:${bookedToday > 0 ? 'var(--shopee-orange)' : 'var(--gray-600)'}">
                    ${bookedToday} Unit
                  </td>
                  <td>
                    <button
                      class="badge-pill ${it.available ? 'green' : 'red'}"
                      style="cursor:pointer"
                      onclick="toggleItemAvailability('${it.id}')"
                      title="Klik untuk aktif/nonaktifkan alat"
                    >
                      ${it.available ? '🟢 Aktif' : '⛔ Nonaktif'}
                    </button>
                  </td>
                  <td>
                    <div style="display:flex;gap:.35rem">
                      <button class="btn btn-secondary" style="padding:.3rem .6rem;font-size:.75rem" onclick="openItemEditModal('${it.id}')">✏️ Edit</button>
                      <button class="btn btn-danger" style="padding:.3rem .6rem;font-size:.75rem" onclick="deleteItem('${it.id}')">🗑️</button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <!-- LOANS TABLE -->
    <div class="form-section">
      <div class="section-tag">📋 DATA TRANSAKSI PEMINJAMAN (${state.loans.length})</div>
      <div style="overflow-x:auto">
        <table class="cart-items-table">
          <thead>
            <tr>
              <th>ID Nota</th>
              <th>Peminjam</th>
              <th>Alat Dipinjam</th>
              <th>Jadwal</th>
              <th>Total</th>
              <th>Status</th>
              <th>Dokumen (Bukti / Docs / SPJ)</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            ${state.loans.length === 0 ? `
              <tr><td colspan="8" style="text-align:center;padding:2rem;color:var(--gray-600);font-weight:700">Belum ada data peminjaman di Spreadsheet.</td></tr>
            ` : state.loans.map(l => `
              <tr>
                <td style="font-family:monospace;font-weight:900">#${l.id}</td>
                <td>
                  <strong>${l.borrowerName}</strong><br/>
                  <small style="color:var(--gray-600)">${l.borrowerOrg || '-'} • ${l.borrowerPhone}</small>
                </td>
                <td>
                  ${Array.isArray(l.items) && l.items.length ? l.items.map(it => `<div>• ${it.name} (x${it.qty})</div>`).join('') : (l.itemsSummary || '-')}
                </td>
                <td>
                  ${fmtDate(l.borrowDate)} s/d ${fmtDate(l.returnDate)}<br/>
                  <small style="color:var(--pecc-blue);font-weight:800">(${l.days} Hari)</small>
                </td>
                <td style="font-weight:900">${fmt(l.totalPrice)}</td>
                <td>
                  <span class="badge-pill ${l.status === 'active' ? 'yellow' : (l.status === 'returned' ? 'green' : 'red')}">
                    ${l.status === 'active' ? '🔄 Dipinjam' : (l.status === 'returned' ? '✅ Kembali' : '❌ Batal')}
                  </span>
                </td>
                <td>
                  <div style="display:flex;gap:.25rem;flex-wrap:wrap">
                    ${l.proofUrl && l.proofUrl.startsWith('http') ? `
                      <a href="${l.proofUrl}" target="_blank" class="btn btn-secondary" style="padding:.25rem .45rem;font-size:.7rem" title="Bukti Bayar">💳 Bukti</a>
                    ` : (l.proof && l.proof.startsWith('data:') ? `
                      <button class="btn btn-secondary" style="padding:.25rem .45rem;font-size:.7rem" onclick="zoomQris('${l.proof}')">🖼️ Bukti</button>
                    ` : '')}
                    ${l.docUrl && l.docUrl.startsWith('http') ? `
                      <a href="${l.docUrl}" target="_blank" class="btn btn-primary" style="padding:.25rem .45rem;font-size:.7rem" title="Surat Google Docs">📝 Docs</a>
                    ` : ''}
                    ${l.spjUrl && l.spjUrl.startsWith('http') ? `
                      <a href="${l.spjUrl}" target="_blank" class="btn btn-green" style="padding:.25rem .45rem;font-size:.7rem" title="Lihat File SPJ">📑 SPJ</a>
                    ` : `
                      <button class="btn btn-yellow" style="padding:.25rem .45rem;font-size:.7rem" onclick="triggerSpjUploadForLoan('${l.id}')" title="Upload SPJ susulan">📤 +SPJ</button>
                    `}
                  </div>
                </td>
                <td>
                  <div style="display:flex;gap:.3rem;flex-wrap:wrap">
                    ${l.status === 'active' ? `
                      <button class="btn btn-green" style="padding:.3rem .55rem;font-size:.72rem" onclick="markLoanReturned('${l.id}')" title="Tandai Sudah Kembali">✅ Kembali</button>
                      <button class="btn btn-secondary" style="padding:.3rem .55rem;font-size:.72rem" onclick="cancelLoan('${l.id}')" title="Batalkan Peminjaman">❌ Batal</button>
                    ` : ''}
                    <button class="btn btn-secondary" style="padding:.3rem .55rem;font-size:.72rem" onclick="previewNotaById('${l.id}')">🧾</button>
                    <button class="btn btn-danger" style="padding:.3rem .55rem;font-size:.72rem" onclick="deleteLoan('${l.id}')" title="Hapus Transaksi">🗑️</button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <!-- GOOGLE SPREADSHEET CONFIG -->
    <div class="form-section" style="background:#eff6ff;border-color:var(--pecc-blue)">
      <div class="section-tag" style="background:var(--pecc-blue)">🔗 KONFIGURASI GOOGLE SPREADSHEET & DRIVE</div>
      <div style="display:flex;gap:.75rem;align-items:flex-end;flex-wrap:wrap">
        <div style="flex:1;min-width:260px">
          <label class="form-label">Google Apps Script Web App URL</label>
          <input
            type="url"
            class="form-input"
            id="cfg-sheets-url"
            value="${state.appsScriptUrl}"
            placeholder="https://script.google.com/macros/s/AKfycb.../exec"
          />
        </div>
        <button class="btn btn-primary" onclick="saveSheetsUrl()">💾 Simpan URL</button>
        <button class="btn btn-secondary" onclick="openSheetsGuideModal()">📖 Panduan Update Code.gs</button>
      </div>
    </div>
  `;
  container.appendChild(adminWrap);
}

// CRUD Stok Cepat (- / +)
async function quickAdjustStock(id, delta) {
  const item = state.items.find(i => i.id === id);
  if (!item) return;
  const newStock = Math.max(0, Number(item.stock) + delta);
  if (newStock === item.stock) return;
  item.stock = newStock;
  saveItems();
  render();

  const res = await postToGoogleSheets({ action: 'saveItem', item });
  if (res && res.status === 'error') {
    toast('Gagal update stok di Spreadsheet: ' + res.message, 'error');
  } else {
    toast(`✅ Stok "${item.name}" diubah jadi ${newStock} unit di Spreadsheet!`, 'success');
  }
}

async function toggleItemAvailability(id) {
  const item = state.items.find(i => i.id === id);
  if (!item) return;
  item.available = !item.available;
  saveItems();
  render();

  await postToGoogleSheets({ action: 'saveItem', item });
  toast(`Status "${item.name}" diubah jadi ${item.available ? 'Aktif' : 'Nonaktif'}!`, 'success');
}

function saveSheetsUrl() {
  const urlInp = document.getElementById('cfg-sheets-url');
  if (!urlInp) return;
  const val = urlInp.value.trim();
  state.appsScriptUrl = val;
  localStorage.setItem('pecc_event_apps_script_url', val);
  toast('URL Google Spreadsheet berhasil disimpan!', 'success');
  if (val) syncWithGoogleSheets(false);
}

function openSheetsGuideModal() {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };
  overlay.innerHTML = `
    <div class="modal-container large">
      <div class="modal-header">
        <h3>📖 Panduan Update Code.gs v2.0 (Anti-Tabrakan & CRUD Stok)</h3>
        <button class="modal-close-btn" onclick="this.closest('.modal-overlay').remove()">✕</button>
      </div>
      <div class="modal-body" style="line-height:1.7;font-size:.88rem">
        <ol style="padding-left:1.25rem;font-weight:700;color:var(--gray-600);margin-bottom:1rem">
          <li>Buka Google Spreadsheet Anda &rarr; klik <strong>Ekstensi (Extensions)</strong> &rarr; <strong>Apps Script</strong>.</li>
          <li>Hapus isi lama di <code>Kode.gs</code>, lalu salin seluruh isi file <code>Code.gs</code> terbaru dari folder proyek.</li>
          <li>Klik tombol <strong>Simpan (Ctrl+S)</strong>.</li>
          <li>Klik <strong>Terapkan (Deploy)</strong> &rarr; <strong>Kelola penerapan (Manage deployments)</strong>.</li>
          <li>Klik ikon pensil <strong>(Edit)</strong> di kanan atas deployment lama Anda.</li>
          <li>Di bagian <strong>Versi (Version)</strong>, pilih <strong>Versi baru (New version)</strong> &rarr; klik <strong>Terapkan (Deploy)</strong>.</li>
        </ol>
        <div style="background:#dcfce7;padding:.85rem;border-radius:6px;border:2px dashed #15803d;font-weight:800;color:#15803d">
          ✅ URL Web App tetap SAMA! Sekarang CRUD stok, pembatalan, dan validasi anti-tabrakan langsung aktif di Spreadsheet Anda.
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-primary" onclick="this.closest('.modal-overlay').remove()">Mengerti, Tutup</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
}

function doAdminLogin() {
  const u = document.getElementById('adm-user')?.value.trim();
  const p = document.getElementById('adm-pass')?.value;
  if (u === 'admin' && p === 'admin123') {
    state.adminLoggedIn = true;
    toast('Berhasil masuk sebagai Admin!', 'success');
    render();
  } else {
    toast('Username atau password salah! (admin / admin123)', 'error');
  }
}

function adminLogout() {
  state.adminLoggedIn = false;
  toast('Keluar dari mode admin.', 'info');
  switchView('catalog');
}

async function markLoanReturned(id) {
  const loan = state.loans.find(l => l.id === id);
  if (!loan) return;
  loan.status = 'returned';
  saveLoans();
  render();

  await postToGoogleSheets({ action: 'markReturned', loanId: id });
  toast(`✅ #${id} ditandai Sudah Kembali. Stok otomatis pulih!`, 'success');
}

async function cancelLoan(id) {
  if (!confirm(`Batalkan peminjaman #${id}? Stok pada tanggal tersebut akan langsung pulih.`)) return;
  const loan = state.loans.find(l => l.id === id);
  if (!loan) return;
  loan.status = 'cancelled';
  saveLoans();
  render();

  await postToGoogleSheets({ action: 'cancelLoan', loanId: id });
  toast(`❌ #${id} dibatalkan & stok otomatis pulih di Spreadsheet!`, 'info');
}

async function deleteLoan(id) {
  if (!confirm(`Hapus permanen transaksi #${id} dari Spreadsheet?`)) return;
  state.loans = state.loans.filter(l => l.id !== id);
  saveLoans();
  render();

  await postToGoogleSheets({ action: 'deleteLoan', loanId: id });
  toast(`🗑️ Transaksi #${id} dihapus dari Spreadsheet!`, 'info');
}

function previewNotaById(id) {
  const loan = state.loans.find(l => l.id === id);
  if (!loan) return;
  state.currentNota = loan;
  switchView('nota');
}

function triggerSpjUploadForLoan(loanId) {
  const loan = state.loans.find(l => l.id === loanId) || (state.currentNota && state.currentNota.id === loanId ? state.currentNota : null);
  if (!loan) return;

  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.pdf,.doc,.docx,image/*';
  inp.onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast('Ukuran file SPJ maksimal 5MB!', 'error');
      return;
    }
    toast('⏳ Mengunggah file SPJ ke Google Drive...', 'info');
    const reader = new FileReader();
    reader.onload = async ev => {
      const res = await postToGoogleSheets({
        action: 'uploadSpj',
        loanId: loan.id,
        spjFile: ev.target.result,
        spjName: file.name,
        borrowerName: loan.borrowerName
      });
      if (res && res.status === 'error') {
        toast('Gagal upload SPJ: ' + res.message, 'error');
      } else {
        if (res && res.spjUrl) loan.spjUrl = res.spjUrl;
        saveLoans();
        toast('✅ File SPJ berhasil diunggah & tercatat di Spreadsheet!', 'success');
        render();
      }
    };
    reader.readAsDataURL(file);
  };
  inp.click();
}

function exportLoansCSV() {
  if (!state.loans.length) {
    toast('Belum ada data peminjaman!', 'error');
    return;
  }
  const headers = ['ID Nota', 'Peminjam', 'NIM', 'Organisasi', 'No WA', 'Acara', 'Tgl Pinjam', 'Tgl Kembali', 'Durasi', 'Total Biaya', 'Status'];
  const rows = state.loans.map(l => [
    l.id, l.borrowerName, l.borrowerNIM, l.borrowerOrg, l.borrowerPhone,
    l.eventName, l.borrowDate, l.returnDate, l.days + ' Hari', l.totalPrice,
    l.status === 'active' ? 'Dipinjam' : (l.status === 'returned' ? 'Dikembalikan' : 'Dibatalkan')
  ]);
  const csv = '\uFEFF' + [headers, ...rows].map(r => r.map(c => `"${String(c || '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `peminjaman-pecc-${getTodayStr()}.csv`;
  a.click();
  toast('Data berhasil diexport ke CSV / Excel!', 'success');
}

function openItemEditModal(id) {
  const item = id ? state.items.find(i => i.id === id) : null;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'item-edit-modal';

  const imgOptions = PRESET_IMAGES.map(p =>
    `<option value="${p.path}" ${item && item.image === p.path ? 'selected' : ''}>${p.label}</option>`
  ).join('');

  overlay.innerHTML = `
    <div class="modal-container">
      <div class="modal-header">
        <h3>${item ? '✏️ Edit Peralatan & Stok Asli' : '➕ Tambah Peralatan Baru'}</h3>
        <button class="modal-close-btn" onclick="this.closest('.modal-overlay').remove()">✕</button>
      </div>
      <div class="modal-body">
        <div class="form-group">
          <label class="form-label">Nama Alat <span class="req">*</span></label>
          <input type="text" class="form-input" id="edit-name" value="${item ? item.name : ''}" placeholder="Contoh: Proyektor Epson"/>
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label class="form-label">Kategori</label>
            <select class="form-select" id="edit-cat">
              <option value="sound" ${item && item.category === 'sound' ? 'selected' : ''}>Sound & Audio</option>
              <option value="tech" ${item && item.category === 'tech' ? 'selected' : ''}>Visual & Tech</option>
              <option value="atribut" ${item && item.category === 'atribut' ? 'selected' : ''}>Atribut Acara</option>
              <option value="dekorasi" ${item && item.category === 'dekorasi' ? 'selected' : ''}>Dekorasi Meja</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Badge Tag</label>
            <input type="text" class="form-input" id="edit-tag" value="${item ? item.tag || '' : 'BARU'}" placeholder="Contoh: TERLARIS"/>
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label class="form-label">Tarif Sewa/Hari (Rp) <span class="req">*</span></label>
            <input type="number" class="form-input" id="edit-price" value="${item ? item.price : 10000}" min="0"/>
          </div>
          <div class="form-group">
            <label class="form-label">Stok Fisik Asli (Unit) <span class="req">*</span></label>
            <input type="number" class="form-input" id="edit-stock" value="${item ? item.stock : 1}" min="0"/>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Gambar Alat</label>
          <select class="form-select" id="edit-image">
            ${imgOptions}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Deskripsi Alat</label>
          <textarea class="form-input" id="edit-desc" rows="3">${item ? item.desc || '' : ''}</textarea>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" onclick="this.closest('.modal-overlay').remove()">Batal</button>
        <button class="btn btn-primary" onclick="saveItemData('${id || ''}')">💾 Simpan ke Spreadsheet</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
}

async function saveItemData(id) {
  const name = document.getElementById('edit-name')?.value.trim();
  const cat = document.getElementById('edit-cat')?.value || 'sound';
  const tag = document.getElementById('edit-tag')?.value.trim();
  const price = parseInt(document.getElementById('edit-price')?.value, 10) || 0;
  const stock = Math.max(0, parseInt(document.getElementById('edit-stock')?.value, 10) || 0);
  const image = document.getElementById('edit-image')?.value || 'pecc_logo.jpg';
  const desc = document.getElementById('edit-desc')?.value.trim();

  if (!name || price < 0) {
    toast('Nama dan tarif alat harus diisi dengan benar!', 'error');
    return;
  }

  let savedObj;
  if (id) {
    const item = state.items.find(i => i.id === id);
    if (item) {
      item.name = name;
      item.category = cat;
      item.categoryLabel = getCategoryLabel(cat);
      item.tag = tag;
      item.price = price;
      item.stock = stock;
      item.image = image;
      item.desc = desc;
      savedObj = item;
    }
  } else {
    savedObj = {
      id: 'itm-' + Date.now().toString(36),
      name,
      category: cat,
      categoryLabel: getCategoryLabel(cat),
      tag,
      tagColor: 'yellow',
      price,
      stock,
      desc,
      available: true,
      image
    };
    state.items.push(savedObj);
  }

  saveItems();
  document.getElementById('item-edit-modal')?.remove();
  render();

  const res = await postToGoogleSheets({ action: 'saveItem', item: savedObj });
  if (res && res.status === 'error') {
    toast('Tersimpan lokal, tapi gagal ke Spreadsheet: ' + res.message, 'error');
  } else {
    toast(`✅ "${name}" (Stok: ${stock}) tersimpan di Google Spreadsheet!`, 'success');
  }
}

async function deleteItem(id) {
  const item = state.items.find(i => i.id === id);
  if (!confirm(`Yakin ingin menghapus "${item ? item.name : id}" dari inventaris & Spreadsheet?`)) return;
  state.items = state.items.filter(i => i.id !== id);
  saveItems();
  render();

  await postToGoogleSheets({ action: 'deleteItem', itemId: id });
  toast('🗑️ Alat berhasil dihapus dari Spreadsheet!', 'info');
}

// ==========================================
// INITIALIZATION
// ==========================================
let _initialized = false;
function bootApp() {
  if (_initialized) return;
  _initialized = true;
  initData();
  render();
}

document.addEventListener('DOMContentLoaded', bootApp);
if (document.readyState === 'interactive' || document.readyState === 'complete') {
  bootApp();
}
