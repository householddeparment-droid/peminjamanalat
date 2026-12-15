/**
 * =========================================================================
 * PECC EVENT RENTALS - BACKEND GOOGLE APPS SCRIPT (v2.1)
 * Google Spreadsheet + Google Drive + Auto-Generate Google Docs + Upload SPJ
 * =========================================================================
 *
 * FITUR v2.1:
 * 1. CRUD Master Alat & Stok Asli langsung di Sheet "Inventaris_Alat"
 * 2. Anti-Tabrakan (LockService + Validasi Stok per Tanggal di Server)
 * 3. Auto-Generate Google Docs Resmi ("Surat / Berita Acara Peminjaman Alat")
 *    otomatis tersimpan ke folder Google Drive & linknya masuk ke Spreadsheet
 * 4. Upload SPJ / Surat Peminjaman (opsional saat checkout maupun susulan)
 *
 * CARA UPDATE DEPLOYMENT (PENTING agar izin Google Docs & fitur v2.1 aktif):
 * 1. Tempel seluruh kode ini ke Apps Script di Spreadsheet Anda (timpa yang lama).
 * 2. Klik "Simpan" (Ctrl+S).
 * 3. Klik "Terapkan" (Deploy) -> "Kelola penerapan" (Manage deployments).
 * 4. Klik ikon pensil (Edit) pada deployment aktif Anda.
 * 5. Di bagian "Versi" (Version), pilih "Versi baru" (New version).
 * 6. Klik "Terapkan" (Deploy) & setujui izin akses Google Docs jika diminta.
 *    (URL Web App tetap SAMA!)
 * =========================================================================
 */

// === KONFIGURASI ID SPREADSHEET & DRIVE ===
var SPREADSHEET_ID = '1JS-zfKPYcU1jqz9w3qk0c31C1_BtmS_ZiwHTipphMRw'; // Spreadsheet Data Peminjaman Alat PECC
var DRIVE_FOLDER_ID = '1fDfHBVySZoH8TdJT6u4uf7-6sgvpzRIL'; // Folder Google Drive Bukti Bayar, Surat Docs & SPJ PECC

// Default 9 alat awal (hanya dipakai jika sheet Inventaris_Alat masih kosong)
function getDefaultItemsRows() {
  return [
    ['itm-speaker', 'Speaker Aktif Polytron Bluetooth', 'sound', 'Sound & Audio', 30000, 1, 'images/speaker.jpg', 'Speaker aktif Polytron sepasang (Bluetooth, USB, AUX). Suara jernih & bertenaga, cocok untuk seminar & event indoor/outdoor.', '🔥 TERLARIS', 'orange', 'TRUE'],
    ['itm-mic', 'Microphone Wireless Set (Isi 2 Mic)', 'sound', 'Sound & Audio', 20000, 1, 'images/mic.jpg', '1 set isi 2 unit mic wireless handheld + receiver UHF anti-storing frekuensi stabil jangkauan 30 meter.', '1 SET (2 MIC)', 'yellow', 'TRUE'],
    ['itm-bendera-polines', 'Bendera Polines Resmi', 'atribut', 'Atribut Acara', 2000, 1, 'images/bendera_polines.jpg', 'Bendera institusi Politeknik Negeri Semarang kain satin premium dengan lambang resmi Polines.', 'WAJIB RESMI', 'yellow', 'TRUE'],
    ['itm-bendera-mp', 'Bendera Merah Putih', 'atribut', 'Atribut Acara', 2000, 1, 'images/bendera_mp.jpg', 'Bendera Merah Putih standar upacara resmi & panggung acara kampus.', 'STANDARD', 'yellow', 'TRUE'],
    ['itm-taplak', 'Taplak Meja Artificial Elegan', 'dekorasi', 'Dekorasi Meja', 2000, 5, 'images/taplak.jpg', 'Taplak meja motif ornamen hijau floral/batik estetik untuk meja narasumber, juri, atau registrasi.', 'ESTETIK', 'yellow', 'TRUE'],
    ['itm-greenscreen', 'Green Screen Mini Backdrop', 'tech', 'Visual & Tech', 5000, 1, 'images/greenscreen.jpg', 'Background kain green screen polos chroma key untuk live streaming, webinar hybrid, atau video shooting.', 'LIVE STREAM', 'yellow', 'TRUE'],
    ['itm-akrilik', 'Akrilik Nama Meja (Stand Name)', 'dekorasi', 'Dekorasi Meja', 4000, 4, 'images/akrilik.jpg', 'Stand akrilik segitiga bening tebal untuk nama pemateri, juri, meja VIP, atau nomor peserta.', 'VIP MEJA', 'yellow', 'TRUE'],
    ['itm-webcam', 'Web Cam HD 1080p USB', 'tech', 'Visual & Tech', 10000, 1, 'images/webcam.jpg', 'Webcam Full HD 1080p plug & play USB, autofocus dan mic internal jernih untuk hybrid meeting & Zoom.', 'HIGH QUALITY', 'orange', 'TRUE'],
    ['itm-vas', 'Vas Bunga Artificial Meja', 'dekorasi', 'Dekorasi Meja', 2000, 2, 'images/vas_bunga.jpg', 'Vas keramik putih berisi bunga artificial elegan untuk meja narasumber & MC acara.', 'DEKORASI', 'yellow', 'TRUE']
  ];
}

