// API Absen Batang Garing — satu Edge Function untuk semua aksi.
// Tabel hanya bisa diakses lewat fungsi ini (RLS aktif tanpa policy; fungsi memakai service role).
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const TZ = "Asia/Jakarta";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

class Gagal extends Error {}
const gagal = (m: string): never => { throw new Gagal(m); };

// ---------- waktu (WIB) ----------
function sekarang() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { tgl: `${p.year}-${p.month}-${p.day}`, jam: `${p.hour}:${p.minute}:${p.second}`, ym: `${p.year}-${p.month}` };
}
const kemarin = (tgl: string) => { const d = new Date(tgl + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
const menit = (j?: string | null) => (j ? +j.slice(0, 2) * 60 + +j.slice(3, 5) : 0);

// ---------- util ----------
async function sha256(s: string) {
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}
const acak = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, "0")).join("");
function jarakMeter(a: number, b: number, c: number, d: number) {
  const R = 6371000, r = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
const teks = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);
const num = (v: unknown) => (v === null || v === undefined || v === "" || !isFinite(Number(v)) ? null : Number(v));

async function q<T = any>(p: PromiseLike<{ data: T; error: any }>): Promise<T> {
  const { data, error } = await p;
  if (error) { console.error(error); gagal("Terjadi kesalahan server: " + (error.message || "")); }
  return data;
}

async function pengaturan(): Promise<Record<string, string>> {
  const rows = await q(db.from("pengaturan").select("kunci,nilai"));
  return Object.fromEntries(rows.map((r: any) => [r.kunci, r.nilai ?? ""]));
}
const daftarShift = (s: Record<string, string>) => ({
  Siang: [s.siang_masuk || "10:00", s.siang_pulang || "18:00"],
  Malam: [s.malam_masuk || "18:00", s.malam_pulang || "00:00"],
  Penuh: [s.siang_masuk || "10:00", s.malam_pulang || "00:00"],
});
// Shift yang boleh dipilih pegawai: pegawai "Sabtu penuh" hanya mendapat shift Penuh (pagi sampai malam) setiap hari Sabtu.
const hariDari = (tgl: string) => new Date(tgl + "T00:00:00Z").getUTCDay();
function shiftPegawai(s: Record<string, string>, p: any, tgl: string): Record<string, string[]> {
  const sh = daftarShift(s) as Record<string, string[]>;
  if (p.sabtu_penuh && hariDari(tgl) === 6) return { Penuh: sh.Penuh };
  return { Siang: sh.Siang, Malam: sh.Malam };
}

function dariHp(ua: string, sentuh: boolean) {
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return true;
  return sentuh && ua.includes("Macintosh");
}
function namaPerangkat(ua: string) {
  let os = /Android [\d.]+/.exec(ua)?.[0] ?? (/iPhone OS [\d_]+/.exec(ua)?.[0]?.replace(/_/g, ".") ??
    (ua.includes("Windows") ? "Windows" : ua.includes("Mac OS") ? "Mac" : "Lainnya"));
  const m = /Android [\d.]+; ([^;)]+?)(?: Build|\))/.exec(ua);
  if (m) os += " · " + m[1].trim();
  const br = /(SamsungBrowser|EdgA?|OPR|Firefox|FxiOS|CriOS|Chrome|Safari)\//.exec(ua);
  if (br) os += " · " + br[1];
  return os.slice(0, 80);
}

// ---------- sesi ----------
async function buatSesi(peran: "admin" | "pegawai", id: number) {
  const token = acak(32);
  await q(db.from("sesi").insert({ token_hash: await sha256(token), peran, ref_id: id, kadaluarsa: new Date(Date.now() + 30 * 864e5).toISOString() }));
  return token;
}
async function bacaSesi(token: unknown, peran: "admin" | "pegawai") {
  if (typeof token !== "string" || token.length < 20) gagal("SESI_HABIS");
  const s = await q(db.from("sesi").select("*").eq("token_hash", await sha256(token as string)).maybeSingle());
  if (!s || s.peran !== peran || new Date(s.kadaluarsa) < new Date()) gagal("SESI_HABIS");
  return s.ref_id as number;
}
async function pegawaiDariSesi(b: any, ua = "") {
  const id = await bacaSesi(b.token, "pegawai");
  const p = await q(db.from("pegawai").select("*").eq("id", id).maybeSingle());
  if (!p || !p.aktif || p.pending) gagal("SESI_HABIS");
  const err = await cekPerangkat(p, b.device, ua);
  if (err) gagal(err);
  return p;
}

