// Fungsi bersama untuk halaman pegawai & admin
(function () {
  const C = window.ABSEN_CONFIG;
  const BULAN = ['', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

  const simpan = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} },
  };

  // Token perangkat: dibuat sekali, disimpan di HP. Dipakai untuk aturan 1 akun = 1 HP.
  function deviceToken() {
    let t = simpan.get('bg_device');
    if (!t || !/^[a-f0-9]{48}$/.test(t)) {
      t = [...crypto.getRandomValues(new Uint8Array(24))].map(x => x.toString(16).padStart(2, '0')).join('');
      simpan.set('bg_device', t);
    }
    return t;
  }

  async function api(aksi, data = {}) {
    let r;
    try {
      r = await fetch(C.API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: C.KEY, Authorization: 'Bearer ' + C.KEY },
        body: JSON.stringify(Object.assign({ aksi_api: aksi }, data)),
      });
    } catch (e) {
      throw new Error('Tidak ada koneksi internet. Coba lagi.');
    }
    let j = null;
    try { j = await r.json(); } catch (e) {}
    if (!j) throw new Error('Server tidak merespons. Coba lagi sebentar lagi.');
    if (!j.ok) { const err = new Error(j.error || 'Terjadi kesalahan.'); err.sesi = j.error === 'SESI_HABIS'; throw err; }
    return j.data;
  }

  const e = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tglObj = ymd => new Date(ymd + 'T00:00:00Z');
  const tglIndo = ymd => { const d = tglObj(ymd); return HARI[d.getUTCDay()] + ', ' + d.getUTCDate() + ' ' + BULAN[d.getUTCMonth() + 1] + ' ' + d.getUTCFullYear(); };
  const jamPendek = j => (j ? String(j).slice(0, 5) : '-');
  const menit = j => (j ? +String(j).slice(0, 2) * 60 + +String(j).slice(3, 5) : 0);
  const selisih = (dari, ke) => (menit(ke) - menit(dari) + 1440) % 1440;
  function jadwal(r, shift) {
    if (r.jadwal_masuk) return [String(r.jadwal_masuk).slice(0, 5), String(r.jadwal_pulang).slice(0, 5)];
    return shift[r.shift] || shift.Siang;
  }
  function terlambat(r, shift, tol) {
    if (r.status !== 'Hadir' || !r.jam_masuk) return false;
    const d = selisih(jadwal(r, shift)[0], r.jam_masuk);
    return d > tol && d < 720;
  }
  function pulangCepat(r, shift) {
    if (r.status !== 'Hadir' || !r.jam_pulang) return false;
    const [jm, jp] = jadwal(r, shift);
    return selisih(jm, r.jam_pulang) < selisih(jm, jp) && selisih(jm, r.jam_pulang) < 1200;
  }
  const durasi = r => (r.jam_masuk && r.jam_pulang ? selisih(r.jam_masuk, r.jam_pulang) : 0);
  const fmtDurasi = m => Math.floor(m / 60) + ' j ' + String(m % 60).padStart(2, '0') + ' m';

  const P = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>',
    rekap: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M7 13h3M7 17h3M14 13h3M14 17h3"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.8.8 3 2.6 3.5 5.2"/>',
    set: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.9H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.9-1.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="m10.8 12.2 9.2-9.2M17 6l3 3M15 8l2 2"/>',
    out: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3"/>',
    cam: '<path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="4"/>',
    pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    dl: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    surat: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  };
  const ikon = n => '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (P[n] || '') + '</svg>';

  // Logo: pakai logo.png bila ada, kalau tidak tampil tulisan "BG"
  function logo(cls = '') {
    return '<img class="logo-img ' + cls + '" src="logo.png" alt="Batang Garing" onerror="this.outerHTML=\'<span class=&quot;logo-mark ' + cls + '&quot;>BG</span>\'">';
  }

  function toast(pesan, tipe = 'ok', lama = 4500) {
    document.querySelectorAll('.toast').forEach(x => x.remove());
    const d = document.createElement('div');
    d.className = 'alert toast ' + (tipe === 'ok' ? '' : tipe);
    d.textContent = pesan;
    document.body.appendChild(d);
    setTimeout(() => d.remove(), lama);
  }

  window.BG = { C, api, simpan, deviceToken, e, tglIndo, tglObj, jamPendek, menit, selisih, jadwal, terlambat, pulangCepat, durasi, fmtDurasi, ikon, logo, toast, BULAN, HARI };
})();