function getSpreadsheet() {
  if (SPREADSHEET_ID && SPREADSHEET_ID.trim() !== '') {
    return SpreadsheetApp.openById(SPREADSHEET_ID);
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

function getTargetFolder() {
  if (DRIVE_FOLDER_ID && DRIVE_FOLDER_ID.trim() !== '') {
    try {
      return DriveApp.getFolderById(DRIVE_FOLDER_ID);
    } catch (e) {
      return DriveApp.getRootFolder();
    }
  }
  return DriveApp.getRootFolder();
}

// Inisialisasi Sheet Peminjaman (17 Kolom: termasuk Items JSON, Link Surat Docs, Link SPJ)
function getLoanSheet() {
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName('Peminjaman');
  if (!sheet) {
    sheet = ss.insertSheet('Peminjaman');
  }
  var headers = [
    'Timestamp', 'ID Nota', 'Nama Peminjam', 'NIM', 'Jurusan/Organisasi',
    'No WhatsApp', 'Nama Acara', 'Tanggal Pinjam', 'Tanggal Kembali',
    'Durasi (Hari)', 'Daftar Alat', 'Total Biaya (Rp)', 'Status',
    'Link Bukti Bayar', 'Items JSON', 'Link Surat (Docs)', 'Link SPJ'
  ];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#1d4ed8').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  } else {
    // Pastikan kolom 15, 16, 17 ada untuk sheet lama
    var extraCols = [
      { col: 15, title: 'Items JSON' },
      { col: 16, title: 'Link Surat (Docs)' },
      { col: 17, title: 'Link SPJ' }
    ];
    for (var c = 0; c < extraCols.length; c++) {
      if (!sheet.getRange(1, extraCols[c].col).getValue()) {
        sheet.getRange(1, extraCols[c].col)
          .setValue(extraCols[c].title)
          .setFontWeight('bold').setBackground('#1d4ed8').setFontColor('#ffffff');
      }
    }
  }
  return sheet;
}

// Inisialisasi Sheet Inventaris_Alat (Single Source of Truth untuk Stok Asli)
function getItemSheet() {
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName('Inventaris_Alat');
  if (!sheet) {
    sheet = ss.insertSheet('Inventaris_Alat');
  }
  var headers = [
    'ID Alat', 'Nama Alat', 'Kategori', 'Label Kategori', 'Tarif/Hari (Rp)',
    'Total Stok', 'Gambar', 'Deskripsi', 'Tag', 'Warna Tag', 'Tersedia'
  ];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#ff5722').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    var defaults = getDefaultItemsRows();
    for (var i = 0; i < defaults.length; i++) {
      sheet.appendRow(defaults[i]);
    }
  }
  return sheet;
}