// 1 akun = 1 HP, 1 HP = 1 akun
async function cekPerangkat(p: any, device: unknown, ua = ""): Promise<string | null> {
  if (typeof device !== "string" || !/^[a-f0-9]{48}$/.test(device)) return "Perangkat tidak dikenali. Muat ulang halaman.";
  const h = await sha256(device);
  if (p.device_hash && p.device_hash !== h) {
    return `Akun ${p.nama} sudah terdaftar di HP lain. Absen hanya bisa dari HP sendiri. Jika ganti HP, minta admin menekan "Reset HP".`;
  }
  const lain = await q(db.from("pegawai").select("nama").eq("device_hash", h).neq("id", p.id).maybeSingle());
  if (lain) return `HP ini sudah terdaftar untuk akun ${lain.nama}. Setiap pegawai wajib absen dari HP masing-masing.`;
  if (!p.device_hash) await q(db.from("pegawai").update({ device_hash: h, device_info: namaPerangkat(ua), device_at: new Date().toISOString() }).eq("id", p.id));
  return null;
}

async function kodeBaru() {
  for (;;) {
    const k = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
    const ada = await q(db.from("pegawai").select("id").eq("kode", k).maybeSingle());
    if (!ada) return k;
  }
}
async function diblok(ip: string) {
  await q(db.from("login_gagal").delete().lt("waktu", new Date(Date.now() - 15 * 60e3).toISOString()));
  const { count } = await db.from("login_gagal").select("*", { count: "exact", head: true }).eq("ip", ip);
  return (count ?? 0) >= 10;
}
const catatGagal = (ip: string) => q(db.from("login_gagal").insert({ ip }));

async function urlFoto(path: string | null) {
  if (!path) return null;
  const { data } = await db.storage.from("foto").createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}
async function urlFotoBanyak(paths: string[]) {
  const map: Record<string, string> = {};
  const uniq = [...new Set(paths.filter(Boolean))];
  for (let i = 0; i < uniq.length; i += 100) {
    const { data } = await db.storage.from("foto").createSignedUrls(uniq.slice(i, i + 100), 3600);
    for (const d of data ?? []) if (d.signedUrl && d.path) map[d.path] = d.signedUrl;
  }
  return map;
}
// Simpan foto JPEG (data URL) ke bucket "foto". Mengembalikan path, atau null bila tidak ada foto.
async function simpanJpeg(dataUrl: unknown, path: string, maxByte = 3 * 1024 * 1024): Promise<string | null> {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ""));
  if (!m) return null;
  const bin = Uint8Array.from(atob(m[1]), (ch) => ch.charCodeAt(0));
  if (bin.length > maxByte) gagal("Ukuran foto terlalu besar.");
  if (bin[0] !== 0xff || bin[1] !== 0xd8) gagal("Format foto tidak dikenali.");
  const up = await db.storage.from("foto").upload(path, bin, { contentType: "image/jpeg" });
  if (up.error) gagal("Foto gagal disimpan.");
  return path;
}

// ---------- wajah ----------
// Vektor wajah 128 angka dari face-api (dihitung di HP pegawai). Null bila tidak valid.
function vektorWajah(v: unknown): number[] | null {
  if (!Array.isArray(v) || v.length !== 128) return null;
  const out = v.map(Number);
  return out.every((x) => Number.isFinite(x) && Math.abs(x) < 2) ? out : null;
}
const jarakWajah = (a: number[], b: number[]) => Math.sqrt(a.reduce((t, x, i) => t + (x - b[i]) ** 2, 0));
const cekWajahAktif = (s: Record<string, string>) => s.wajah_cek !== "0";
const ambangWajah = (s: Record<string, string>) => { const x = +s.wajah_ambang; return x > 0.2 && x < 1 ? x : 0.6; };
// Jarak terdekat ke salah satu acuan wajah (foto pendaftaran + beberapa selfie absen yang sudah pasti cocok).
const acuanWajah = (p: any): number[][] => [p.wajah, ...(Array.isArray(p.wajah_tambahan) ? p.wajah_tambahan : [])].filter((v) => Array.isArray(v) && v.length === 128);
const jarakTerdekat = (v: number[], refs: number[][]) => Math.min(...refs.map((r) => jarakWajah(v, r)));
// Selfie yang sangat cocok disimpan sebagai acuan tambahan (maks 5) agar pengenalan makin peka terhadap
// perubahan cahaya, sudut, atau penampilan. Hanya selfie yang skornya jauh di bawah ambang yang dipakai.
async function belajarWajah(p: any, v: number[], skor: number) {
  if (skor > 0.42) return;
  const tambah = Array.isArray(p.wajah_tambahan) ? p.wajah_tambahan : [];
  if (acuanWajah(p).some((r) => jarakWajah(v, r) < 0.18)) return; // sudah ada yang mirip sekali
  await db.from("pegawai").update({ wajah_tambahan: [...tambah, v].slice(-5) }).eq("id", p.id);
}

async function cutiTerpakai(pid: number, ym: string) {
  const { count } = await db.from("absensi").select("*", { count: "exact", head: true })
    .eq("pegawai_id", pid).eq("status", "Cuti").gte("tanggal", ym + "-01").lte("tanggal", ym + "-31");
  return count ?? 0;
}

// Absen hari ini (termasuk shift malam yang belum absen pulang dari kemarin)
async function absenAktif(pid: number, s: Record<string, string>) {
  const n = sekarang();
  const hariIni = await q(db.from("absensi").select("*").eq("pegawai_id", pid).eq("tanggal", n.tgl).maybeSingle());
  if (hariIni) return { absen: hariIni, hariIni };
  if (n.jam.slice(0, 5) < (s.siang_masuk || "10:00")) {
    const k = await q(db.from("absensi").select("*").eq("pegawai_id", pid).eq("tanggal", kemarin(n.tgl)).maybeSingle());
    if (k && k.status === "Hadir" && !k.jam_pulang && (k.shift === "Malam" || k.shift === "Penuh")) return { absen: k, hariIni: null };
  }
  return { absen: null, hariIni: null };
}

// ---------- aksi ----------
type Ctx = { ip: string; ua: string };
const AKSI: Record<string, (b: any, c: Ctx) => Promise<unknown>> = {
  async info() {
    const s = await pengaturan();
    const { count } = await db.from("admin_akun").select("*", { count: "exact", head: true });
    return { serverMs: Date.now(), tz: TZ, nama: s.nama_instansi, daftar_buka: s.daftar_buka === "1", wajah_cek: cekWajahAktif(s), admin_ada: (count ?? 0) > 0 };
  },

  async daftar(b, c) {
    const s = await pengaturan();
    if (s.daftar_buka !== "1") gagal("Pendaftaran sedang ditutup. Hubungi admin.");
    const nama = teks(b.nama, 80), hp = String(b.no_hp ?? "").replace(/[^0-9+]/g, "");
    if (nama.length < 3) gagal("Isi nama lengkap Anda.");
    if (!/^(\+62|62|0)8\d{7,12}$/.test(hp)) gagal("Nomor HP/WhatsApp tidak valid. Contoh: 081234567890");
    if (s.hanya_hp === "1" && !dariHp(c.ua, !!b.touch)) gagal("Pendaftaran harus dilakukan dari HP yang akan dipakai untuk absen.");
    if (typeof b.device !== "string" || !/^[a-f0-9]{48}$/.test(b.device)) gagal("Perangkat tidak dikenali. Muat ulang halaman.");
    const h = await sha256(b.device);
    const dipakai = await q(db.from("pegawai").select("nama").eq("device_hash", h).maybeSingle());
    if (dipakai) gagal(`HP ini sudah terdaftar untuk akun ${dipakai.nama}. Setiap pegawai mendaftar dari HP masing-masing.`);
    const wajah = vektorWajah(b.wajah);
    if (cekWajahAktif(s)) {
      if (!b.setuju_wajah) gagal("Centang persetujuan penyimpanan foto wajah.");
      if (!wajah) gagal("Foto wajah belum diambil atau wajah tidak terdeteksi. Ambil ulang foto wajah.");
    }
    const otomatis = s.daftar_otomatis === "1";
    const kode = await kodeBaru();
    const p = await q(db.from("pegawai").insert({
      nama, no_hp: hp, kode, aktif: otomatis, pending: !otomatis, device_hash: h, device_info: namaPerangkat(c.ua), device_at: new Date().toISOString(),
      wajah, wajah_at: wajah ? new Date().toISOString() : null,
    }).select().single());
    if (wajah) {
      const fw = await simpanJpeg(b.foto_wajah, `wajah/${p.id}_${acak(4)}.jpg`, 1024 * 1024).catch(() => null);
      if (fw) await q(db.from("pegawai").update({ foto_wajah: fw }).eq("id", p.id));
    }
    return { kode, nama, otomatis, token: otomatis ? await buatSesi("pegawai", p.id) : null };
  },

  async login_kode(b, c) {
    if (await diblok(c.ip)) gagal("Terlalu banyak percobaan salah. Coba lagi 15 menit lagi.");
    const kode = String(b.kode ?? "").replace(/\D/g, "");
    const p = kode.length === 6 ? await q(db.from("pegawai").select("*").eq("kode", kode).maybeSingle()) : null;
    if (!p) { await catatGagal(c.ip); gagal("Kode tidak dikenal. Periksa lagi 6 angka kode Anda."); }
    if (p.pending) gagal("Pendaftaran Anda masih menunggu persetujuan admin.");
    if (!p.aktif) gagal("Akun Anda tidak aktif. Hubungi admin.");
    const err = await cekPerangkat(p, b.device, c.ua);
    if (err) gagal(err);
    return { token: await buatSesi("pegawai", p.id) };
  },

  async logout(b) {
    if (typeof b.token === "string") await q(db.from("sesi").delete().eq("token_hash", await sha256(b.token)));
    return { ok: true };
  },

  async pegawai_home(b, c) {
    const p = await pegawaiDariSesi(b, c.ua);
    const s = await pengaturan();
    const n = sekarang();
    const { absen, hariIni } = await absenAktif(p.id, s);
    const riwayat = await q(db.from("absensi").select("tanggal,status,jam_masuk,jam_pulang,keterangan,shift,jadwal_masuk,jadwal_pulang")
      .eq("pegawai_id", p.id).gte("tanggal", n.ym + "-01").lte("tanggal", n.ym + "-31").order("tanggal", { ascending: false }));
    const jatah = Math.max(0, +(s.jatah_libur || 2));
    return {
      serverMs: Date.now(), tz: TZ, hari_ini: n.tgl,
      pegawai: { nama: p.nama }, absen, ada_hari_ini: !!hariIni, riwayat,
      shift: shiftPegawai(s, p, n.tgl), toleransi: +(s.toleransi_menit || 0),
      lokasi: s.lokasi_lat && s.lokasi_lng ? { nama: s.lokasi_nama, lat: +s.lokasi_lat, lng: +s.lokasi_lng, radius: +s.lokasi_radius } : null,
      wajib_lokasi: s.wajib_lokasi === "1", wajib_foto: s.wajib_foto === "1", nama_tempat: s.lokasi_nama || s.nama_instansi,
      wajah_cek: cekWajahAktif(s),
      jatah_cuti: jatah, sisa_cuti: Math.max(0, jatah - await cutiTerpakai(p.id, n.ym)),
    };
  },

  async absen(b, c) {
    const p = await pegawaiDariSesi(b, c.ua);
    const s = await pengaturan();
    const n = sekarang();
    const { absen } = await absenAktif(p.id, s);
    const aksi = b.aksi;
    const boleh = (aksi === "masuk" && !absen) || (aksi === "pulang" && absen && absen.status === "Hadir" && !absen.jam_pulang);
    if (!boleh) gagal("Absen tidak dapat diproses. Muat ulang halaman.");
    if (s.hanya_hp === "1" && !dariHp(c.ua, !!b.touch)) gagal("Absen hanya bisa dilakukan dari HP masing-masing, bukan dari laptop/PC.");
    if (teks(b.blok)) gagal("Absen ditolak: terdeteksi " + teks(b.blok, 160) + ". Matikan mode pengembang / aplikasi lokasi palsu, lalu buka ulang di browser HP biasa.");
    const flag = teks(b.gps_flag) || null;
    const lat = num(b.lat), lng = num(b.lng), akurasi = num(b.akurasi);
    let jarak: number | null = null;
    const diatur = !!(s.lokasi_lat && s.lokasi_lng);
    if (lat !== null && lng !== null && diatur) jarak = Math.round(jarakMeter(lat, lng, +s.lokasi_lat, +s.lokasi_lng) * 10) / 10;
    if (s.wajib_lokasi === "1" && diatur) {
      if (jarak === null) gagal("Lokasi GPS belum terbaca. Aktifkan GPS dan izinkan akses lokasi.");
      if (jarak! > +s.lokasi_radius) gagal(`Anda berada ${Math.round(jarak!)} m dari ${s.lokasi_nama}. Absen hanya bisa dalam radius ${s.lokasi_radius} m.`);
    }
    const foto = await simpanJpeg(b.foto, `${n.ym}/${n.tgl.replace(/-/g, "")}_${n.jam.replace(/:/g, "")}_${p.id}_${aksi}_${acak(3)}.jpg`);
    if (!foto && s.wajib_foto === "1") gagal("Foto wajib diambil sebelum absen.");

    // Verifikasi wajah: tidak menolak absen, hanya menandai untuk diperiksa admin.
    let wSkor: number | null = null, wFlag: string | null = null, wPesan = "";
    if (foto && cekWajahAktif(s)) {
      const v = vektorWajah(b.wajah);
      if (!v) {
        wFlag = teks(b.wajah_info, 100) || "wajah tidak terdeteksi";
        wPesan = " Wajah tidak terbaca di foto, absen ditandai untuk diperiksa admin.";
      } else if (!p.wajah) {
        // Pegawai lama / ditambah admin: selfie absen pertama dijadikan acuan wajah.
        const fw = `wajah/${p.id}_${acak(4)}.jpg`;
        const cp = await db.storage.from("foto").copy(foto, fw);
        await q(db.from("pegawai").update({ wajah: v, foto_wajah: cp.error ? null : fw, wajah_at: new Date().toISOString(), wajah_tambahan: [] }).eq("id", p.id));
        wFlag = "acuan wajah baru, mohon dicek";
      } else {
        wSkor = Math.round(jarakTerdekat(v, acuanWajah(p)) * 1000) / 1000;
        if (wSkor <= ambangWajah(s)) await belajarWajah(p, v, wSkor).catch(() => {});
        else {
          wFlag = "wajah tidak cocok dengan foto pendaftaran";
          wPesan = " Wajah kurang mirip dengan foto pendaftaran, absen ditandai untuk diperiksa admin.";
        }
      }
    }
    const ket = teks(b.keterangan);
    if (aksi === "masuk") {
      const sh = shiftPegawai(s, p, n.tgl);
      if (!sh[b.shift]) gagal("Pilih shift terlebih dahulu. Muat ulang halaman bila pilihan shift berubah.");
      await q(db.from("absensi").insert({
        pegawai_id: p.id, tanggal: n.tgl, status: "Hadir", jam_masuk: n.jam, keterangan: ket, ip_masuk: c.ip, foto_masuk: foto,
        lat_masuk: lat, lng_masuk: lng, akurasi_masuk: akurasi, jarak_masuk: jarak, gps_flag_masuk: flag,
        shift: b.shift, jadwal_masuk: sh[b.shift][0], jadwal_pulang: sh[b.shift][1],
        wajah_skor_masuk: wSkor, wajah_flag_masuk: wFlag,
      }));
      return { pesan: `Absen masuk shift ${b.shift} tercatat pukul ${n.jam.slice(0, 5)}. Selamat bekerja!` + wPesan, peringatan: !!wPesan };
    }
    const ketBaru = [absen.keterangan, ket].filter(Boolean).join(" | ");
    await q(db.from("absensi").update({
      jam_pulang: n.jam, ip_pulang: c.ip, keterangan: ketBaru, foto_pulang: foto,
      lat_pulang: lat, lng_pulang: lng, akurasi_pulang: akurasi, jarak_pulang: jarak, gps_flag_pulang: flag,
      wajah_skor_pulang: wSkor, wajah_flag_pulang: wFlag,
    }).eq("id", absen.id));
    return { pesan: `Absen pulang tercatat pukul ${n.jam.slice(0, 5)}. Terima kasih, hati-hati di jalan!` + wPesan, peringatan: !!wPesan };
  },

  async cuti_sakit(b, c) {
    const p = await pegawaiDariSesi(b, c.ua);
    const s = await pengaturan();
    const n = sekarang();
    const { absen } = await absenAktif(p.id, s);
    if (absen) gagal("Hari ini Anda sudah punya catatan absen.");
    if (b.aksi !== "cuti") gagal("Izin sakit dicatat oleh admin. Hubungi admin.");
    const cuti = true;
    const jatah = Math.max(0, +(s.jatah_libur || 2));
    if (cuti && await cutiTerpakai(p.id, n.ym) >= jatah) gagal(`Jatah cuti bulan ini sudah habis (${jatah} kali).`);
    await q(db.from("absensi").insert({ pegawai_id: p.id, tanggal: n.tgl, status: cuti ? "Cuti" : "Sakit", keterangan: teks(b.keterangan), ip_masuk: c.ip }));
    return { pesan: cuti ? `Cuti hari ini tercatat. Sisa jatah cuti bulan ini: ${Math.max(0, jatah - await cutiTerpakai(p.id, n.ym))}.` : "Izin sakit tercatat. Semoga lekas sembuh!" };
  },

  // ---------- admin ----------
  async admin_setup(b) {
    const { count } = await db.from("admin_akun").select("*", { count: "exact", head: true });
    if ((count ?? 0) > 0) gagal("Akun admin sudah ada. Silakan masuk.");
    const sk = (await pengaturan()).setup_kode;
    if (!sk || String(b.setup_kode ?? "").trim() !== sk) gagal("Kode setup salah.");
    const u = teks(b.username, 30).toLowerCase();
    if (!/^[a-z0-9._]{3,30}$/.test(u)) gagal("Username 3–30 karakter: huruf kecil, angka, titik, garis bawah.");
    if (String(b.password ?? "").length < 8) gagal("Password minimal 8 karakter.");
    await q(db.rpc("admin_set_password", { p_username: u, p_password: String(b.password) }));
    const id = await q(db.rpc("admin_cek", { p_username: u, p_password: String(b.password) }));
    await q(db.from("pengaturan").delete().eq("kunci", "setup_kode"));
    return { token: await buatSesi("admin", id) };
  },
  async admin_login(b, c) {
    if (await diblok(c.ip)) gagal("Terlalu banyak percobaan salah. Coba lagi 15 menit lagi.");
    const id = await q(db.rpc("admin_cek", { p_username: teks(b.username, 30), p_password: String(b.password ?? "") }));
    if (!id) { await catatGagal(c.ip); gagal("Username atau password salah."); }
    return { token: await buatSesi("admin", id) };
  },
  async admin_ganti_password(b) {
    const id = await bacaSesi(b.token, "admin");
    const a = await q(db.from("admin_akun").select("username").eq("id", id).single());
    const ok = await q(db.rpc("admin_cek", { p_username: a.username, p_password: String(b.lama ?? "") }));
    if (!ok) gagal("Password lama salah.");
    if (String(b.baru ?? "").length < 8) gagal("Password baru minimal 8 karakter.");
    await q(db.rpc("admin_ganti_password", { p_id: id, p_password: String(b.baru) }));
    return { pesan: "Password diganti." };
  },
  async admin_data(b) {
    await bacaSesi(b.token, "admin");
    const n = sekarang();
    let awal: string, akhir: string, bulan = 0, tahun = 0;
    if (typeof b.tanggal === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.tanggal)) {
      akhir = b.tanggal; awal = kemarin(b.tanggal);
    } else {
      bulan = Math.min(12, Math.max(1, +b.bulan || +n.ym.slice(5)));
      tahun = Math.min(2100, Math.max(2000, +b.tahun || +n.ym.slice(0, 4)));
      awal = `${tahun}-${String(bulan).padStart(2, "0")}-01`;
      akhir = new Date(Date.UTC(tahun, bulan, 0)).toISOString().slice(0, 10);
    }
    const [pegawai, absensi, s] = await Promise.all([
      q(db.from("pegawai").select("id,nama,nip,no_hp,kode,device_info,device_at,aktif,pending,created_at,foto_wajah,wajah_at,sabtu_penuh").order("nama")),
      q(db.from("absensi").select("*").gte("tanggal", awal).lte("tanggal", akhir).order("tanggal")),
      pengaturan(),
    ]);
    const foto = b.foto || b.foto_wajah ? await urlFotoBanyak([
      ...(b.foto ? absensi.flatMap((r: any) => [r.foto_masuk, r.foto_pulang]) : []),
      ...pegawai.map((p: any) => p.foto_wajah),
    ]) : {};
    return { hari_ini: n.tgl, jam: n.jam, bulan, tahun, awal, akhir, pegawai, absensi, pengaturan: s, foto };
  },
  async admin_pegawai(b) {
    await bacaSesi(b.token, "admin");
    const id = +b.id || 0;
    const nama = teks(b.nama, 80), nip = teks(b.nip, 40), hp = String(b.no_hp ?? "").replace(/[^0-9+]/g, "");
    switch (b.aksi) {
      case "tambah": {
        if (!nama) gagal("Nama wajib diisi.");
        const kode = await kodeBaru();
        await q(db.from("pegawai").insert({ nama, nip, no_hp: hp, kode }));
        return { pesan: `Pegawai ${nama} ditambahkan. Kode absen: ${kode} (berikan ke pegawai).` };
      }
      case "setujui": await q(db.from("pegawai").update({ aktif: true, pending: false }).eq("id", id).eq("pending", true)); return { pesan: "Pendaftaran disetujui. Pegawai sudah bisa absen dari HP-nya." };
      case "tolak": {
        const pw = await q(db.from("pegawai").select("foto_wajah").eq("id", id).eq("pending", true).maybeSingle());
        if (pw?.foto_wajah) await db.storage.from("foto").remove([pw.foto_wajah]);
        await q(db.from("pegawai").delete().eq("id", id).eq("pending", true));
        return { pesan: "Pendaftaran ditolak dan dihapus." };
      }
      case "reset_hp": await q(db.from("pegawai").update({ device_hash: null, device_info: null, device_at: null }).eq("id", id)); await q(db.from("sesi").delete().eq("peran", "pegawai").eq("ref_id", id)); return { pesan: "HP pegawai direset. Akun akan terikat ke HP berikutnya yang dipakai login." };
      case "reset_wajah": {
        const p = await q(db.from("pegawai").select("foto_wajah").eq("id", id).maybeSingle());
        if (p?.foto_wajah) await db.storage.from("foto").remove([p.foto_wajah]);
        await q(db.from("pegawai").update({ wajah: null, foto_wajah: null, wajah_at: null, wajah_tambahan: [] }).eq("id", id));
        return { pesan: "Acuan wajah dihapus. Selfie absen berikutnya akan menjadi acuan wajah baru." };
      }
      case "kode_baru": { const k = await kodeBaru(); await q(db.from("pegawai").update({ kode: k }).eq("id", id)); return { pesan: `Kode absen baru: ${k}. Kode lama tidak bisa dipakai lagi.` }; }
      case "ubah":
        if (!nama) gagal("Nama wajib diisi.");
        await q(db.from("pegawai").update({ nama, nip, no_hp: hp, aktif: !!b.aktif, sabtu_penuh: !!b.sabtu_penuh }).eq("id", id));
        if (!b.aktif) await q(db.from("sesi").delete().eq("peran", "pegawai").eq("ref_id", id));
        return { pesan: `Data ${nama} disimpan.` };
      case "hapus": {
        const rows = await q(db.from("absensi").select("foto_masuk,foto_pulang").eq("pegawai_id", id));
        const pw = await q(db.from("pegawai").select("foto_wajah").eq("id", id).maybeSingle());
        const f = [...rows.flatMap((r: any) => [r.foto_masuk, r.foto_pulang]), pw?.foto_wajah].filter(Boolean);
        for (let i = 0; i < f.length; i += 100) await db.storage.from("foto").remove(f.slice(i, i + 100));
        await q(db.from("pegawai").delete().eq("id", id));
        return { pesan: "Pegawai beserta seluruh data absennya dihapus." };
      }
    }
    gagal("Aksi tidak dikenal.");
  },
  async admin_absen(b) {
    await bacaSesi(b.token, "admin");
    const pid = +b.pegawai_id, tgl = String(b.tanggal ?? "");
    if (!pid || !/^\d{4}-\d{2}-\d{2}$/.test(tgl)) gagal("Data tidak lengkap.");
    if (b.hapus) {
      const r = await q(db.from("absensi").select("foto_masuk,foto_pulang").eq("pegawai_id", pid).eq("tanggal", tgl).maybeSingle());
      if (r) { const f = [r.foto_masuk, r.foto_pulang].filter(Boolean); if (f.length) await db.storage.from("foto").remove(f); }
      await q(db.from("absensi").delete().eq("pegawai_id", pid).eq("tanggal", tgl));
      return { pesan: "Data absen dihapus." };
    }
    const STATUS = ["Hadir", "Cuti", "Sakit", "Izin", "Dinas Luar"];
    const status = STATUS.includes(b.status) ? b.status : "Hadir";
    const norm = (v: unknown) => /^\d{2}:\d{2}$/.test(String(v ?? "")) ? String(v) + ":00" : null;
    const s = await pengaturan();
    const sh = daftarShift(s) as Record<string, string[]>;
    const hadir = status === "Hadir";
    const masuk = hadir ? norm(b.jam_masuk) : null, pulang = hadir ? norm(b.jam_pulang) : null;
    if (hadir && !masuk) gagal("Jam masuk wajib diisi untuk status Hadir.");
    const shift = hadir && sh[b.shift] ? b.shift : null;
    await q(db.from("absensi").upsert({
      pegawai_id: pid, tanggal: tgl, status, jam_masuk: masuk, jam_pulang: pulang, keterangan: teks(b.keterangan), shift,
      jadwal_masuk: shift ? sh[shift][0] : null, jadwal_pulang: shift ? sh[shift][1] : null,
    }, { onConflict: "pegawai_id,tanggal" }));
    return { pesan: "Data absen disimpan." };
  },
  async admin_pengaturan(b) {
    await bacaSesi(b.token, "admin");
    const v = b.nilai ?? {};
    const out: Record<string, string> = {};
    for (const k of ["siang_masuk", "siang_pulang", "malam_masuk", "malam_pulang"]) { if (!/^\d{2}:\d{2}$/.test(v[k] ?? "")) gagal("Periksa kembali isian jam shift."); out[k] = v[k]; }
    const hk = (Array.isArray(v.hari_kerja) ? v.hari_kerja : []).map(Number).filter((x: number) => x >= 0 && x <= 6);
    if (!hk.length) gagal("Pilih minimal satu hari kerja.");
    out.hari_kerja = [...new Set(hk)].sort().join(",");
    out.toleransi_menit = String(Math.max(0, Math.min(240, +v.toleransi_menit || 0)));
    out.jatah_libur = String(Math.max(0, Math.min(31, +v.jatah_libur || 0)));
    out.lokasi_radius = String(Math.max(10, Math.min(5000, +v.lokasi_radius || 50)));
    out.lokasi_nama = teks(v.lokasi_nama, 80) || "Batang Garing";
    const ko = String(v.koordinat ?? "").trim();
    if (ko) {
      const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(ko);
      if (!m || Math.abs(+m[1]) > 90 || Math.abs(+m[2]) > 180) gagal("Format koordinat salah. Contoh: 3.738584, 98.421916");
      out.lokasi_lat = m![1]; out.lokasi_lng = m![2];
    } else { out.lokasi_lat = ""; out.lokasi_lng = ""; }
    for (const k of ["wajib_lokasi", "wajib_foto", "hanya_hp", "daftar_buka", "daftar_otomatis", "wajah_cek"]) out[k] = v[k] ? "1" : "0";
    await q(db.from("pengaturan").upsert(Object.entries(out).map(([kunci, nilai]) => ({ kunci, nilai }))));
    return { pesan: "Pengaturan disimpan." };
  },
  async admin_hapus_bulan(b) {
    await bacaSesi(b.token, "admin");
    const bulan = +b.bulan, tahun = +b.tahun;
    if (!(bulan >= 1 && bulan <= 12 && tahun >= 2000)) gagal("Periode tidak valid.");
    const awal = `${tahun}-${String(bulan).padStart(2, "0")}-01`;
    const akhir = new Date(Date.UTC(tahun, bulan, 0)).toISOString().slice(0, 10);
    const rows = await q(db.from("absensi").select("id,foto_masuk,foto_pulang").gte("tanggal", awal).lte("tanggal", akhir));
    const f = rows.flatMap((r: any) => [r.foto_masuk, r.foto_pulang]).filter(Boolean);
    for (let i = 0; i < f.length; i += 100) await db.storage.from("foto").remove(f.slice(i, i + 100));
    if (b.hanya_foto) {
      await q(db.from("absensi").update({ foto_masuk: null, foto_pulang: null }).gte("tanggal", awal).lte("tanggal", akhir));
      return { pesan: `${f.length} foto bulan ini dihapus. Data absen tetap disimpan.` };
    }
    await q(db.from("absensi").delete().gte("tanggal", awal).lte("tanggal", akhir));
    return { pesan: `Rekap dihapus: ${rows.length} data absen dan ${f.length} foto.` };
  },
  async admin_pemakaian(b) {
    await bacaSesi(b.token, "admin");
    const { count } = await db.from("absensi").select("*", { count: "exact", head: true });
    const { data } = await db.rpc("ukuran_foto");
    return { absensi: count ?? 0, ...(data ?? {}) };
  },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });
  try {
    if (req.method !== "POST") return json({ error: "Metode tidak didukung" }, 405);
    const b = await req.json().catch(() => ({}));
    const fn = AKSI[b?.aksi_api];
    if (!fn) return json({ error: "Aksi tidak dikenal" }, 400);
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "0.0.0.0";
    const ua = (req.headers.get("user-agent") ?? "").slice(0, 300);
    return json({ ok: true, data: await fn(b, { ip, ua }) });
  } catch (e) {
    if (e instanceof Gagal) return json({ ok: false, error: e.message });
    console.error(e);
    return json({ ok: false, error: "Terjadi kesalahan server." }, 500);
  }
});