function readAllItems() {
  var itemSheet = getItemSheet();
  var itemData = itemSheet.getDataRange().getValues();
  var items = [];
  var isLegacyFormat = (itemData.length > 0 && String(itemData[0][3] || '').indexOf('Tarif') !== -1);

  for (var j = 1; j < itemData.length; j++) {
    var r = itemData[j];
    if (!r || !r[0]) continue;
    if (isLegacyFormat) {
      items.push({
        id: String(r[0]),
        name: String(r[1] || ''),
        category: String(r[2] || 'sound'),
        categoryLabel: getCategoryLabel(String(r[2] || 'sound')),
        price: Number(r[3]) || 0,
        stock: Math.max(0, Number(r[4]) || 0),
        image: '',
        desc: String(r[5] || ''),
        tag: '',
        tagColor: 'yellow',
        available: true
      });
    } else {
      var availStr = String(r[10] === '' || r[10] === undefined ? 'TRUE' : r[10]).toUpperCase();
      items.push({
        id: String(r[0]),
        name: String(r[1] || ''),
        category: String(r[2] || 'sound'),
        categoryLabel: String(r[3] || getCategoryLabel(String(r[2] || 'sound'))),
        price: Number(r[4]) || 0,
        stock: Math.max(0, Number(r[5]) || 0),
        image: String(r[6] || ''),
        desc: String(r[7] || ''),
        tag: String(r[8] || ''),
        tagColor: String(r[9] || 'yellow'),
        available: availStr !== 'FALSE' && availStr !== '0'
      });
    }
  }
  return items;
}

function readAllLoans(itemsList) {
  var loanSheet = getLoanSheet();
  var loanData = loanSheet.getDataRange().getValues();
  var loans = [];
  for (var i = 1; i < loanData.length; i++) {
    var row = loanData[i];
    if (!row || !row[1]) continue;
    var statusRaw = String(row[12] || 'Dipinjam').toLowerCase();
    var status = 'active';
    if (statusRaw.indexOf('kembali') !== -1) status = 'returned';
    else if (statusRaw.indexOf('batal') !== -1) status = 'cancelled';

    var parsedItems = null;
    if (row[14]) {
      try {
        parsedItems = JSON.parse(String(row[14]));
      } catch (e) {
        parsedItems = null;
      }
    }
    if (!parsedItems) {
      parsedItems = parseSummaryServer(String(row[10] || ''), itemsList || []);
    }

    loans.push({
      id: String(row[1]),
      borrowerName: String(row[2] || ''),
      borrowerNIM: String(row[3] || ''),
      borrowerOrg: String(row[4] || ''),
      borrowerPhone: String(row[5] || ''),
      eventName: String(row[6] || ''),
      borrowDate: formatDateYMD(row[7]),
      returnDate: formatDateYMD(row[8]),
      days: Number(row[9]) || 1,
      itemsSummary: String(row[10] || ''),
      items: parsedItems,
      totalPrice: Number(row[11]) || 0,
      status: status,
      proofUrl: String(row[13] || ''),
      docUrl: String(row[15] || ''),
      spjUrl: String(row[16] || '')
    });
  }
  return loans;
}

function parseSummaryServer(summaryStr, itemsList) {
  if (!summaryStr) return [];
  var parts = summaryStr.split(',');
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    var trimmed = parts[i].trim();
    if (!trimmed) continue;
    var match = trimmed.match(/^(.*?)\s*\(x(\d+)/i);
    if (match) {
      var name = match[1].trim();
      var qty = parseInt(match[2], 10) || 1;
      var matched = null;
      for (var k = 0; k < itemsList.length; k++) {
        if (itemsList[k].name.toLowerCase() === name.toLowerCase() ||
            itemsList[k].name.toLowerCase().indexOf(name.toLowerCase()) !== -1) {
          matched = itemsList[k];
          break;
        }
      }
      out.push({
        itemId: matched ? matched.id : ('itm-' + name.slice(0, 6).toLowerCase()),
        name: name,
        qty: qty,
        price: matched ? matched.price : 0
      });
    }
  }
  return out;
}

function getCategoryLabel(cat) {
  var map = {
    sound: 'Sound & Audio',
    tech: 'Visual & Tech',
    atribut: 'Atribut Acara',
    dekorasi: 'Dekorasi Meja'
  };
  return map[cat] || 'Alat Event';
}

function fmtRupiah(n) {
  return 'Rp ' + Number(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Endpoint GET: Mengambil data peminjaman & master alat real-time
 */
function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : '';

  if (action === 'getLoans' || action === 'getAll' || action === 'getItems') {
    try {
      var items = readAllItems();
      var result = { status: 'success', serverTime: new Date().toISOString() };
      if (action === 'getItems' || action === 'getAll') {
        result.items = items;
      }
      if (action === 'getLoans' || action === 'getAll') {
        result.loans = readAllLoans(items);
      }
      return jsonOut(result);
    } catch (err) {
      return jsonOut({ status: 'error', message: err.toString() });
    }
  }

  return jsonOut({
    status: 'online',
    version: '2.1',
    message: 'Backend Google Spreadsheet + Docs + SPJ PECC Rentals v2.1 aktif!',
    timestamp: new Date().toISOString()
  });
}

/**
 * Endpoint POST: Submit peminjaman (LockService anti-tabrakan + Docs + SPJ) & CRUD Alat/Status
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
  } catch (errLock) {
    return jsonOut({
      status: 'error',
      message: 'Server sedang sibuk memproses peminjaman lain. Silakan coba beberapa detik lagi.'
    });
  }

  try {
    var raw = e.postData.contents;
    var data = JSON.parse(raw);
    var action = data.action || 'submitLoan';

    if (action === 'submitLoan') {
      return jsonOut(processLoanSubmission(data));
    }
    if (action === 'uploadSpj') {
      return jsonOut(processUploadSpj(data.loanId, data.spjFile, data.spjName, data.borrowerName));
    }
    if (action === 'markReturned') {
      return jsonOut(processUpdateLoanStatus(data.loanId, 'Sudah Kembali'));
    }
    if (action === 'cancelLoan') {
      return jsonOut(processUpdateLoanStatus(data.loanId, 'Dibatalkan'));
    }
    if (action === 'deleteLoan') {
      return jsonOut(processDeleteLoan(data.loanId));
    }
    if (action === 'saveItem') {
      return jsonOut(processSaveItem(data.item));
    }
    if (action === 'deleteItem') {
      return jsonOut(processDeleteItem(data.itemId));
    }

    return jsonOut({ status: 'error', message: 'Aksi tidak dikenali: ' + action });
  } catch (err) {
    return jsonOut({ status: 'error', message: err.toString() });
  } finally {
    lock.releaseLock();
  }
}

/**
 * Validasi anti-tabrakan, simpan bukti bayar & SPJ, auto-generate Google Docs resmi
 */
function processLoanSubmission(data) {
  var items = readAllItems();
  var loans = readAllLoans(items);
  var reqStart = formatDateYMD(data.borrowDate);
  var reqEnd = formatDateYMD(data.returnDate);
  var reqItems = Array.isArray(data.items) ? data.items : [];

  // 1. VALIDASI STOK ANTI-TABRAKAN DI SERVER
  for (var i = 0; i < reqItems.length; i++) {
    var reqIt = reqItems[i];
    var master = null;
    for (var m = 0; m < items.length; m++) {
      if (items[m].id === reqIt.itemId) {
        master = items[m];
        break;
      }
    }
    if (!master || !master.available) {
      return {
        status: 'conflict',
        message: 'Alat "' + reqIt.name + '" saat ini sedang tidak tersedia.'
      };
    }

    var bookedQty = 0;
    for (var l = 0; l < loans.length; l++) {
      var loan = loans[l];
      if (loan.status !== 'active') continue;
      var overlap = (reqStart <= loan.returnDate) && (reqEnd >= loan.borrowDate);
      if (overlap && Array.isArray(loan.items)) {
        for (var li = 0; li < loan.items.length; li++) {
          if (loan.items[li].itemId === reqIt.itemId) {
            bookedQty += Number(loan.items[li].qty) || 0;
          }
        }
      }
    }

    var remaining = master.stock - bookedQty;
    if (Number(reqIt.qty) > remaining) {
      return {
        status: 'conflict',
        message: 'JADWAL TABRAKAN! Stok "' + master.name + '" pada ' + reqStart + ' s/d ' + reqEnd + ' hanya tersisa ' + Math.max(0, remaining) + ' unit (Anda meminta ' + reqIt.qty + ' unit).'
      };
    }
  }

  var notaId = data.id || ('NOTA-' + Date.now().toString(36).toUpperCase());

  // 2. Simpan Bukti Pembayaran ke Google Drive
  var linkBukti = 'Tidak ada file bukti';
  if (data.proof && data.proof.indexOf('data:') === 0) {
    linkBukti = saveBase64ToDrive(data.proof, data.proofName || 'BuktiBayar.jpg', 'BuktiBayar_' + (data.borrowerName || 'Peminjam'));
  }

  // 3. Simpan File SPJ / Surat Peminjaman ke Google Drive (jika peminjam mengunggah)
  var linkSpj = '';
  if (data.spjFile && data.spjFile.indexOf('data:') === 0) {
    linkSpj = saveBase64ToDrive(data.spjFile, data.spjName || 'SPJ.pdf', 'SPJ_' + notaId + '_' + (data.borrowerName || 'Peminjam'));
  }

  // 4. Auto-Generate Google Docs Resmi (Berita Acara / Bukti Peminjaman Alat)
  var linkDoc = generateLoanGoogleDoc({
    id: notaId,
    borrowerName: data.borrowerName || '',
    borrowerNIM: data.borrowerNIM || '',
    borrowerOrg: data.borrowerOrg || '',
    borrowerPhone: data.borrowerPhone || '',
    eventName: data.eventName || '',
    borrowDate: reqStart,
    returnDate: reqEnd,
    days: Number(data.days) || 1,
    items: reqItems,
    totalPrice: Number(data.totalPrice) || 0
  });

  // 5. Format rincian alat & simpan ke Google Spreadsheet
  var itemSummary = reqItems.map(function(it) {
    return it.name + ' (x' + it.qty + ' unit)';
  }).join(', ');

  var sheet = getLoanSheet();
  sheet.appendRow([
    new Date(),
    notaId,
    data.borrowerName || '',
    data.borrowerNIM || '',
    data.borrowerOrg || '',
    data.borrowerPhone || '',
    data.eventName || '',
    reqStart,
    reqEnd,
    Number(data.days) || 1,
    itemSummary,
    Number(data.totalPrice) || 0,
    'Dipinjam',
    linkBukti,
    JSON.stringify(reqItems),
    linkDoc,
    linkSpj
  ]);

  return {
    status: 'success',
    message: 'Peminjaman tersimpan & Surat Google Docs otomatis dibuat!',
    notaId: notaId,
    proofUrl: linkBukti,
    docUrl: linkDoc,
    spjUrl: linkSpj
  };
}

/**
 * Auto-Generate Google Docs Resmi (Surat / Berita Acara Peminjaman Alat PECC Polines)
 */
function generateLoanGoogleDoc(loan) {
  try {
    var docTitle = 'Surat_Peminjaman_' + loan.id + '_' + String(loan.borrowerName || 'Peminjam').replace(/[^a-zA-Z0-9]/g, '_');
    var doc = DocumentApp.create(docTitle);
    var body = doc.getBody();
    body.setMarginTop(50);
    body.setMarginBottom(50);
    body.setMarginLeft(60);
    body.setMarginRight(60);

    // KOP SURAT RESMI
    var kop1 = body.appendParagraph('POLYTECHNIC ENGLISH CONVERSATION CLUB (PECC)');
    kop1.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
    kop1.setAttributes({ FONT_SIZE: 13, BOLD: true, FOREGROUND_COLOR: '#1d4ed8' });

    var kop2 = body.appendParagraph('POLITEKNIK NEGERI SEMARANG');
    kop2.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
    kop2.setAttributes({ FONT_SIZE: 11, BOLD: true, FOREGROUND_COLOR: '#0f172a' });

    var kop3 = body.appendParagraph('Jl. Prof. Soedarto, SH, Tembalang, Semarang | Inventaris & Peminjaman Alat Event');
    kop3.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
    kop3.setAttributes({ FONT_SIZE: 9, ITALIC: true, FOREGROUND_COLOR: '#475569' });

    body.appendHorizontalRule();

    // JUDUL DOKUMEN
    var titleP = body.appendParagraph('BUKTI & BERITA ACARA PEMINJAMAN ALAT');
    titleP.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
    titleP.setSpacingBefore(10);
    titleP.setAttributes({ FONT_SIZE: 12, BOLD: true, UNDERLINE: true });

    var noP = body.appendParagraph('Nomor Nota: #' + loan.id);
    noP.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
    noP.setSpacingAfter(12);
    noP.setAttributes({ FONT_SIZE: 10, BOLD: true, FOREGROUND_COLOR: '#334155' });

    // IDENTITAS PEMINJAM
    var intro = body.appendParagraph('Yang bertanda tangan di bawah ini mengajukan peminjaman peralatan inventaris resmi UKM PECC Politeknik Negeri Semarang dengan rincian sebagai berikut:');
    intro.setSpacingAfter(8);
    intro.setAttributes({ FONT_SIZE: 10 });

    var infoRows = [
      ['Nama Penanggung Jawab', ': ' + loan.borrowerName],
      ['NIM / No. Identitas', ': ' + loan.borrowerNIM],
      ['Jurusan / Organisasi', ': ' + loan.borrowerOrg],
      ['No. WhatsApp', ': ' + loan.borrowerPhone],
      ['Nama Kegiatan / Acara', ': ' + loan.eventName],
      ['Jadwal Peminjaman', ': ' + loan.borrowDate + ' s/d ' + loan.returnDate + ' (' + loan.days + ' Hari)']
    ];
    var infoTable = body.appendTable(infoRows);
    infoTable.setBorderWidth(0);
    for (var r = 0; r < infoTable.getNumRows(); r++) {
      infoTable.getRow(r).getCell(0).setWidth(160).editAsText().setBold(true).setFontSize(10);
      infoTable.getRow(r).getCell(1).editAsText().setFontSize(10);
    }

    // TABEL RINCIAN ALAT
    var secTitle = body.appendParagraph('Rincian Peralatan yang Dipinjam:');
    secTitle.setSpacingBefore(12);
    secTitle.setSpacingAfter(6);
    secTitle.setAttributes({ FONT_SIZE: 10, BOLD: true });

    var itemRows = [['No', 'Nama Peralatan', 'Jumlah', 'Tarif / Hari', 'Subtotal (' + loan.days + ' Hr)']];
    for (var i = 0; i < loan.items.length; i++) {
      var it = loan.items[i];
      var sub = (Number(it.price) || 0) * (Number(it.qty) || 1) * (Number(loan.days) || 1);
      itemRows.push([
        String(i + 1),
        String(it.name),
        String(it.qty) + ' unit',
        fmtRupiah(it.price),
        fmtRupiah(sub)
      ]);
    }
    itemRows.push(['', 'TOTAL BIAYA SEWA', '', '', fmtRupiah(loan.totalPrice)]);

    var itemsTable = body.appendTable(itemRows);
    itemsTable.setBorderColor('#0f172a');
    itemsTable.setBorderWidth(1);
    for (var tr = 0; tr < itemsTable.getNumRows(); tr++) {
      var rowObj = itemsTable.getRow(tr);
      for (var tc = 0; tc < rowObj.getNumCells(); tc++) {
        var cell = rowObj.getCell(tc);
        cell.editAsText().setFontSize(9.5);
        if (tr === 0) {
          cell.setBackgroundColor('#1d4ed8');
          cell.editAsText().setBold(true).setForegroundColor('#ffffff');
        } else if (tr === itemsTable.getNumRows() - 1) {
          cell.setBackgroundColor('#fef08a');
          cell.editAsText().setBold(true);
        }
      }
    }

    // KETENTUAN
    var skTitle = body.appendParagraph('Ketentuan Peminjaman:');
    skTitle.setSpacingBefore(12);
    skTitle.setAttributes({ FONT_SIZE: 10, BOLD: true });

    var skList = [
      '1. Peminjam wajib menunjukkan bukti ini beserta KTM asli saat pengambilan alat di sekretariat PECC.',
      '2. Peminjam bertanggung jawab penuh atas keutuhan, fungsi, dan kebersihan alat selama masa peminjaman.',
      '3. Keterlambatan pengembalian tanpa konfirmasi kepada pengurus dikenakan denda sesuai tarif harian.',
      '4. Apabila terjadi kerusakan atau kehilangan, peminjam wajib mengganti sesuai ketentuan yang berlaku.'
    ];
    for (var s = 0; s < skList.length; s++) {
      body.appendParagraph(skList[s]).setAttributes({ FONT_SIZE: 9.5 });
    }

    // TANDA TANGAN
    var dateStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd MMMM yyyy');
    var ttdRows = [
      ['Mengetahui,\nPengurus Inventaris PECC', 'Semarang, ' + dateStr + '\nPeminjam / Penanggung Jawab'],
      ['\n\n\n( _______________________ )\nAdmin PECC (Davy)', '\n\n\n( ' + loan.borrowerName + ' )\nNIM. ' + loan.borrowerNIM]
    ];
    var ttdTable = body.appendTable(ttdRows);
    ttdTable.setBorderWidth(0);
    for (var rr = 0; rr < ttdTable.getNumRows(); rr++) {
      for (var cc = 0; cc < 2; cc++) {
        ttdTable.getRow(rr).getCell(cc).getChild(0).asParagraph().setAlignment(DocumentApp.HorizontalAlignment.CENTER);
        ttdTable.getRow(rr).getCell(cc).editAsText().setFontSize(9.5);
      }
    }

    doc.saveAndClose();

    // Pindahkan ke folder Google Drive PECC & buka akses view-by-link
    var file = DriveApp.getFileById(doc.getId());
    var folder = getTargetFolder();
    try {
      file.moveTo(folder);
    } catch (eMove) {
      try { folder.addFile(file); } catch (eAdd) {}
    }
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (eShare) {}

    return doc.getUrl();
  } catch (err) {
    return 'Gagal buat Docs: ' + err.toString();
  }
}

/**
 * Upload atau Update File SPJ susulan untuk peminjaman yang sudah ada
 */
function processUploadSpj(loanId, spjBase64, spjName, borrowerName) {
  if (!loanId || !spjBase64) {
    return { status: 'error', message: 'ID Nota atau file SPJ tidak lengkap' };
  }
  var sheet = getLoanSheet();
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][1]) === String(loanId)) {
      var bName = borrowerName || String(data[i][2] || 'Peminjam');
      var spjUrl = saveBase64ToDrive(spjBase64, spjName || 'SPJ.pdf', 'SPJ_' + loanId + '_' + bName);
      sheet.getRange(i + 1, 17).setValue(spjUrl);
      return { status: 'success', message: 'File SPJ berhasil diunggah ke Google Drive!', spjUrl: spjUrl };
    }
  }
  return { status: 'error', message: 'ID Nota tidak ditemukan di Spreadsheet' };
}

function processUpdateLoanStatus(loanId, newStatus) {
  var sheet = getLoanSheet();
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][1]) === String(loanId)) {
      sheet.getRange(i + 1, 13).setValue(newStatus);
      return { status: 'success', message: 'Status #' + loanId + ' diperbarui menjadi ' + newStatus + '!' };
    }
  }
  return { status: 'error', message: 'ID Nota tidak ditemukan di Spreadsheet' };
}

function processDeleteLoan(loanId) {
  var sheet = getLoanSheet();
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][1]) === String(loanId)) {
      sheet.deleteRow(i + 1);
      return { status: 'success', message: 'Transaksi #' + loanId + ' berhasil dihapus dari Spreadsheet!' };
    }
  }
  return { status: 'error', message: 'ID Nota tidak ditemukan di Spreadsheet' };
}

function processSaveItem(item) {
  if (!item || !item.id || !item.name) {
    return { status: 'error', message: 'Data alat tidak lengkap' };
  }
  var sheet = getItemSheet();
  var data = sheet.getDataRange().getValues();
  var rowValues = [
    String(item.id),
    String(item.name),
    String(item.category || 'sound'),
    String(item.categoryLabel || getCategoryLabel(item.category)),
    Number(item.price) || 0,
    Math.max(0, Number(item.stock) || 0),
    String(item.image || ''),
    String(item.desc || ''),
    String(item.tag || ''),
    String(item.tagColor || 'yellow'),
    item.available === false ? 'FALSE' : 'TRUE'
  ];

  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(item.id)) {
      sheet.getRange(i + 1, 1, 1, rowValues.length).setValues([rowValues]);
      return { status: 'success', message: 'Stok & data alat "' + item.name + '" berhasil diperbarui di Spreadsheet!' };
    }
  }

  sheet.appendRow(rowValues);
  return { status: 'success', message: 'Alat baru "' + item.name + '" berhasil ditambahkan ke Spreadsheet!' };
}

function processDeleteItem(itemId) {
  var sheet = getItemSheet();
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(itemId)) {
      sheet.deleteRow(i + 1);
      return { status: 'success', message: 'Alat berhasil dihapus dari Spreadsheet!' };
    }
  }
  return { status: 'error', message: 'ID Alat tidak ditemukan di Spreadsheet' };
}

function saveBase64ToDrive(base64DataUrl, fileName, prefix) {
  try {
    var folder = getTargetFolder();
    var parts = base64DataUrl.split(',');
    var mimeMatch = parts[0].match(/:(.*?);/);
    var mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    var decoded = Utilities.base64Decode(parts[1]);

    var safePrefix = String(prefix || 'File').replace(/[^a-zA-Z0-9_-]/g, '_');
    var safeFileName = String(fileName || 'dokumen').replace(/[^a-zA-Z0-9._-]/g, '_');
    var blob = Utilities.newBlob(decoded, mime, safePrefix + '_' + safeFileName);
    var file = folder.createFile(blob);

    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (errSharing) {}

    return file.getUrl();
  } catch (err) {
    return 'Gagal simpan ke Drive: ' + err.toString();
  }
}

function formatDateYMD(val) {
  if (!val) return '';
  if (val instanceof Date) {
    var y = val.getFullYear();
    var m = ('0' + (val.getMonth() + 1)).slice(-2);
    var d = ('0' + val.getDate()).slice(-2);
    return y + '-' + m + '-' + d;
  }
  return String(val).slice(0, 10);
}
