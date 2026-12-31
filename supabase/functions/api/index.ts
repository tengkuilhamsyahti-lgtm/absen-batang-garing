// API Absen Batang Garing — satu Edge Function untuk semua aksi.
// Tabel hanya bisa diakses lewat fungsi ini (RLS aktif tanpa policy; fungsi memakai service role).
import { createClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";
import { KONTRAK_DEFAULT, PERATURAN_DEFAULT, buatPdfKontrak, hariTglPanjang, isiTemplate, tglPanjang, tugasJabatan } from "./kontrak.ts";
import { type DataSurat, buatPdfSurat, nomorSurat } from "./surat.ts";
import { KATEGORI_MASUK, KATEGORI_SURAT, buatPdfSurat as buatPdfSuratArsip, formatNomor, urutDariNomor } from "./arsip_surat.ts";
import { buatPdfRekapAbsen, hitungRekapAbsen } from "./rekap_absen.ts";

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
// isiUlang = aksi formulir data diri & kontrak: boleh juga dipakai pendaftar yang belum disetujui tetapi diminta admin mengisi ulang datanya.
async function pegawaiDariSesi(b: any, ua = "", isiUlang = false) {
  const id = await bacaSesi(b.token, "pegawai");
  const p = await q(db.from("pegawai").select("*").eq("id", id).maybeSingle());
  if (!p || (p.pending ? !(isiUlang && p.isi_ulang) : !p.aktif)) gagal("SESI_HABIS");
  const err = await cekPerangkat(p, b.device, ua);
  if (err) gagal(err);
  return p;
}

// Pegawai boleh absen dari HP / perangkat dan browser mana saja (kunci 1 akun = 1 HP dihapus 7 Des 2026,
// karena data browser sering hilang saat berganti hari sehingga pegawai gagal absen).
// Perangkat terakhir yang dipakai hanya dicatat sebagai info untuk admin, tidak pernah menolak.
async function cekPerangkat(p: any, device: unknown, ua = ""): Promise<string | null> {
  const h = typeof device === "string" && /^[a-f0-9]{48}$/.test(device) ? await sha256(device) : null;
  if (h && p.device_hash !== h) {
    await q(db.from("pegawai").update({ device_hash: h, device_info: namaPerangkat(ua), device_at: new Date().toISOString() }).eq("id", p.id));
  }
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
async function simpanJpeg(dataUrl: unknown, path: string, maxByte = 3 * 1024 * 1024, bucket = "foto"): Promise<string | null> {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ""));
  if (!m) return null;
  const bin = Uint8Array.from(atob(m[1]), (ch) => ch.charCodeAt(0));
  if (bin.length > maxByte) gagal("Ukuran foto terlalu besar.");
  if (bin[0] !== 0xff || bin[1] !== 0xd8) gagal("Format foto tidak dikenali.");
  const up = await db.storage.from(bucket).upload(path, bin, { contentType: "image/jpeg" });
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


// ---------- email & laporan mingguan ----------
const cekEmail = (v: unknown) => {
  const x = String(v ?? "").trim().toLowerCase().slice(0, 120);
  return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(x) ? x : null;
};
// ---------- data diri (dasar kontrak kerja) ----------
// Nama sesuai KTP: huruf besar seperti tercetak di KTP, tanpa angka, emoji, atau simbol. Sistem tidak bisa membaca foto KTP; kecocokannya diperiksa admin.
function cekNamaKtp(v: unknown) {
  const x = teks(v, 80).normalize("NFC").replace(/[\u2018\u2019`]/g, "'").replace(/\s+/g, " ").toUpperCase();
  if (x.replace(/[^\p{L}]/gu, "").length < 3) gagal("Isi nama lengkap sesuai KTP.");
  if (!/^[\p{L}\p{M} .,'\/-]+$/u.test(x)) gagal("Nama hanya boleh berisi huruf, persis seperti tertulis di KTP.");
  return x;
}
// Permintaan isi ulang masih menunggu staf menyimpan data barunya.
const belumIsiUlang = (p: any) => !!p.isi_ulang && !(p.data_diri_at && Date.parse(p.data_diri_at) > Date.parse(p.isi_ulang.at));
const cekNik = (v: unknown) => { const x = String(v ?? "").replace(/\D/g, ""); return x.length === 16 ? x : null; };
const cekRekening = (v: unknown) => { const x = String(v ?? "").replace(/[\s.+-]/g, ""); return /^\d{6,20}$/.test(x) ? x : null; };
const dataLengkap = (p: any) => !!(p.nik && p.tempat_lahir && p.tgl_lahir && p.jenis_kelamin && p.alamat && p.nama_bank && p.no_rekening && p.foto_ktp && p.email && p.no_hp);
// Validasi data diri dari pegawai. Foto KTP wajib bila belum pernah diunggah.
async function bacaDataDiri(b: any, pid: number | null, adaKtp: boolean) {
  const nik = cekNik(b.nik);
  if (!nik) gagal("NIK harus 16 angka sesuai KTP. Jika kolom NIK tidak terlihat, muat ulang halaman.");
  const dup = await q(db.from("pegawai").select("id").eq("nik", nik).limit(1));
  if (dup.length && dup[0].id !== pid) gagal("NIK ini sudah terdaftar atas pegawai lain. Hubungi admin.");
  const tempat_lahir = teks(b.tempat_lahir, 60);
  if (tempat_lahir.length < 2) gagal("Isi tempat lahir sesuai KTP. Jika kolom ini tidak terlihat, muat ulang halaman.");
  const tgl_lahir = /^\d{4}-\d{2}-\d{2}$/.test(String(b.tgl_lahir ?? "")) ? String(b.tgl_lahir) : "";
  if (!tgl_lahir || tgl_lahir < "1940-01-01" || tgl_lahir > "2012-12-31") gagal("Isi tanggal lahir sesuai KTP.");
  const jenis_kelamin = b.jenis_kelamin === "L" || b.jenis_kelamin === "P" ? b.jenis_kelamin : "";
  if (!jenis_kelamin) gagal("Pilih jenis kelamin sesuai KTP.");
  const alamat = teks(b.alamat, 200);
  if (alamat.length < 8) gagal("Isi alamat lengkap sesuai KTP.");
  const nama_bank = teks(b.nama_bank, 40);
  if (nama_bank.length < 2) gagal("Isi nama bank atau dompet digital Anda (contoh: BRI, BCA, DANA, ShopeePay).");
  const no_rekening = cekRekening(b.no_rekening);
  if (!no_rekening) gagal("No. rekening / No. HP tidak valid (6–20 angka).");
  if (!adaKtp && !/^data:image\/jpeg;base64,/.test(String(b.foto_ktp ?? ""))) gagal("Foto KTP belum diambil.");
  if (b.sesuai_ktp !== true) gagal("Centang pernyataan bahwa data diri sudah sesuai KTP.");
  return { nik, tempat_lahir, tgl_lahir, jenis_kelamin, alamat, nama_bank, no_rekening };
}
// Tanggal mulai bekerja yang diisi staf. Aplikasi lama yang belum mengirimnya tetap diterima; setelah dipastikan admin, isian staf diabaikan.
const cekTglMulai = (v: unknown) => { const x = String(v ?? ""); return /^\d{4}-\d{2}-\d{2}$/.test(x) && !isNaN(Date.parse(x)) && x >= "2000-01-01" && x <= "2100-12-31" ? x : null; };
function mulaiDariStaf(b: any, p?: any) {
  if (p?.tgl_mulai_oleh === "admin" || !String(b.tgl_mulai_kerja ?? "").trim()) return {};
  const t = cekTglMulai(b.tgl_mulai_kerja);
  if (!t) gagal("Tanggal mulai bekerja tidak valid.");
  return { tgl_mulai_kerja: t, tgl_mulai_oleh: "staf" };
}
// Jabatan dipilih staf: satu jabatan utama, boleh merangkap. Disimpan sebagai "Barista merangkap Kasir/Penyaji dan Juru Masak".
// Jabatan khusus yang ditulis admin (di luar daftar ini) tidak ditimpa pilihan staf.
const JABATAN = ["Barista", "Kasir/Penyaji", "Juru Masak"];
const jabatanKhusus = (j?: string | null) => !!j && !JABATAN.includes(j.split(" merangkap ")[0]);
function jabatanDariStaf(b: any, p?: any) {
  if (jabatanKhusus(p?.jabatan) || b.jabatan_utama === undefined) return {};
  if (!JABATAN.includes(b.jabatan_utama)) gagal("Pilih jabatan utama kamu.");
  const r = JABATAN.filter((j) => j !== b.jabatan_utama && Array.isArray(b.jabatan_rangkap) && b.jabatan_rangkap.includes(j));
  return { jabatan: b.jabatan_utama + (r.length ? " merangkap " + r.join(" dan ") : "") };
}
const simpanKtp = (dataUrl: unknown, pid: number) => simpanJpeg(dataUrl, `ktp/${pid}_${acak(6)}.jpg`, 2 * 1024 * 1024, "dokumen");

// ---------- kontrak kerja digital ----------
const kontrakDibuka = (s: Record<string, string>, tgl: string) => s.kontrak_buka === "1" && tgl >= (s.kontrak_mulai || "2000-01-01");
const periodeKontrak = (s: Record<string, string>) => teks(s.kontrak_periode, 40) || sekarang().tgl.slice(0, 4);
// Nama & alamat usaha untuk kop dan isi kontrak.
const namaUsaha = (s: Record<string, string>) => teks(s.kontrak_usaha, 80) || "Batang Garing Coffee";
const alamatUsaha = (s: Record<string, string>) => teks(s.kontrak_alamat_usaha, 200);
const berlakuKontrak = (s: Record<string, string>, tgl: string) => /^\d{4}-\d{2}-\d{2}$/.test(s.kontrak_berlaku || "") ? s.kontrak_berlaku
  : /^\d{4}$/.test(periodeKontrak(s)) ? periodeKontrak(s) + "-01-01" : (s.kontrak_mulai || tgl);
function rentangKontrak(s: Record<string, string>, tgl: string, baru = false) {
  const berlaku = berlakuKontrak(s, tgl), mulai = baru && tgl > berlaku ? tgl : berlaku;
  const akhir = new Date(mulai + "T00:00:00Z"); akhir.setUTCFullYear(akhir.getUTCFullYear() + 1); akhir.setUTCDate(akhir.getUTCDate() - 1);
  return { berlaku, mulai, selesai: s.kontrak_selesai || akhir.toISOString().slice(0, 10) };
}
// baru = staf baru yang menandatangani saat pendaftaran: kontrak berlaku sejak tanggal pendaftaran.
function nilaiKontrak(p: any, s: Record<string, string>, tgl: string, baru = false): Record<string, string> {
  const sh = daftarShift(s) as Record<string, string[]>;
  const tempat = namaUsaha(s);
  // Kontrak berlaku sejak tanggal yang diatur admin; bawaan 1 Januari tahun periode (mis. periode 2027 -> 1 Januari 2027).
  // Staf baru yang mendaftar setelah tanggal itu: kontrak berlaku sejak tanggal pendaftaran.
  const { mulai, selesai } = rentangKontrak(s, tgl, baru);
  return {
    tanggal: hariTglPanjang(tgl), tempat, alamat_usaha: alamatUsaha(s) || "-", pemilik: s.kontrak_pemilik || "Pemilik " + tempat, periode: periodeKontrak(s),
    nama: p.nama, id_staf: p.id_staf || "(diberikan setelah kontrak disetujui)", nik: p.nik,
    ttl: `${p.tempat_lahir || "-"}, ${tglPanjang(p.tgl_lahir || "")}`, jenis_kelamin: p.jenis_kelamin === "L" ? "Laki-laki" : p.jenis_kelamin === "P" ? "Perempuan" : "-", alamat: p.alamat, no_hp: p.no_hp, email: p.email, bank: p.nama_bank, rekening: p.no_rekening,
    jabatan: p.jabatan || "Staf", tugas_jabatan: tugasJabatan(p.jabatan || ""), gaji: p.gaji || "sesuai kesepakatan dengan PIHAK PERTAMA",
    mulai: tglPanjang(mulai), selesai: tglPanjang(selesai),
    // Hanya untuk staf yang sudah bekerja sebelum kontrak berlaku. Staf memilih bulan dan tahun; tanggal lengkap hanya bila dipastikan admin.
    mulai_kerja_lama: p.tgl_mulai_kerja && p.tgl_mulai_kerja < mulai ? (p.tgl_mulai_oleh === "admin" ? tglPanjang(p.tgl_mulai_kerja) : "bulan " + tglPanjang(p.tgl_mulai_kerja).replace(/^\d+ /, "")) : "",
    shift_siang: `${sh.Siang[0]}–${sh.Siang[1]}`, shift_malam: `${sh.Malam[0]}–${sh.Malam[1]}`,
    jatah_libur: String(+(s.jatah_libur || 2)), toleransi: String(+(s.toleransi_menit || 0)),
  };
}
function teksKontrak(p: any, s: Record<string, string>, tgl: string, baru = false) {
  const v = nilaiKontrak(p, s, tgl, baru);
  // Ayat tentang masa kerja sebelumnya dihapus dari kontrak staf yang benar-benar baru.
  const teksK = s.kontrak_teks?.trim() ? s.kontrak_teks : KONTRAK_DEFAULT;
  const kontrakStaf = v.mulai_kerja_lama ? teksK : teksK.split("\n").filter((x) => !x.includes("{mulai_kerja_lama}")).join("\n");
  return {
    judul: teks(s.kontrak_judul, 80) || "PERJANJIAN KERJA", periode: v.periode, tempat: v.tempat, alamat_usaha: alamatUsaha(s), pemilik: v.pemilik,
    kontrak: isiTemplate(kontrakStaf, v),
    peraturan: isiTemplate(s.peraturan_teks?.trim() ? s.peraturan_teks : PERATURAN_DEFAULT, v),
  };
}
let logoCache: Uint8Array | null | undefined;
async function logoPng() {
  if (logoCache !== undefined) return logoCache;
  try {
    const r = await fetch(Deno.env.get("LOGO_URL") || "https://tengkuilhamsyahti-lgtm.github.io/absen-batang-garing/logo.png");
    logoCache = r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
  } catch (_) { logoCache = null; }
  return logoCache;
}
async function kirimEmailKontrak(email: string, nama: string, s: Record<string, string>, periode: string, pdf: Uint8Array, namaFile: string, idStaf?: string | null, surat?: { nama: string; pdf: Uint8Array } | null) {
  const kp = pengirim();
  if (!kp) return { status: "belum", pesan: "Email pengirim belum disiapkan (sandi aplikasi Gmail belum diisi)." };
  const tempat = s.nama_instansi || "Batang Garing";
  try {
    await kp.t.sendMail({
      from: `"${tempat.replace(/"/g, "")} Absensi" <${kp.user}>`, to: email, bcc: kp.user,
      subject: `Kontrak Kerja ${periode} · ${tempat} · ${nama}`,
      text: `Halo ${nama},\n\nKontrak kerja ${tempat} periode ${periode} sudah ditandatangani secara elektronik oleh kamu dan pemilik. Salinan kontrak (PDF)${surat ? " dan Surat Keterangan Kerja" : ""} terlampir. Simpan baik-baik ya.${idStaf ? `\n\nNomor ID Staf kamu: ${idStaf}. Nomor ini dipakai sebagai pengenal kamu di semua sistem ${tempat}.` : ""}\n\nSalam,\n${tempat}`,
      html: `<p>Halo <b>${esc(nama)}</b>,</p><p>Kontrak kerja <b>${esc(tempat)}</b> periode ${esc(periode)} sudah ditandatangani secara elektronik oleh kamu dan pemilik. Salinan kontrak dalam bentuk PDF${surat ? " dan <b>Surat Keterangan Kerja</b>" : ""} terlampir. Simpan baik-baik ya.</p>${idStaf ? `<p style="font-size:16px">Nomor ID Staf kamu: <b style="font-size:20px;letter-spacing:1px">${esc(idStaf)}</b><br><span style="color:#64748b">Nomor ini dipakai sebagai pengenal kamu di semua sistem ${esc(tempat)} (absensi, penggajian, kasir).</span></p>` : ""}<p>Salam,<br>${esc(tempat)}</p>`,
      attachments: [{ filename: namaFile, content: pdf, contentType: "application/pdf" }, ...(surat ? [{ filename: surat.nama, content: surat.pdf, contentType: "application/pdf" }] : [])],
    });
    return { status: "terkirim", pesan: "" };
  } catch (e) { return { status: "gagal", pesan: String((e as Error)?.message || e).slice(0, 300) }; }
}
const namaFileKontrak = (nama: string, periode: string) => `Kontrak-Kerja-${periode}-${String(nama).replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "")}.pdf`;
// Waktu ISO -> tanggal & jam WIB.
function wib(iso: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { tgl: `${p.year}-${p.month}-${p.day}`, jam: `${p.hour}:${p.minute}` };
}
// PDF kontrak dari baris arsip: tanda tangan elektronik staf, dan pemilik bila owner sudah menyetujui.
async function pdfDariKontrak(k: any, s: Record<string, string>) {
  const d = k.data || {}, ws = wib(k.disetujui_at);
  const kodeS = (await sha256(`staf|${k.id}|${k.pegawai_id}|${k.disetujui_at}|${d.kontrak}|${d.peraturan}`)).slice(0, 16).toUpperCase();
  const tempat = d.tempat || namaUsaha(s), pemilik = s.kontrak_pemilik || d.pemilik || "Pemilik " + tempat;
  let tt1 = null;
  if (k.owner_setuju_at) {
    const wo = wib(k.owner_setuju_at);
    tt1 = { nama: pemilik, waktu: `${tglPanjang(wo.tgl)} ${wo.jam} WIB`, kode: (await sha256(`owner|${k.id}|${k.owner_setuju_at}|${kodeS}`)).slice(0, 16).toUpperCase() };
  }
  return await buatPdfKontrak({
    tempat, alamatUsaha: d.alamat_usaha ?? alamatUsaha(s), judul: d.judul || "PERJANJIAN KERJA", periode: k.periode, kontrak: d.kontrak || "", peraturan: d.peraturan || "", pemilik,
    nama: d.nama || "", tanggal: tglPanjang(ws.tgl), waktu: ws.jam, id: `BG-${k.periode}-${String(k.id).padStart(4, "0")}`, ip: k.ip || "",
    tt1, tt2: { nama: `${d.nama}${d.id_staf ? " (" + d.id_staf + ")" : ""}`, waktu: `${tglPanjang(ws.tgl)} ${ws.jam} WIB`, kode: kodeS },
    logo: await logoPng(),
  });
}
async function simpanPdfKontrak(k: any, pdf: Uint8Array) {
  const path = `kontrak/${k.periode}/${k.pegawai_id}_${acak(6)}.pdf`;
  const up = await db.storage.from("dokumen").upload(path, pdf, { contentType: "application/pdf" });
  if (up.error) gagal("PDF kontrak gagal disimpan. Coba lagi.");
  if (k.file_pdf) await db.storage.from("dokumen").remove([k.file_pdf]);
  return path;
}
// Staf menandatangani kontrak secara elektronik: ID Staf diberikan, kontrak + PDF diarsipkan, menunggu persetujuan pemilik.
async function tandatanganiKontrak(p: any, s: Record<string, string>, c: { ip: string; ua: string }, baru = false) {
  const n = sekarang(), per = periodeKontrak(s);
  p.id_staf = await q(db.rpc("beri_id_staf", { p_id: p.id }));
  const T = teksKontrak(p, s, n.tgl, baru);
  const baris = await q(db.from("kontrak").insert({
    pegawai_id: p.id, periode: per, email: p.email, ip: c.ip, ua: c.ua, email_status: "menunggu",
    data: { id_staf: p.id_staf, nama: p.nama, nik: p.nik, tempat_lahir: p.tempat_lahir, tgl_lahir: p.tgl_lahir, jenis_kelamin: p.jenis_kelamin, alamat: p.alamat, no_hp: p.no_hp, email: p.email, nama_bank: p.nama_bank, no_rekening: p.no_rekening, jabatan: p.jabatan, gaji: p.gaji, sesuai_ktp: true, saat_daftar: baru, rentang: rentangKontrak(s, n.tgl, baru), tempat: T.tempat, alamat_usaha: T.alamat_usaha, pemilik: T.pemilik, judul: T.judul, kontrak: T.kontrak, peraturan: T.peraturan },
  }).select().single());
  try {
    const path = await simpanPdfKontrak(baris, await pdfDariKontrak(baris, s));
    await q(db.from("kontrak").update({ file_pdf: path }).eq("id", baris.id));
  } catch (e) { await db.from("kontrak").delete().eq("id", baris.id); throw e; }
  return p.id_staf as string;
}
// Membatalkan kontrak beserta PDF dan Surat Keterangan Kerja-nya.
async function hapusKontrak(id: number) {
  const k = await q(db.from("kontrak").select("file_pdf").eq("id", id).maybeSingle());
  const sk = await q(db.from("surat_kerja").select("file_pdf").eq("kontrak_id", id).maybeSingle());
  const berkas = [k?.file_pdf, sk?.file_pdf].filter(Boolean);
  if (berkas.length) await db.storage.from("dokumen").remove(berkas);
  await q(db.from("kontrak").delete().eq("id", id));
}
const nomorKontrak = (k: any) => `BG-${k.periode}-${String(k.id).padStart(4, "0")}`;
const namaFileSurat = (nama: string) => `Surat-Keterangan-Kerja-${String(nama).replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "")}.pdf`;
// Menerbitkan Surat Keterangan Kerja untuk kontrak yang sudah disetujui staf dan pemilik.
// Mengembalikan "" bila terbit, atau alasan surat belum bisa terbit. Terbit ulang memakai nomor surat yang sama.
async function terbitkanSurat(k: any, s: Record<string, string>, oleh: string): Promise<string> {
  if (!k.owner_setuju_at) return "kontrak belum disetujui pemilik";
  const p = await q(db.from("pegawai").select("*").eq("id", k.pegawai_id).maybeSingle());
  if (!p) return "data pegawai tidak ditemukan";
  if (!p.aktif) return "akun pegawai belum aktif";
  if (!p.tgl_mulai_kerja) return "tanggal mulai bekerja belum diisi";
  if (!teks(s.kontrak_pemilik, 80)) return "nama pemilik belum diisi di Pengaturan";
  const d = k.data || {}, kini = new Date().toISOString(), w = wib(kini);
  // Kontrak lama belum menyimpan rentang tanggal, jadi dihitung ulang dari tanggal tanda tangan staf.
  const r = d.rentang || rentangKontrak(s, wib(k.disetujui_at).tgl, !!d.saat_daftar);
  const lama = await q(db.from("surat_kerja").select("*").eq("kontrak_id", k.id).maybeSingle());
  const baris = lama ?? await q(db.from("surat_kerja").insert({ pegawai_id: p.id, kontrak_id: k.id }).select().single());
  let path = "";
  try {
    const nomor = baris.nomor || nomorSurat(baris.id, w.tgl);
    const isi: Omit<DataSurat, "logo" | "kode"> = {
      nomor, tempat: d.tempat || namaUsaha(s), alamatUsaha: d.alamat_usaha || alamatUsaha(s), pemilik: teks(s.kontrak_pemilik, 80),
      nama: d.nama || p.nama, id_staf: d.id_staf || p.id_staf || "-", nik: d.nik || p.nik || "-", ttl: `${d.tempat_lahir || p.tempat_lahir || "-"}, ${tglPanjang(d.tgl_lahir || p.tgl_lahir || "")}`,
      jenis_kelamin: (d.jenis_kelamin || p.jenis_kelamin) === "L" ? "Laki-laki" : (d.jenis_kelamin || p.jenis_kelamin) === "P" ? "Perempuan" : "-",
      alamat: d.alamat || p.alamat || "-", jabatan: p.jabatan || d.jabatan || "Staf",
      mulaiKerja: p.tgl_mulai_kerja, perpanjangan: p.tgl_mulai_kerja < r.berlaku,
      noKontrak: nomorKontrak(k), kontrakMulai: r.mulai, kontrakSelesai: r.selesai, terbit: w.tgl, waktuTerbit: w.jam,
    };
    const kode = (await sha256(`surat|${baris.id}|${kini}|${JSON.stringify(isi)}`)).slice(0, 16).toUpperCase();
    const pdf = await buatPdfSurat({ ...isi, kode, logo: await logoPng() });
    path = `surat/${p.id}_${acak(6)}.pdf`;
    const up = await db.storage.from("dokumen").upload(path, pdf, { contentType: "application/pdf" });
    if (up.error) gagal("PDF surat gagal disimpan. Coba lagi.");
    await q(db.from("surat_kerja").update({ nomor, terbit_at: kini, terbit_oleh: oleh, data: { ...isi, kode }, file_pdf: path }).eq("id", baris.id));
  } catch (e) {
    if (path) await db.storage.from("dokumen").remove([path]);
    if (!lama) await db.from("surat_kerja").delete().eq("id", baris.id);
    throw e;
  }
  if (lama?.file_pdf) await db.storage.from("dokumen").remove([lama.file_pdf]);
  // Tanggal mulai kerja sudah dipastikan pemilik lewat penerbitan surat ini.
  if (p.tgl_mulai_oleh !== "admin") await q(db.from("pegawai").update({ tgl_mulai_oleh: "admin" }).eq("id", p.id));
  return "";
}
async function pdfKontrakDariBaris(k: any) {
  const { data } = await db.storage.from("dokumen").download(k.file_pdf);
  if (!data) gagal("File PDF tidak ditemukan.");
  return new Uint8Array(await data!.arrayBuffer());
}

// Mengirim PDF kontrak (dan surat keterangan kerja bila sudah terbit) ke email staf, lalu mencatat hasilnya di arsip.
async function kirimKontrakStaf(k: any, s: Record<string, string>) {
  const p = await q(db.from("pegawai").select("nama,email,id_staf").eq("id", k.pegawai_id).maybeSingle());
  const email = p?.email || k.email, nama = p?.nama || k.data?.nama || "";
  if (!email) return { status: "gagal", pesan: "Pegawai belum punya email.", email: "", ada_surat: false };
  const sk = await q(db.from("surat_kerja").select("file_pdf").eq("kontrak_id", k.id).not("file_pdf", "is", null).maybeSingle());
  const surat = sk ? { nama: namaFileSurat(nama), pdf: await pdfKontrakDariBaris(sk) } : null;
  const h = await kirimEmailKontrak(email, nama, s, k.periode, await pdfKontrakDariBaris(k), namaFileKontrak(nama, k.periode), p?.id_staf, surat);
  await q(db.from("kontrak").update({ email, email_status: h.status, email_pesan: h.pesan || null }).eq("id", k.id));
  return { ...h, email, ada_surat: !!surat };
}

// ---------- arsip surat ----------
// File arsip (PDF atau foto JPEG) dari data URL / base64, disimpan di bucket privat "dokumen".
async function simpanFileArsip(dataUrl: unknown, folder: string) {
  const m = /^(?:data:(application\/pdf|image\/jpeg);base64,)?([A-Za-z0-9+/=\s]+)$/.exec(String(dataUrl ?? ""));
  if (!m) gagal("File belum dipilih atau formatnya tidak didukung (hanya PDF atau foto JPG).");
  const bin = Uint8Array.from(atob(m![2].replace(/\s+/g, "")), (ch) => ch.charCodeAt(0));
  if (bin.length > 5 * 1024 * 1024) gagal("Ukuran file maksimal 5 MB.");
  const pdf = bin[0] === 0x25 && bin[1] === 0x50 && bin[2] === 0x44 && bin[3] === 0x46, jpg = bin[0] === 0xff && bin[1] === 0xd8;
  if (!pdf && !jpg) gagal("File harus PDF atau foto JPG.");
  const tipe = pdf ? "application/pdf" : "image/jpeg";
  const path = `${folder}/${sekarang().tgl.slice(0, 4)}/${acak(8)}.${pdf ? "pdf" : "jpg"}`;
  const up = await db.storage.from("dokumen").upload(path, bin, { contentType: tipe });
  if (up.error) gagal("File gagal disimpan. Coba lagi.");
  return { path, tipe, ukuran: bin.length };
}
const hapusFileArsip = async (path?: string | null) => { if (path) await db.storage.from("dokumen").remove([path]); };
const cekTanggal = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : "");
// Nomor surat keluar berikutnya: urutan berlanjut sepanjang tahun untuk semua kategori.
async function nomorBerikut(kategori: string, tgl: string, s: Record<string, string>) {
  const th = tgl.slice(0, 4);
  const rows: any[] = (await q(db.from("surat").select("nomor").eq("jenis", "keluar").gte("tanggal", th + "-01-01").lte("tanggal", th + "-12-31"))) ?? [];
  const urut = rows.reduce((mx: number, r: any) => Math.max(mx, urutDariNomor(r.nomor)), 0) + 1;
  return formatNomor(urut, kategori, teks(s.surat_kode, 10) || "BGC", tgl);
}
// Simpan baris surat keluar dengan nomor otomatis; ulangi bila nomor bentrok (dua admin menyimpan bersamaan).
async function simpanSuratKeluar(baris: Record<string, unknown>, kategori: string, tgl: string, s: Record<string, string>, nomorManual = "") {
  for (let i = 0; i < 5; i++) {
    const nomor = nomorManual || await nomorBerikut(kategori, tgl, s);
    const { data, error } = await db.from("surat").insert({ ...baris, nomor }).select().single();
    if (!error) return data;
    if (error.code !== "23505") { console.error(error); gagal("Surat gagal disimpan: " + (error.message || "")); }
    if (nomorManual) gagal(`Nomor surat ${nomorManual} sudah dipakai surat lain.`);
  }
  gagal("Nomor surat bentrok. Coba simpan lagi.");
}
const namaFileAman = (s: string) => String(s || "surat").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "surat";
function dataSuratPdf(s: Record<string, string>, v: { tanggal: string; nomor: string; lampiran: string; perihal: string; tujuan: string; isi: string }) {
  return {
    tempat: namaUsaha(s), alamatUsaha: alamatUsaha(s), kota: teks(s.surat_kota, 60), tanggal: tglPanjang(v.tanggal), nomor: v.nomor,
    lampiran: v.lampiran, perihal: v.perihal, tujuan: v.tujuan, isi: v.isi,
    penanda: teks(s.kontrak_pemilik, 80) || "Pemilik " + namaUsaha(s), jabatan: teks(s.surat_penanda_jabatan, 60) || "Pemilik",
  };
}
const keDataUrl = (bin: Uint8Array) => { let x = ""; for (let i = 0; i < bin.length; i += 0x8000) x += String.fromCharCode(...bin.subarray(i, i + 0x8000)); return "data:application/pdf;base64," + btoa(x); };

// Gaji dibayar setelah bulan kerja selesai: slip pembayaran Januari memakai rekap absen Desember.
const bulanSebelum = (ym: string) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 2, 1)).toISOString().slice(0, 7);
// Rekap absen satu staf untuk satu bulan ("2026-12"), dilampirkan saat slip gaji dikirim lewat email.
async function lampiranRekapAbsen(pegawaiId: number, periode: string, s: Record<string, string>) {
  const p: any = await q(db.from("pegawai").select("id,nama,id_staf,created_at").eq("id", pegawaiId).maybeSingle());
  if (!p) return null;
  const awal = periode + "-01", akhir = new Date(Date.UTC(+periode.slice(0, 4), +periode.slice(5, 7), 0)).toISOString().slice(0, 10);
  const absensi: any[] = (await q(db.from("absensi").select("*").eq("pegawai_id", p.id).gte("tanggal", awal).lte("tanggal", akhir))) ?? [];
  const r = hitungRekapAbsen({ awal, akhir, hariIni: sekarang().tgl, dibuat: String(p.created_at || "").slice(0, 10), absensi, pengaturan: s });
  return {
    filename: `Rekap-Absen-${periode}-${namaFileAman(p.nama)}.pdf`, contentType: "application/pdf",
    content: await buatPdfRekapAbsen({ tempat: namaUsaha(s), nama: p.nama, idStaf: p.id_staf, periode, rekap: r, logo: await logoPng() }),
  };
}

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const tambahHari = (tgl: string, n: number) => { const d = new Date(tgl + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const tglPendek = (t: string) => `${+t.slice(8)} ${BULAN[+t.slice(5, 7) - 1]} ${t.slice(0, 4)}`;
const selisihMenit = (dari: string, ke: string) => (menit(ke) - menit(dari) + 1440) % 1440;
// Senin–Minggu minggu lalu (dilihat dari tanggal hari ini, WIB).
function mingguLalu(hariIni: string) {
  const seninIni = tambahHari(hariIni, -((hariDari(hariIni) + 6) % 7));
  return { awal: tambahHari(seninIni, -7), akhir: tambahHari(seninIni, -1) };
}

async function susunLaporan(p: any, s: Record<string, string>, awal: string, akhir: string) {
  const rows = await q(db.from("absensi").select("*").eq("pegawai_id", p.id).gte("tanggal", awal).lte("tanggal", akhir));
  const per: Record<string, any> = Object.fromEntries(rows.map((x: any) => [x.tanggal, x]));
  const sh = daftarShift(s) as Record<string, string[]>;
  const tol = +(s.toleransi_menit || 0);
  const hk = String(s.hari_kerja || "0,1,2,3,4,5,6").split(",").map(Number);
  const mulai = String(p.created_at || "").slice(0, 10);
  const n = { hadir: 0, telat: 0, telatMenit: 0, alpa: 0, lain: 0 };
  const baris: { tgl: string; masuk: string; ket: string; warna: string }[] = [];
  for (let t = awal; t <= akhir; t = tambahHari(t, 1)) {
    const x = per[t];
    let masuk = "–", ket = "", warna = "#475569";
    if (x && x.status === "Hadir") {
      n.hadir++;
      const jm = x.jadwal_masuk ? String(x.jadwal_masuk).slice(0, 5) : (sh[x.shift] || sh.Siang)[0];
      masuk = String(x.jam_masuk || "").slice(0, 5) || "–";
      const cat: string[] = [];
      const d = x.jam_masuk ? selisihMenit(jm, x.jam_masuk) : 0;
      if (d > tol && d < 720) { n.telat++; n.telatMenit += d; cat.push(`Terlambat ${d} menit`); }
      ket = (x.shift ? `Shift ${x.shift}` : "Hadir") + (cat.length ? " · " + cat.join(" · ") : " · Tepat waktu");
      warna = cat.length ? "#b45309" : "#15803d";
    } else if (x) {
      n.lain++; ket = x.status + (x.keterangan ? ` (${x.keterangan})` : ""); warna = "#1d4ed8";
    } else if (hk.includes(hariDari(t)) && t >= mulai) {
      n.alpa++; ket = "Tidak masuk / tidak absen"; warna = "#b91c1c";
    } else { ket = "Libur"; warna = "#94a3b8"; }
    baris.push({ tgl: t, masuk, ket, warna });
  }
  const nama = String(p.nama || "").trim();
  const panggil = nama.split(/\s+/)[0] ? nama.split(/\s+/)[0][0].toUpperCase() + nama.split(/\s+/)[0].slice(1) : "";
  const periode = `${tglPendek(awal)} – ${tglPendek(akhir)}`;
  const masalah = n.telat + n.alpa;
  const tempat = s.nama_instansi || s.lokasi_nama || "Batang Garing";
  const pembuka = masalah
    ? `Berikut catatan absen kamu minggu lalu. Ada ${[n.telat ? `${n.telat}x terlambat` : "", n.alpa ? `${n.alpa} hari tidak masuk` : ""].filter(Boolean).join(", ")}. Yuk diperbaiki minggu ini ya.`
    : "Mantap! Minggu lalu kamu tidak pernah terlambat dan tidak pernah bolos. Terima kasih, pertahankan ya!";
  const kotak = (v: number | string, l: string, c: string) => `<td width="25%" style="padding:10px 6px;text-align:center;background:#f8fafc;border-radius:10px"><div style="font-size:22px;font-weight:800;color:${c}">${v}</div><div style="font-size:12px;color:#64748b">${l}</div></td>`;
  const html = `<!doctype html><html><body style="margin:0;background:#f4eeef;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<div style="max-width:560px;margin:0 auto;padding:20px 12px">
<div style="background:#6b0f1a;color:#fff;border-radius:16px 16px 0 0;padding:20px 22px">
<div style="font-size:13px;opacity:.8">${esc(tempat)} · Laporan Absen Mingguan</div>
<div style="font-size:21px;font-weight:800;margin-top:4px">Halo ${esc(panggil)} 👋</div>
<div style="font-size:14px;opacity:.9;margin-top:2px">${esc(periode)}</div></div>
<div style="background:#fff;border-radius:0 0 16px 16px;padding:20px 22px">
<p style="margin:0 0 16px;font-size:15px;line-height:1.5">${esc(pembuka)}</p>
<table role="presentation" width="100%" cellspacing="6" style="border-collapse:separate;margin:0 -6px 12px"><tr>
${kotak(n.hadir, "Hadir", "#15803d")}${kotak(n.telat, "Terlambat", n.telat ? "#b45309" : "#0f172a")}${kotak(n.alpa, "Tidak masuk", n.alpa ? "#b91c1c" : "#0f172a")}${kotak(n.lain, "Cuti/Izin", "#0f172a")}
</tr></table>
<table role="presentation" width="100%" style="border-collapse:collapse;font-size:13px">
<tr style="background:#f1f5f9;color:#475569"><th align="left" style="padding:8px">Hari</th><th align="left" style="padding:8px">Masuk</th><th align="left" style="padding:8px">Keterangan</th></tr>
${baris.map((b) => `<tr style="border-top:1px solid #e2e8f0"><td style="padding:8px;white-space:nowrap">${HARI[hariDari(b.tgl)]}<br><span style="color:#94a3b8;font-size:12px">${tglPendek(b.tgl)}</span></td><td style="padding:8px">${b.masuk}</td><td style="padding:8px;color:${b.warna};font-weight:600">${esc(b.ket)}</td></tr>`).join("")}
</table>
${n.telat ? `<p style="margin:16px 0 0;font-size:13px;color:#64748b">Total terlambat minggu lalu: <b>${n.telatMenit} menit</b>.</p>` : ""}
<p style="margin:12px 0 0;font-size:13px;color:#64748b">Kalau ada yang tidak sesuai (misalnya sudah absen tapi tercatat tidak masuk), hubungi admin ${esc(tempat)}.</p>
</div><p style="text-align:center;font-size:11px;color:#94a3b8;margin:12px 0">Email ini dikirim otomatis setiap Senin oleh sistem absen ${esc(tempat)}.</p></div></body></html>`;
  const text = [`Halo ${panggil},`, `Laporan absen ${tempat} ${periode}.`, pembuka, "",
    ...baris.map((b) => `${HARI[hariDari(b.tgl)]} ${tglPendek(b.tgl)}: masuk ${b.masuk} - ${b.ket}`), "",
    `Hadir ${n.hadir}, terlambat ${n.telat}, tidak masuk ${n.alpa}, cuti/izin ${n.lain}.`].join("\n");
  return { subjek: `Laporan Absen Mingguan ${periode} · ${tempat}`, html, text, ringkas: n, periode };
}

let smtp: any = null;
function pengirim() {
  const pass = (Deno.env.get("GMAIL_APP_PASSWORD") || "").replace(/\s+/g, "");
  if (!pass) return null;
  const user = Deno.env.get("GMAIL_USER") || "batanggaringcoffe@gmail.com";
  if (!smtp) smtp = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass } });
  return { user, t: smtp };
}
async function kirimLaporan(p: any, s: Record<string, string>, awal: string, akhir: string) {
  const kp = pengirim();
  if (!kp) return { ok: false, pesan: "Email pengirim belum disiapkan (sandi aplikasi Gmail belum diisi)." };
  const L = await susunLaporan(p, s, awal, akhir);
  try {
    await kp.t.sendMail({ from: `"${(s.nama_instansi || "Batang Garing").replace(/"/g, "")} Absensi" <${kp.user}>`, to: p.email, subject: L.subjek, html: L.html, text: L.text });
    await db.from("laporan_kirim").insert({ minggu_awal: awal, pegawai_id: p.id, email: p.email, status: "terkirim" });
    return { ok: true, pesan: "terkirim" };
  } catch (e) {
    const m = String((e as Error)?.message || e).slice(0, 300);
    await db.from("laporan_kirim").insert({ minggu_awal: awal, pegawai_id: p.id, email: p.email, status: "gagal", pesan: m });
    return { ok: false, pesan: m };
  }
}
async function kirimSemua(s: Record<string, string>, awal: string, akhir: string, ulang = false) {
  const peg = await q(db.from("pegawai").select("*").eq("aktif", true).eq("pending", false).not("email", "is", null));
  const sudah = ulang ? [] : await q(db.from("laporan_kirim").select("pegawai_id").eq("minggu_awal", awal).eq("status", "terkirim"));
  const skip = new Set(sudah.map((x: any) => x.pegawai_id));
  let ok = 0, gagalN = 0; const err: string[] = [];
  for (const p of peg) {
    if (!p.email || skip.has(p.id)) continue;
    const h = await kirimLaporan(p, s, awal, akhir);
    if (h.ok) ok++; else { gagalN++; err.push(`${p.nama}: ${h.pesan}`); }
  }
  const tanpa = (await q(db.from("pegawai").select("nama").eq("aktif", true).eq("pending", false).is("email", null))).map((x: any) => x.nama);
  return { terkirim: ok, gagal: gagalN, error: err.slice(0, 5), tanpa_email: tanpa };
}

async function cutiTerpakai(pid: number, ym: string) {
  const { count } = await db.from("absensi").select("*", { count: "exact", head: true })
    .eq("pegawai_id", pid).eq("status", "Cuti").gte("tanggal", ym + "-01").lte("tanggal", ym + "-31");
  return count ?? 0;
}

// Absen hari ini. Absen pulang dihapus (16 Des 2026): staf cukup absen masuk satu kali per hari.
async function absenAktif(pid: number, _s: Record<string, string>) {
  const n = sekarang();
  const hariIni = await q(db.from("absensi").select("*").eq("pegawai_id", pid).eq("tanggal", n.tgl).maybeSingle());
  return { absen: hariIni, hariIni };
}

// ---------- aksi ----------
type Ctx = { ip: string; ua: string };
const AKSI: Record<string, (b: any, c: Ctx) => Promise<unknown>> = {
  async info() {
    const s = await pengaturan();
    const { count } = await db.from("admin_akun").select("*", { count: "exact", head: true });
    return { serverMs: Date.now(), tz: TZ, nama: s.nama_instansi, daftar_buka: s.daftar_buka === "1", kontrak_daftar: s.kontrak_buka === "1", wajah_cek: cekWajahAktif(s), admin_ada: (count ?? 0) > 0, email_siap: !!pengirim() };
  },

  async daftar(b, c) {
    const s = await pengaturan();
    if (s.daftar_buka !== "1") gagal("Pendaftaran sedang ditutup. Hubungi admin.");
    const nama = cekNamaKtp(b.nama), hp = String(b.no_hp ?? "").replace(/[^0-9+]/g, "");
    if (!/^(\+62|62|0)8\d{7,12}$/.test(hp)) gagal("Nomor HP/WhatsApp tidak valid. Contoh: 081234567890");
    const email = b.email === undefined ? null : cekEmail(b.email);
    if (b.email !== undefined && !email) gagal("Alamat email tidak valid. Contoh: nama@gmail.com");
    const h = typeof b.device === "string" && /^[a-f0-9]{48}$/.test(b.device) ? await sha256(b.device) : null;
    const dd = await bacaDataDiri(b, null, false);
    // Kontrak kerja menjadi tahap kedua pendaftaran: akun baru selesai setelah staf menyetujui kontrak.
    const wajibKontrak = s.kontrak_buka === "1";
    if (wajibKontrak && b.setuju_kontrak !== true) gagal("Baca dan setujui kontrak kerja terlebih dahulu.");
    const wajah = vektorWajah(b.wajah);
    if (cekWajahAktif(s)) {
      if (!b.setuju_wajah) gagal("Centang persetujuan penyimpanan foto wajah.");
      if (!wajah) gagal("Foto wajah belum diambil atau wajah tidak terdeteksi. Ambil ulang foto wajah.");
    }
    const otomatis = s.daftar_otomatis === "1";
    const kode = await kodeBaru();
    const p = await q(db.from("pegawai").insert({
      nama, no_hp: hp, email, ...dd, ...mulaiDariStaf(b), ...jabatanDariStaf(b), data_diri_at: new Date().toISOString(), kode, aktif: otomatis, pending: !otomatis, device_hash: h, device_info: h ? namaPerangkat(c.ua) : null, device_at: h ? new Date().toISOString() : null,
      wajah, wajah_at: wajah ? new Date().toISOString() : null,
    }).select().single());
    const ktp = await simpanKtp(b.foto_ktp, p.id).catch(() => null);
    if (ktp) await q(db.from("pegawai").update({ foto_ktp: ktp }).eq("id", p.id));
    if (wajah) {
      const fw = await simpanJpeg(b.foto_wajah, `wajah/${p.id}_${acak(4)}.jpg`, 1024 * 1024).catch(() => null);
      if (fw) await q(db.from("pegawai").update({ foto_wajah: fw }).eq("id", p.id));
    }
    let id_staf: string | null = null;
    if (wajibKontrak) {
      try { id_staf = await tandatanganiKontrak(p, s, c, true); }
      catch (e) { console.error("kontrak saat daftar gagal", e); }
    }
    return { kode, nama, otomatis, id_staf, email, token: otomatis ? await buatSesi("pegawai", p.id) : null };
  },

  async login_kode(b, c) {
    if (await diblok(c.ip)) gagal("Terlalu banyak percobaan salah. Coba lagi 15 menit lagi.");
    const kode = String(b.kode ?? "").replace(/\D/g, "");
    const p = kode.length === 6 ? await q(db.from("pegawai").select("*").eq("kode", kode).maybeSingle()) : null;
    if (!p) { await catatGagal(c.ip); gagal("Kode tidak dikenal. Periksa lagi 6 angka kode Anda."); }
    if (p.pending && !p.isi_ulang) gagal("Pendaftaran Anda masih menunggu persetujuan admin.");
    if (!p.aktif && !p.pending) gagal("Akun Anda tidak aktif. Hubungi admin.");
    const err = await cekPerangkat(p, b.device, c.ua);
    if (err) gagal(err);
    return { token: await buatSesi("pegawai", p.id) };
  },

  async logout(b) {
    if (typeof b.token === "string") await q(db.from("sesi").delete().eq("token_hash", await sha256(b.token)));
    return { ok: true };
  },

  async pegawai_home(b, c) {
    const p = await pegawaiDariSesi(b, c.ua, true);
    // Pendaftar yang belum disetujui hanya mendapat formulir isi ulang, bukan halaman absen.
    if (p.pending) return { serverMs: Date.now(), menunggu: true, isi_ulang: { alasan: p.isi_ulang.alasan }, pegawai: { nama: p.nama } };
    const s = await pengaturan();
    const n = sekarang();
    const { absen, hariIni } = await absenAktif(p.id, s);
    const riwayat = await q(db.from("absensi").select("tanggal,status,jam_masuk,jam_pulang,keterangan,shift,jadwal_masuk,jadwal_pulang")
      .eq("pegawai_id", p.id).gte("tanggal", n.ym + "-01").lte("tanggal", n.ym + "-31").order("tanggal", { ascending: false }));
    const jatah = Math.max(0, +(s.jatah_libur || 2));
    const kBuka = kontrakDibuka(s, n.tgl), kPer = periodeKontrak(s);
    const kAda = kBuka ? await q(db.from("kontrak").select("id,disetujui_at").eq("pegawai_id", p.id).eq("periode", kPer).maybeSingle()) : null;
    const surat = await q(db.from("surat_kerja").select("id,nomor,terbit_at").eq("pegawai_id", p.id).not("file_pdf", "is", null).order("id", { ascending: false }).limit(1).maybeSingle());
    return {
      serverMs: Date.now(), tz: TZ, hari_ini: n.tgl, surat: surat ?? null, isi_ulang: p.isi_ulang ? { alasan: p.isi_ulang.alasan } : null,
      kontrak: { wajib: kBuka && !kAda, periode: kPer, disetujui_at: kAda?.disetujui_at ?? null },
      pegawai: { nama: p.nama, id_staf: p.id_staf || null, kode: p.id_staf ? p.kode : null, jabatan: p.jabatan || "", email: p.email || null, no_hp: p.no_hp || "", data_lengkap: dataLengkap(p), ada_ktp: !!p.foto_ktp, nama_bank: p.nama_bank || "" }, absen, ada_hari_ini: !!hariIni, riwayat,
      shift: shiftPegawai(s, p, n.tgl), toleransi: +(s.toleransi_menit || 0),
      lokasi: s.lokasi_lat && s.lokasi_lng ? { nama: s.lokasi_nama, lat: +s.lokasi_lat, lng: +s.lokasi_lng, radius: +s.lokasi_radius } : null,
      wajib_lokasi: s.wajib_lokasi === "1", wajib_foto: s.wajib_foto === "1", nama_tempat: s.lokasi_nama || s.nama_instansi,
      wajah_cek: cekWajahAktif(s),
      jatah_cuti: jatah, sisa_cuti: Math.max(0, jatah - await cutiTerpakai(p.id, n.ym)),
    };
  },

  async simpan_email(b, c) {
    const p = await pegawaiDariSesi(b, c.ua);
    const email = cekEmail(b.email);
    if (!email) gagal("Alamat email tidak valid. Contoh: nama@gmail.com");
    await q(db.from("pegawai").update({ email }).eq("id", p.id));
    return { pesan: "Email tersimpan. Laporan absen mingguan akan dikirim ke " + email + " setiap Senin pagi.", email };
  },

  // Pegawai lama melengkapi data diri untuk kontrak kerja (NIK, email, HP, rekening, foto KTP).
  async simpan_data_diri(b, c) {
    const p = await pegawaiDariSesi(b, c.ua, true);
    const s = await pengaturan();
    const email = cekEmail(b.email);
    if (!email) gagal("Alamat email tidak valid. Contoh: nama@gmail.com");
    const hp = String(b.no_hp ?? "").replace(/[^0-9+]/g, "");
    if (!/^(\+62|62|0)8\d{7,12}$/.test(hp)) gagal("Nomor HP/WhatsApp tidak valid. Contoh: 081234567890");
    const baruKtp = /^data:image\/jpeg;base64,/.test(String(b.foto_ktp ?? ""));
    if (belumIsiUlang(p)) {
      if (b.nama === undefined) gagal("Isi nama lengkap sesuai KTP. Jika kolom nama tidak terlihat, muat ulang halaman.");
      if (p.isi_ulang.foto && !baruKtp) gagal("Foto KTP harus diambil ulang.");
    }
    const dd = await bacaDataDiri(b, p.id, !!p.foto_ktp);
    const upd: Record<string, unknown> = { email, no_hp: hp, ...dd, ...mulaiDariStaf(b, p), ...jabatanDariStaf(b, p), data_diri_at: new Date().toISOString() };
    if (b.nama !== undefined) upd.nama = cekNamaKtp(b.nama);
    // Bila kontrak masih harus ditandatangani, permintaan isi ulang baru selesai setelah tanda tangan.
    const kontrak = s.kontrak_buka === "1" && (p.pending || kontrakDibuka(s, sekarang().tgl));
    if (p.isi_ulang && !kontrak) upd.isi_ulang = null;
    if (baruKtp) {
      const ktp = await simpanKtp(b.foto_ktp, p.id);
      if (!ktp) gagal("Foto KTP gagal disimpan. Coba lagi.");
      upd.foto_ktp = ktp;
      if (p.foto_ktp) await db.storage.from("dokumen").remove([p.foto_ktp]);
    }
    await q(db.from("pegawai").update(upd).eq("id", p.id));
    return { pesan: "Data diri tersimpan. Terima kasih! Data ini dipakai admin untuk membuat kontrak kerja.", kontrak };
  },

  // Data diri pegawai sendiri (untuk mengisi ulang formulir daftar ulang).
  async data_diri_saya(b, c) {
    const p = await pegawaiDariSesi(b, c.ua, true);
    return { nama: p.nama, sudah_isi: !!p.data_diri_at, isi_ulang: belumIsiUlang(p) ? { alasan: p.isi_ulang.alasan, foto: !!p.isi_ulang.foto } : null, id_staf: p.id_staf || "", email: p.email || "", no_hp: p.no_hp || "", nik: p.nik || "", tempat_lahir: p.tempat_lahir || "", tgl_lahir: p.tgl_lahir || "", jenis_kelamin: p.jenis_kelamin || "", alamat: p.alamat || "", nama_bank: p.nama_bank || "", no_rekening: p.no_rekening || "", tgl_mulai_kerja: p.tgl_mulai_kerja || "", mulai_dikunci: p.tgl_mulai_oleh === "admin", jabatan: p.jabatan || "", jabatan_khusus: jabatanKhusus(p.jabatan), ada_ktp: !!p.foto_ktp };
  },

  // Pratinjau kontrak untuk calon staf (tahap kedua pendaftaran), diisi dari data tahap pertama. Belum menyimpan apa pun.
  async kontrak_pratinjau_daftar(b) {
    const s = await pengaturan();
    if (s.daftar_buka !== "1") gagal("Pendaftaran sedang ditutup. Hubungi admin.");
    if (s.kontrak_buka !== "1") return { wajib: false };
    const nama = cekNamaKtp(b.nama), hp = String(b.no_hp ?? "").replace(/[^0-9+]/g, "");
    if (!/^(\+62|62|0)8\d{7,12}$/.test(hp)) gagal("Nomor HP/WhatsApp tidak valid. Contoh: 081234567890");
    const email = cekEmail(b.email);
    if (!email) gagal("Alamat email tidak valid. Contoh: nama@gmail.com");
    const dd = await bacaDataDiri(b, null, true);
    return { wajib: true, ...teksKontrak({ nama, no_hp: hp, email, ...dd, ...mulaiDariStaf(b), ...jabatanDariStaf(b) }, s, sekarang().tgl, true) };
  },

  // Staf mengunduh Surat Keterangan Kerja miliknya sendiri.
  async surat_saya(b, c) {
    const p = await pegawaiDariSesi(b, c.ua);
    const r = await q(db.from("surat_kerja").select("file_pdf").eq("pegawai_id", p.id).not("file_pdf", "is", null).order("id", { ascending: false }).limit(1).maybeSingle());
    if (!r) gagal("Surat Keterangan Kerja belum terbit.");
    const { data } = await db.storage.from("dokumen").createSignedUrl(r.file_pdf, 300, { download: namaFileSurat(p.nama) });
    if (!data?.signedUrl) gagal("File surat tidak ditemukan. Hubungi admin.");
    return { url: data!.signedUrl };
  },

  async kontrak_pratinjau(b, c) {
    const p = await pegawaiDariSesi(b, c.ua, true);
    if (!dataLengkap(p)) gagal("Lengkapi data diri terlebih dahulu.");
    if (belumIsiUlang(p)) gagal("Isi ulang data diri sesuai KTP terlebih dahulu.");
    return teksKontrak(p, await pengaturan(), sekarang().tgl, !!p.pending);
  },

  // Staf klik Setuju = tanda tangan elektronik. PDF dibuat dan diarsipkan, lalu menunggu persetujuan pemilik
  // di panel admin. Email PDF dikirim pemilik dari panel admin ke email yang didaftarkan staf.
  async kontrak_setuju(b, c) {
    const p = await pegawaiDariSesi(b, c.ua, true);
    const s = await pengaturan();
    const n = sekarang();
    if (!(p.pending ? s.kontrak_buka === "1" : kontrakDibuka(s, n.tgl))) gagal("Daftar ulang kontrak belum dibuka.");
    if (belumIsiUlang(p)) gagal("Isi ulang data diri sesuai KTP terlebih dahulu.");
    if (!dataLengkap(p)) gagal("Lengkapi data diri sesuai KTP terlebih dahulu.");
    if (b.setuju !== true) gagal("Centang persetujuan kontrak dan peraturan kerja.");
    const per = periodeKontrak(s);
    const ada = await q(db.from("kontrak").select("id").eq("pegawai_id", p.id).eq("periode", per).maybeSingle());
    if (ada) gagal("Kontrak periode ini sudah Anda setujui.");
    await tandatanganiKontrak(p, s, c, !!p.pending);
    if (p.isi_ulang) await q(db.from("pegawai").update({ isi_ulang: null }).eq("id", p.id));
    return {
      pesan: `Kontrak sudah kamu tanda tangani secara elektronik pada ${tglPanjang(n.tgl)} pukul ${n.jam.slice(0, 5)} WIB. Kontrak sedang menunggu persetujuan pemilik.`,
      email: p.email, terkirim: false, id_staf: p.id_staf,
    };
  },

  // Error yang terjadi di HP pegawai (JavaScript / kamera / pengenal wajah), dicatat untuk diagnosa.
  async lapor_error(b, c) {
    const h = typeof b.token === "string" && b.token.length >= 20 ? await sha256(b.token) : null;
    await db.from("log_gagal").insert({ aksi: "hp:" + teks(b.jenis, 40), pesan: teks(b.pesan, 500), token_hash: h, ip: c.ip, ua: c.ua, info: b.info && typeof b.info === "object" ? b.info : null });
    return { ok: true };
  },

  async laporan_mingguan(b) {
    const s = await pengaturan();
    if (!s.cron_kunci || String(b.kunci ?? "") !== s.cron_kunci) gagal("Tidak diizinkan.");
    if (s.laporan_email === "0") return { pesan: "Laporan email dimatikan." };
    const { awal, akhir } = mingguLalu(sekarang().tgl);
    return await kirimSemua(s, awal, akhir);
  },

  async absen(b, c) {
    const p = await pegawaiDariSesi(b, c.ua);
    const s = await pengaturan();
    const n = sekarang();
    const { absen } = await absenAktif(p.id, s);
    const aksi = b.aksi;
    if (aksi !== "masuk") gagal("Absen pulang sudah tidak dipakai. Cukup absen masuk saja. Muat ulang halaman.");
    if (absen) gagal("Hari ini Anda sudah absen. Muat ulang halaman.");
    // Alternatif bila foto tidak bisa diambil (kamera rusak / tidak bisa dibuka): absen tetap tercatat dengan
    // lokasi GPS dan alasan, lalu ditandai "tanpa foto" untuk diperiksa admin.
    const tanpaFoto = b.tanpa_foto === true;
    const alasanTF = teks(b.alasan_tanpa_foto, 100);
    if (tanpaFoto && alasanTF.length < 3) gagal("Pilih alasan kenapa foto tidak bisa diambil.");
    // Perangkat / browser apa pun diterima. Temuan perangkat tak biasa hanya ditandai untuk admin.
    const flag = [teks(b.gps_flag), teks(b.blok, 160) ? "perangkat: " + teks(b.blok, 160) : "", dariHp(c.ua, !!b.touch) ? "" : "absen dari laptop/PC"]
      .filter(Boolean).join("; ").slice(0, 300) || null;
    const flagAkhir = () => [flag, gpsLonggar].filter(Boolean).join("; ").slice(0, 300) || null;
    const lat = num(b.lat), lng = num(b.lng), akurasi = num(b.akurasi);
    let jarak: number | null = null, gpsLonggar = "";
    const diatur = !!(s.lokasi_lat && s.lokasi_lng);
    if (lat !== null && lng !== null && diatur) jarak = Math.round(jarakMeter(lat, lng, +s.lokasi_lat, +s.lokasi_lng) * 10) / 10;
    if (s.wajib_lokasi === "1" && diatur) {
      if (jarak === null) gagal("Lokasi GPS belum terbaca. Aktifkan GPS dan izinkan akses lokasi.");
      // GPS di dalam ruangan sering meleset puluhan meter. Selisih karena akurasi GPS (maks 50 m) dimaafkan,
      // absennya diterima tetapi ditandai untuk admin.
      const longgar = Math.min(Math.max(akurasi ?? 0, 0), 50);
      if (jarak! - longgar > +s.lokasi_radius) gagal(`Anda berada ${Math.round(jarak!)} m dari ${s.lokasi_nama}. Absen hanya bisa dalam radius ${s.lokasi_radius} m. Jika Anda sudah di lokasi, nyalakan GPS akurasi tinggi lalu tunggu beberapa detik.`);
      if (jarak! > +s.lokasi_radius) gpsLonggar = `di luar radius ${Math.round(jarak!)} m (GPS ±${Math.round(akurasi ?? 0)} m)`;
    }
    // Tanpa foto, lokasi GPS menjadi satu-satunya bukti kehadiran: wajib terbaca dan berada di area cafe.
    if (tanpaFoto && diatur) {
      if (jarak === null) gagal("Absen tanpa foto wajib membaca lokasi GPS. Aktifkan GPS dan izinkan akses lokasi.");
      if (jarak! - Math.min(Math.max(akurasi ?? 0, 0), 50) > +s.lokasi_radius) gagal(`Absen tanpa foto hanya bisa di ${s.lokasi_nama} (radius ${s.lokasi_radius} m). Anda berada ${Math.round(jarak!)} m dari lokasi.`);
    }
    const foto = tanpaFoto ? null : await simpanJpeg(b.foto, `${n.ym}/${n.tgl.replace(/-/g, "")}_${n.jam.replace(/:/g, "")}_${p.id}_${aksi}_${acak(3)}.jpg`);
    if (!foto && s.wajib_foto === "1" && !tanpaFoto) gagal("Foto wajib diambil sebelum absen. Jika kamera tidak bisa dipakai, pilih \"Absen tanpa foto\".");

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
    if (tanpaFoto) {
      wFlag = "absen tanpa foto: " + alasanTF;
      wPesan = " Absen tanpa foto tercatat dan ditandai untuk diperiksa admin.";
    }
    const ket = teks(b.keterangan);
    const sh = shiftPegawai(s, p, n.tgl);
    if (!sh[b.shift]) gagal("Pilih shift terlebih dahulu. Muat ulang halaman bila pilihan shift berubah.");
    await q(db.from("absensi").insert({
      pegawai_id: p.id, tanggal: n.tgl, status: "Hadir", jam_masuk: n.jam, keterangan: ket, ip_masuk: c.ip, foto_masuk: foto,
      lat_masuk: lat, lng_masuk: lng, akurasi_masuk: akurasi, jarak_masuk: jarak, gps_flag_masuk: flagAkhir(),
      shift: b.shift, jadwal_masuk: sh[b.shift][0], jadwal_pulang: sh[b.shift][1],
      wajah_skor_masuk: wSkor, wajah_flag_masuk: wFlag,
    }));
    return { pesan: `Absen masuk shift ${b.shift} tercatat pukul ${n.jam.slice(0, 5)}. Selamat bekerja!` + wPesan, peringatan: !!wPesan };
  },

  // Pegawai hanya bisa mengajukan cuti. Izin sakit tidak ada di aplikasi (hanya diberikan langsung oleh owner).
  async cuti_sakit(b, c) {
    const p = await pegawaiDariSesi(b, c.ua);
    const s = await pengaturan();
    const n = sekarang();
    const { absen } = await absenAktif(p.id, s);
    if (absen) gagal("Hari ini Anda sudah punya catatan absen.");
    if (b.aksi !== "cuti") gagal("Aksi tidak dikenal.");
    const jatah = Math.max(0, +(s.jatah_libur || 2));
    if (await cutiTerpakai(p.id, n.ym) >= jatah) gagal(`Jatah cuti bulan ini sudah habis (${jatah} kali).`);
    await q(db.from("absensi").insert({ pegawai_id: p.id, tanggal: n.tgl, status: "Cuti", keterangan: teks(b.keterangan), ip_masuk: c.ip }));
    return { pesan: `Cuti hari ini tercatat. Sisa jatah cuti bulan ini: ${Math.max(0, jatah - await cutiTerpakai(p.id, n.ym))}.` };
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
      q(db.from("pegawai").select("id,nama,nip,no_hp,kode,device_info,device_at,aktif,pending,created_at,foto_wajah,wajah_at,sabtu_penuh,email,nik,nama_bank,no_rekening,foto_ktp,data_diri_at,alamat,jabatan,gaji,id_staf,tempat_lahir,tgl_lahir,jenis_kelamin,tgl_mulai_kerja,tgl_mulai_oleh,isi_ulang").order("nama")),
      q(db.from("absensi").select("*").gte("tanggal", awal).lte("tanggal", akhir).order("tanggal")),
      pengaturan(),
    ]);
    const foto = b.foto || b.foto_wajah ? await urlFotoBanyak([
      ...(b.foto ? absensi.flatMap((r: any) => [r.foto_masuk, r.foto_pulang]) : []),
      ...pegawai.map((p: any) => p.foto_wajah),
    ]) : {};
    const kontrak = b.kontrak ? await q(db.from("kontrak").select("id,pegawai_id,periode,disetujui_at,email,email_status,email_pesan,file_pdf,owner_setuju_at,owner_oleh,nama:data->>nama").order("disetujui_at", { ascending: false })) : [];
    const surat = b.kontrak ? await q(db.from("surat_kerja").select("kontrak_id,nomor,terbit_at").not("file_pdf", "is", null)) : [];
    return { hari_ini: n.tgl, jam: n.jam, bulan, tahun, awal, akhir, pegawai, absensi, pengaturan: s, foto, kontrak, surat };
  },
  async admin_pegawai(b) {
    const adminId = await bacaSesi(b.token, "admin");
    const id = +b.id || 0;
    const nama = teks(b.nama, 80), nip = teks(b.nip, 40), hp = String(b.no_hp ?? "").replace(/[^0-9+]/g, "");
    switch (b.aksi) {
      case "tambah": {
        if (!nama) gagal("Nama wajib diisi.");
        const kode = await kodeBaru();
        await q(db.from("pegawai").insert({ nama, nip, no_hp: hp, kode }));
        return { pesan: `Pegawai ${nama} ditambahkan. Kode absen: ${kode} (berikan ke pegawai).` };
      }
      case "setujui": await q(db.from("pegawai").update({ aktif: true, pending: false }).eq("id", id).eq("pending", true)); return { pesan: "Pendaftaran disetujui. Pegawai sudah bisa absen." };
      case "tolak": {
        const pw = await q(db.from("pegawai").select("foto_wajah,foto_ktp").eq("id", id).eq("pending", true).maybeSingle());
        if (pw?.foto_wajah) await db.storage.from("foto").remove([pw.foto_wajah]);
        if (pw?.foto_ktp) await db.storage.from("dokumen").remove([pw.foto_ktp]);
        await q(db.from("pegawai").delete().eq("id", id).eq("pending", true));
        return { pesan: "Pendaftaran ditolak dan dihapus." };
      }
      case "isi_ulang": {
        // Data diri ditolak: staf harus mengisi ulang. Kontrak periode berjalan dibatalkan karena memuat data yang salah.
        const alasan = teks(b.alasan, 200).replace(/\s+/g, " ");
        if (alasan.length < 5) gagal("Tulis alasan supaya staf tahu apa yang harus diperbaiki.");
        const p = await q(db.from("pegawai").select("id,nama,aktif,pending").eq("id", id).maybeSingle());
        if (!p) gagal("Pegawai tidak ditemukan.");
        if (!p.aktif && !p.pending) gagal("Pegawai ini tidak aktif. Aktifkan dulu sebelum meminta isi ulang.");
        const s = await pengaturan();
        const k = await q(db.from("kontrak").select("id,owner_setuju_at").eq("pegawai_id", id).eq("periode", periodeKontrak(s)).maybeSingle());
        if (k?.owner_setuju_at && b.batalkan_sah !== true) gagal("Kontrak staf ini sudah disetujui pemilik. Muat ulang halaman, lalu centang pembatalan kontrak.");
        const admin = await q(db.from("admin_akun").select("username").eq("id", adminId).maybeSingle());
        await q(db.from("pegawai").update({ isi_ulang: { at: new Date().toISOString(), alasan, foto: b.foto === true, oleh: admin?.username ?? "admin" } }).eq("id", id));
        if (k) await hapusKontrak(k.id);
        return { pesan: `${p.nama} diminta mengisi ulang data.${k ? " Kontrak lamanya dibatalkan dan harus ditandatangani lagi." : ""}` };
      }
      case "batal_isi_ulang": await q(db.from("pegawai").update({ isi_ulang: null }).eq("id", id)); return { pesan: "Permintaan isi ulang dibatalkan." };
      case "reset_hp": await q(db.from("pegawai").update({ device_hash: null, device_info: null, device_at: null }).eq("id", id)); await q(db.from("sesi").delete().eq("peran", "pegawai").eq("ref_id", id)); return { pesan: "Info HP pegawai dihapus. Pegawai bisa login lagi dengan kodenya dari HP / browser mana saja." };
      case "reset_wajah": {
        const p = await q(db.from("pegawai").select("foto_wajah").eq("id", id).maybeSingle());
        if (p?.foto_wajah) await db.storage.from("foto").remove([p.foto_wajah]);
        await q(db.from("pegawai").update({ wajah: null, foto_wajah: null, wajah_at: null, wajah_tambahan: [] }).eq("id", id));
        return { pesan: "Acuan wajah dihapus. Selfie absen berikutnya akan menjadi acuan wajah baru." };
      }
      case "ktp": {
        const p = await q(db.from("pegawai").select("foto_ktp").eq("id", id).maybeSingle());
        if (!p?.foto_ktp) gagal("Pegawai ini belum mengunggah foto KTP.");
        const { data } = await db.storage.from("dokumen").createSignedUrl(p.foto_ktp, 300);
        if (!data?.signedUrl) gagal("Foto KTP tidak ditemukan.");
        return { url: data!.signedUrl };
      }
      case "kode_baru": { const k = await kodeBaru(); await q(db.from("pegawai").update({ kode: k }).eq("id", id)); return { pesan: `Kode absen baru: ${k}. Kode lama tidak bisa dipakai lagi.` }; }
      case "ubah": {
        if (!nama) gagal("Nama wajib diisi.");
        const em = String(b.email ?? "").trim() ? cekEmail(b.email) : null;
        if (String(b.email ?? "").trim() && !em) gagal("Alamat email tidak valid.");
        const nik = String(b.nik ?? "").trim() ? cekNik(b.nik) : null;
        if (String(b.nik ?? "").trim() && !nik) gagal("NIK harus 16 angka.");
        if (nik) { const dup = await q(db.from("pegawai").select("id").eq("nik", nik).neq("id", id).limit(1)); if (dup.length) gagal("NIK ini sudah dipakai pegawai lain."); }
        const rek = String(b.no_rekening ?? "").trim() ? cekRekening(b.no_rekening) : null;
        if (String(b.no_rekening ?? "").trim() && !rek) gagal("No. rekening / No. HP tidak valid (6–20 angka).");
        const mk = String(b.tgl_mulai_kerja ?? "").trim();
        if (mk && !cekTglMulai(mk)) gagal("Tanggal mulai bekerja tidak valid.");
        const mulai = b.tgl_mulai_kerja === undefined ? {} : { tgl_mulai_kerja: mk || null, tgl_mulai_oleh: mk ? "admin" : null };
        await q(db.from("pegawai").update({ ...mulai, nama, nip, no_hp: hp, email: em, nik, nama_bank: teks(b.nama_bank, 40) || null, no_rekening: rek, alamat: teks(b.alamat, 200) || null, tempat_lahir: teks(b.tempat_lahir, 60) || null, tgl_lahir: /^\d{4}-\d{2}-\d{2}$/.test(String(b.tgl_lahir ?? "")) ? b.tgl_lahir : null, jenis_kelamin: b.jenis_kelamin === "L" || b.jenis_kelamin === "P" ? b.jenis_kelamin : null, jabatan: teks(b.jabatan, 60) || null, gaji: teks(b.gaji, 80) || null, aktif: !!b.aktif, sabtu_penuh: !!b.sabtu_penuh }).eq("id", id));
        if (!b.aktif) await q(db.from("sesi").delete().eq("peran", "pegawai").eq("ref_id", id));
        return { pesan: `Data ${nama} disimpan.` };
      }
      case "hapus": {
        const rows = await q(db.from("absensi").select("foto_masuk,foto_pulang").eq("pegawai_id", id));
        const pw = await q(db.from("pegawai").select("foto_wajah,foto_ktp").eq("id", id).maybeSingle());
        if (pw?.foto_ktp) await db.storage.from("dokumen").remove([pw.foto_ktp]);
        const kp = (await q(db.from("kontrak").select("file_pdf").eq("pegawai_id", id))).map((x: any) => x.file_pdf).filter(Boolean);
        kp.push(...(await q(db.from("surat_kerja").select("file_pdf").eq("pegawai_id", id))).map((x: any) => x.file_pdf).filter(Boolean));
        if (kp.length) await db.storage.from("dokumen").remove(kp);
        const f = [...rows.flatMap((r: any) => [r.foto_masuk, r.foto_pulang]), pw?.foto_wajah].filter(Boolean);
        for (let i = 0; i < f.length; i += 100) await db.storage.from("foto").remove(f.slice(i, i + 100));
        await q(db.from("pegawai").delete().eq("id", id));
        return { pesan: "Pegawai beserta seluruh data absennya dihapus." };
      }
    }
    gagal("Aksi tidak dikenal.");
  },
  async admin_absen(b) {
    const adminId = await bacaSesi(b.token, "admin");
    const pid = +b.pegawai_id, tgl = String(b.tanggal ?? "");
    if (!pid || !/^\d{4}-\d{2}-\d{2}$/.test(tgl)) gagal("Data tidak lengkap.");
    if (b.hapus) {
      const r = await q(db.from("absensi").select("foto_masuk,foto_pulang").eq("pegawai_id", pid).eq("tanggal", tgl).maybeSingle());
      if (r) { const f = [r.foto_masuk, r.foto_pulang].filter(Boolean); if (f.length) await db.storage.from("foto").remove(f); }
      await q(db.from("absensi").delete().eq("pegawai_id", pid).eq("tanggal", tgl));
      return { pesan: "Data absen dihapus." };
    }
    const STATUS = ["Hadir", "Cuti", "Izin", "Dinas Luar"];
    const status = STATUS.includes(b.status) ? b.status : "Hadir";
    const norm = (v: unknown) => /^\d{2}:\d{2}$/.test(String(v ?? "")) ? String(v) + ":00" : null;
    const s = await pengaturan();
    const sh = daftarShift(s) as Record<string, string[]>;
    const hadir = status === "Hadir";
    const masuk = hadir ? norm(b.jam_masuk) : null;
    // Absen pulang sudah tidak dipakai: bila form tidak mengirim jam pulang, jam pulang lama dibiarkan.
    const pulang = !hadir ? null : b.jam_pulang === undefined ? undefined : norm(b.jam_pulang);
    if (hadir && !masuk) gagal("Jam masuk wajib diisi untuk status Hadir.");
    const shift = hadir && sh[b.shift] ? b.shift : null;
    // Catat bahwa data diisi / diubah admin. data_asli menyimpan isian pegawai sebelum perubahan admin yang pertama
    // (null bila baris ini dibuat admin sendiri), supaya rekap & bonus tepat waktu tetap bisa ditelusuri.
    const lama = await q(db.from("absensi").select("status,shift,jam_masuk,jam_pulang,jadwal_masuk,jadwal_pulang,data_asli,diubah_admin_at").eq("pegawai_id", pid).eq("tanggal", tgl).maybeSingle());
    const admin = await q(db.from("admin_akun").select("username").eq("id", adminId).maybeSingle());
    const asli = lama ? (lama.diubah_admin_at ? lama.data_asli : { status: lama.status, shift: lama.shift, jam_masuk: lama.jam_masuk, jam_pulang: lama.jam_pulang }) : null;
    // Shift tidak berubah: pertahankan jadwal yang berlaku saat pegawai absen.
    const tetap = lama && lama.shift === shift && lama.jadwal_masuk;
    await q(db.from("absensi").upsert({
      pegawai_id: pid, tanggal: tgl, status, jam_masuk: masuk, jam_pulang: pulang, keterangan: teks(b.keterangan), shift,
      jadwal_masuk: shift ? (tetap ? lama.jadwal_masuk : sh[shift][0]) : null, jadwal_pulang: shift ? (tetap ? lama.jadwal_pulang : sh[shift][1]) : null,
      diubah_admin_at: new Date().toISOString(), diubah_admin_oleh: admin?.username ?? "admin", data_asli: asli,
    }, { onConflict: "pegawai_id,tanggal" }));
    return { pesan: lama ? "Jam absen diubah dan ditandai \"diubah admin\"." : "Absen diisi admin dan ditandai \"diisi admin\"." };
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
    for (const k of ["wajib_lokasi", "wajib_foto", "hanya_hp", "daftar_buka", "daftar_otomatis", "wajah_cek", "laporan_email"]) out[k] = v[k] ? "1" : "0";
    await q(db.from("pengaturan").upsert(Object.entries(out).map(([kunci, nilai]) => ({ kunci, nilai }))));
    return { pesan: "Pengaturan disimpan." };
  },
  async admin_laporan(b) {
    await bacaSesi(b.token, "admin");
    const s = await pengaturan();
    const { awal, akhir } = mingguLalu(sekarang().tgl);
    if (b.aksi === "status") {
      const log = await q(db.from("laporan_kirim").select("minggu_awal,email,status,pesan,waktu,pegawai_id").order("waktu", { ascending: false }).limit(15));
      return { email_siap: !!pengirim(), pengirim: Deno.env.get("GMAIL_USER") || "batanggaringcoffe@gmail.com", awal, akhir, log };
    }
    if (b.aksi === "pratinjau") {
      const p = await q(db.from("pegawai").select("*").eq("id", +b.pegawai_id).maybeSingle());
      if (!p) gagal("Pegawai tidak ditemukan.");
      const L = await susunLaporan(p, s, awal, akhir);
      return { subjek: L.subjek, html: L.html, ke: p.email };
    }
    if (b.aksi === "kirim") {
      if (!pengirim()) gagal("Email pengirim belum disiapkan. Isi dulu sandi aplikasi Gmail di Supabase (lihat petunjuk di halaman ini).");
      if (b.pegawai_id) {
        const p = await q(db.from("pegawai").select("*").eq("id", +b.pegawai_id).maybeSingle());
        if (!p?.email) gagal("Pegawai ini belum punya email.");
        const h = await kirimLaporan(p, s, awal, akhir);
        if (!h.ok) gagal("Gagal mengirim: " + h.pesan);
        return { pesan: `Laporan terkirim ke ${p.email}.` };
      }
      const h = await kirimSemua(s, awal, akhir, true);
      return { pesan: `Laporan terkirim ke ${h.terkirim} pegawai${h.gagal ? `, gagal ${h.gagal}` : ""}.${h.tanpa_email.length ? ` Belum punya email: ${h.tanpa_email.join(", ")}.` : ""}${h.error.length ? " Error: " + h.error.join(" | ") : ""}` };
    }
    gagal("Aksi tidak dikenal.");
  },
  async admin_kontrak(b) {
    const adminId = await bacaSesi(b.token, "admin");
    const s = await pengaturan();
    switch (b.aksi) {
      case "pengaturan":
        return {
          buka: s.kontrak_buka === "1", mulai: s.kontrak_mulai || "", berlaku: berlakuKontrak(s, sekarang().tgl), selesai: s.kontrak_selesai || "", periode: periodeKontrak(s), pemilik: s.kontrak_pemilik || "",
          usaha: namaUsaha(s), alamat_usaha: alamatUsaha(s),
          judul: s.kontrak_judul || "PERJANJIAN KERJA", kontrak: s.kontrak_teks?.trim() ? s.kontrak_teks : KONTRAK_DEFAULT,
          peraturan: s.peraturan_teks?.trim() ? s.peraturan_teks : PERATURAN_DEFAULT, email_siap: !!pengirim(),
        };
      case "simpan": {
        const v = b.nilai ?? {};
        const tgl = (x: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(x ?? "")) ? String(x) : "";
        if (!tgl(v.mulai)) gagal("Isi tanggal mulai daftar ulang.");
        const out: Record<string, string> = {
          kontrak_buka: v.buka ? "1" : "0", kontrak_mulai: tgl(v.mulai), kontrak_berlaku: tgl(v.berlaku), kontrak_selesai: tgl(v.selesai), kontrak_periode: teks(v.periode, 40) || "2027",
          kontrak_pemilik: teks(v.pemilik, 80), kontrak_usaha: teks(v.usaha, 80) || "Batang Garing Coffee", kontrak_alamat_usaha: teks(v.alamat_usaha, 200), kontrak_judul: teks(v.judul, 80) || "PERJANJIAN KERJA",
          kontrak_teks: String(v.kontrak ?? "").slice(0, 20000), peraturan_teks: String(v.peraturan ?? "").slice(0, 20000),
        };
        if (out.kontrak_teks.trim() === KONTRAK_DEFAULT) out.kontrak_teks = "";
        if (out.peraturan_teks.trim() === PERATURAN_DEFAULT) out.peraturan_teks = "";
        await q(db.from("pengaturan").upsert(Object.entries(out).map(([kunci, nilai]) => ({ kunci, nilai }))));
        return { pesan: "Pengaturan kontrak disimpan." };
      }
      case "contoh": {
        // PDF contoh (belum disetujui) untuk memeriksa teks kontrak sebelum dibuka ke staf.
        const p = await q(db.from("pegawai").select("*").eq("id", +b.pegawai_id).maybeSingle());
        if (!p) gagal("Pilih pegawai untuk contoh.");
        const n = sekarang(), T = teksKontrak(p, s, n.tgl);
        const pdf = await buatPdfKontrak({ ...T, alamatUsaha: T.alamat_usaha, nama: p.nama, tanggal: tglPanjang(n.tgl), waktu: n.jam.slice(0, 5), id: "CONTOH", logo: await logoPng(), contoh: true });
        let bin = ""; for (let i = 0; i < pdf.length; i += 0x8000) bin += String.fromCharCode(...pdf.subarray(i, i + 0x8000));
        return { pdf: "data:application/pdf;base64," + btoa(bin), nama: "CONTOH-" + namaFileKontrak(p.nama, T.periode) };
      }
      case "pdf": {
        const k = await q(db.from("kontrak").select("file_pdf").eq("id", +b.id).maybeSingle());
        if (!k?.file_pdf) gagal("PDF kontrak tidak ditemukan.");
        const { data } = await db.storage.from("dokumen").createSignedUrl(k.file_pdf, 300, { download: false });
        return { url: data?.signedUrl };
      }
      case "setujui":
      case "setujui_semua": {
        // Pemilik menyetujui: tanda tangan elektronik pemilik dibubuhkan, PDF dibuat ulang.
        const admin = await q(db.from("admin_akun").select("username").eq("id", adminId).maybeSingle());
        let qy = db.from("kontrak").select("*").is("owner_setuju_at", null);
        if (b.aksi === "setujui") qy = qy.eq("id", +b.id);
        const rows = await q(qy);
        if (!rows.length) gagal(b.aksi === "setujui" ? "Kontrak ini sudah disetujui pemilik." : "Tidak ada kontrak yang menunggu persetujuan.");
        const belum: string[] = [], gagalKirim: string[] = [];
        let terkirim = 0;
        for (const k of rows) {
          k.owner_setuju_at = new Date().toISOString();
          const path = await simpanPdfKontrak(k, await pdfDariKontrak(k, s));
          await q(db.from("kontrak").update({ owner_setuju_at: k.owner_setuju_at, owner_oleh: admin?.username ?? "admin", file_pdf: path, email_status: "belum" }).eq("id", k.id));
          k.file_pdf = path;
          // Kontrak tetap sah walaupun surat gagal terbit; surat bisa diterbitkan lagi dari arsip.
          const alasan = await terbitkanSurat(k, s, admin?.username ?? "admin").catch((e) => { console.error("surat kerja gagal", e); return "PDF surat gagal dibuat"; });
          if (alasan) belum.push(`${k.data?.nama || "Staf"} (${alasan})`);
          // Email terkirim otomatis. Bila gagal, persetujuan tetap tersimpan dan email bisa dikirim lagi dari arsip.
          const h = await kirimKontrakStaf(k, s).catch((e) => { console.error("email kontrak gagal", e); return { status: "gagal", pesan: "terjadi kesalahan server" }; });
          if (h.status === "terkirim") terkirim++; else gagalKirim.push(`${k.data?.nama || "Staf"} (${h.pesan.replace(/\.$/, "")})`);
        }
        const ket = belum.length ? ` Surat Keterangan Kerja belum terbit untuk ${belum.join(", ")}.` : " Surat Keterangan Kerja sudah terbit.";
        return { pesan: (rows.length === 1 ? `Kontrak ${rows[0].data?.nama || ""} disetujui pemilik.` : `${rows.length} kontrak disetujui pemilik.`) + ket + (terkirim ? ` Email terkirim otomatis ke ${terkirim} staf.` : "") + (gagalKirim.length ? ` Email belum terkirim: ${gagalKirim.join(", ")}. Coba lagi dengan tombol Kirim email.` : "") };
      }
      case "surat": {
        const admin = await q(db.from("admin_akun").select("username").eq("id", adminId).maybeSingle());
        const k = await q(db.from("kontrak").select("*").eq("id", +b.id).maybeSingle());
        if (!k) gagal("Kontrak tidak ditemukan.");
        const alasan = await terbitkanSurat(k, s, admin?.username ?? "admin");
        if (alasan) gagal(`Surat belum bisa terbit: ${alasan}.`);
        return { pesan: `Surat Keterangan Kerja ${k.data?.nama || ""} sudah terbit. Staf bisa mengunduhnya di halaman absen.` };
      }
      case "surat_pdf": {
        const r = await q(db.from("surat_kerja").select("file_pdf").eq("kontrak_id", +b.id).maybeSingle());
        if (!r?.file_pdf) gagal("Surat Keterangan Kerja belum terbit.");
        const { data } = await db.storage.from("dokumen").createSignedUrl(r.file_pdf, 300, { download: false });
        return { url: data?.signedUrl };
      }
      case "kirim": {
        const k = await q(db.from("kontrak").select("*").eq("id", +b.id).maybeSingle());
        if (!k?.file_pdf) gagal("PDF kontrak tidak ditemukan.");
        if (!k.owner_setuju_at) gagal("Setujui kontrak ini sebagai pemilik terlebih dahulu.");
        const h = await kirimKontrakStaf(k, s);
        if (h.status !== "terkirim") gagal("Email belum terkirim: " + h.pesan);
        return { pesan: `PDF kontrak${h.ada_surat ? " dan Surat Keterangan Kerja" : ""} dikirim ke ${h.email}.` };
      }
      case "hapus": {
        // Membatalkan persetujuan (mis. salah data): staf bisa daftar ulang lagi.
        await hapusKontrak(+b.id);
        return { pesan: "Kontrak dibatalkan. Staf bisa daftar ulang dan menyetujui kontrak lagi." };
      }
    }
    gagal("Aksi tidak dikenal.");
  },
  async admin_surat(b) {
    const adminId = await bacaSesi(b.token, "admin");
    const s = await pengaturan();
    const admin = async () => (await q(db.from("admin_akun").select("username").eq("id", adminId).maybeSingle()))?.username ?? "admin";
    const isian = () => {
      const kategori = String(b.kategori ?? "");
      const tanggal = cekTanggal(b.tanggal) || sekarang().tgl;
      const v = { kategori, tanggal, tujuan: teks(b.tujuan, 200), perihal: teks(b.perihal, 200), lampiran: teks(b.lampiran, 80), isi: String(b.isi ?? "").replace(/\r/g, "").trim().slice(0, 15000), pegawai_id: +b.pegawai_id || null };
      return v;
    };
    switch (b.aksi) {
      case "daftar": {
        const th = Math.min(2100, Math.max(2000, +b.tahun || +sekarang().tgl.slice(0, 4)));
        const [surat, kontrak, pegawai] = await Promise.all([
          q(db.from("surat").select("id,jenis,kategori,nomor,tanggal,perihal,tujuan,lampiran,pegawai_id,periode,file_path,file_nama,file_tipe,file_ukuran,data,sumber,dibuat_oleh,created_at,diubah_at")
            .gte("tanggal", th + "-01-01").lte("tanggal", th + "-12-31").order("tanggal", { ascending: false }).order("id", { ascending: false })),
          q(db.from("kontrak").select("id,pegawai_id,periode,disetujui_at,email,email_status,owner_setuju_at,owner_oleh,data->>nama,data->>id_staf,data->>judul").order("disetujui_at", { ascending: false })),
          q(db.from("pegawai").select("id,nama,id_staf,email,jabatan,aktif,pending").eq("pending", false).order("nama")),
        ]);
        return {
          tahun: th, hari_ini: sekarang().tgl, surat, kontrak, pegawai, kategori: Object.keys(KATEGORI_SURAT), kategori_masuk: KATEGORI_MASUK, email_siap: !!pengirim(),
          atur: { kode: s.surat_kode || "BGC", kota: s.surat_kota || "", jabatan: s.surat_penanda_jabatan || "Pemilik", penanda: s.kontrak_pemilik || "", usaha: namaUsaha(s), alamat: alamatUsaha(s) },
        };
      }
      case "nomor": {
        const v = isian();
        if (!(v.kategori in KATEGORI_SURAT)) gagal("Pilih jenis surat.");
        return { nomor: await nomorBerikut(v.kategori, v.tanggal, s) };
      }
      case "pratinjau":
      case "buat": {
        const v = isian();
        if (!(v.kategori in KATEGORI_SURAT)) gagal("Pilih jenis surat.");
        if (v.tujuan.length < 2) gagal("Isi tujuan surat (Kepada Yth.).");
        if (v.perihal.length < 3) gagal("Isi perihal surat.");
        if (v.isi.length < 10) gagal("Isi surat masih kosong.");
        if (b.aksi === "pratinjau") {
          const nomor = await nomorBerikut(v.kategori, v.tanggal, s);
          const pdf = await buatPdfSuratArsip({ ...dataSuratPdf(s, { ...v, nomor }), logo: await logoPng(), contoh: true });
          return { pdf: keDataUrl(pdf), nama: `CONTOH-${namaFileAman(v.perihal)}.pdf` };
        }
        const oleh = await admin();
        const baris = await simpanSuratKeluar({ jenis: "keluar", kategori: v.kategori, tanggal: v.tanggal, tujuan: v.tujuan, perihal: v.perihal, lampiran: v.lampiran, isi: v.isi, pegawai_id: v.pegawai_id, sumber: "admin", dibuat_oleh: oleh }, v.kategori, v.tanggal, s);
        try {
          const waktu = new Date().toISOString(), w = wib(waktu);
          const kode = (await sha256(`surat|${baris.id}|${baris.nomor}|${v.tanggal}|${v.perihal}|${v.isi}|${waktu}`)).slice(0, 16).toUpperCase();
          const pdf = await buatPdfSuratArsip({ ...dataSuratPdf(s, { ...v, nomor: baris.nomor }), logo: await logoPng(), tte: { waktu: `${tglPanjang(w.tgl)} ${w.jam} WIB`, kode } });
          const path = `surat/keluar/${v.tanggal.slice(0, 4)}/${baris.id}_${acak(6)}.pdf`;
          const up = await db.storage.from("dokumen").upload(path, pdf, { contentType: "application/pdf" });
          if (up.error) gagal("PDF surat gagal disimpan. Coba lagi.");
          await q(db.from("surat").update({ file_path: path, file_nama: `${namaFileAman(baris.nomor)}-${namaFileAman(v.perihal)}.pdf`, file_tipe: "application/pdf", file_ukuran: pdf.length, data: { tte_waktu: waktu, tte_kode: kode, tte_oleh: oleh } }).eq("id", baris.id));
        } catch (e) { await db.from("surat").delete().eq("id", baris.id); throw e; }
        return { id: baris.id, nomor: baris.nomor, pesan: `Surat ${baris.nomor} dibuat dan diarsipkan.` };
      }
      case "unggah": {
        const v = isian();
        const jenis = b.jenis === "masuk" ? "masuk" : "keluar";
        if (jenis === "keluar" && !(v.kategori in KATEGORI_SURAT)) gagal("Pilih jenis surat.");
        if (jenis === "masuk" && !KATEGORI_MASUK.includes(v.kategori)) gagal("Pilih jenis surat masuk.");
        if (v.tujuan.length < 2) gagal(jenis === "masuk" ? "Isi pengirim surat." : "Isi tujuan surat.");
        if (v.perihal.length < 3) gagal("Isi perihal surat.");
        const nomorManual = teks(b.nomor, 80);
        const f = await simpanFileArsip(b.file, `surat/${jenis}`);
        const oleh = await admin();
        const baris = { jenis, kategori: v.kategori, tanggal: v.tanggal, tujuan: v.tujuan, perihal: v.perihal, lampiran: v.lampiran, isi: v.isi || null, pegawai_id: v.pegawai_id, sumber: "admin", dibuat_oleh: oleh,
          file_path: f.path, file_tipe: f.tipe, file_ukuran: f.ukuran, file_nama: teks(b.file_nama, 120) || `${namaFileAman(v.perihal)}.${f.tipe === "application/pdf" ? "pdf" : "jpg"}` };
        try {
          const r: any = jenis === "keluar" ? await simpanSuratKeluar(baris, v.kategori, v.tanggal, s, nomorManual)
            : await q(db.from("surat").insert({ ...baris, nomor: nomorManual || "-" }).select().single());
          return { id: r.id, nomor: r.nomor, pesan: jenis === "keluar" ? `Surat keluar ${r.nomor} diarsipkan.` : "Surat masuk diarsipkan." };
        } catch (e) { await hapusFileArsip(f.path); throw e; }
      }
      case "lihat": {
        const r: any = await q(db.from("surat").select("file_path,file_nama").eq("id", +b.id).maybeSingle());
        if (!r?.file_path) gagal("File arsip tidak ditemukan.");
        const { data } = await db.storage.from("dokumen").createSignedUrl(r.file_path, 300, b.unduh ? { download: r.file_nama || true } : undefined);
        if (!data?.signedUrl) gagal("File arsip tidak ditemukan.");
        return { url: data!.signedUrl };
      }
      case "kirim": {
        const r: any = await q(db.from("surat").select("*").eq("id", +b.id).maybeSingle());
        if (!r?.file_path) gagal("File arsip tidak ditemukan.");
        const email = cekEmail(b.email);
        if (!email) gagal("Isi email tujuan yang benar.");
        const kp = pengirim();
        if (!kp) gagal("Email pengirim belum disiapkan (sandi aplikasi Gmail belum diisi).");
        const { data } = await db.storage.from("dokumen").download(r.file_path);
        if (!data) gagal("File arsip tidak ditemukan.");
        const tempat = namaUsaha(s);
        // Slip gaji selalu dikirim bersama rekap absennya; slip dari aplikasi biasanya sudah memuatnya di PDF.
        const perluRekap = r.jenis === "gaji" && r.kategori === "Slip Gaji", rekapDiPdf = perluRekap && r.data?.rekap_absen === true;
        let rekap: Awaited<ReturnType<typeof lampiranRekapAbsen>> = null;
        if (perluRekap && !rekapDiPdf && !b.tanpa_rekap) {
          rekap = r.pegawai_id && r.periode ? await lampiranRekapAbsen(r.pegawai_id, r.data?.rekap_periode || bulanSebelum(r.periode), s) : null;
          if (!rekap) return { tanpa_rekap: true, pesan: `Rekap absen tidak ditemukan karena slip ${r.tujuan} tidak terkait dengan pegawai di Absen.` };
        }
        const isi = rekap || rekapDiPdf ? "Slip gaji dan rekap absen terlampir." : "Dokumen terlampir.";
        try {
          await kp!.t.sendMail({
            from: `"${tempat.replace(/"/g, "")}" <${kp!.user}>`, to: email, bcc: kp!.user,
            subject: `${r.perihal}${r.nomor && r.nomor !== "-" ? " · No. " + r.nomor : ""} · ${tempat}`,
            text: `Yth. ${r.tujuan},\n\nBersama email ini kami kirimkan ${r.kategori || "surat"} perihal "${r.perihal}"${r.nomor && r.nomor !== "-" ? " nomor " + r.nomor : ""}. ${isi}\n\nHormat kami,\n${tempat}`,
            html: `<p>Yth. <b>${esc(r.tujuan)}</b>,</p><p>Bersama email ini kami kirimkan ${esc(r.kategori || "surat")} perihal <b>${esc(r.perihal)}</b>${r.nomor && r.nomor !== "-" ? " nomor " + esc(r.nomor) : ""}. ${isi}</p><p>Hormat kami,<br>${esc(tempat)}</p>`,
            attachments: [{ filename: r.file_nama || "surat.pdf", content: new Uint8Array(await data!.arrayBuffer()), contentType: r.file_tipe || "application/pdf" }, ...(rekap ? [rekap] : [])],
          });
        } catch (e) { gagal("Email gagal dikirim: " + String((e as Error)?.message || e).slice(0, 200)); }
        const riwayat = Array.isArray(r.data?.kirim) ? r.data.kirim : [];
        await q(db.from("surat").update({ data: { ...(r.data || {}), kirim: [...riwayat, { email, waktu: new Date().toISOString() }].slice(-20) } }).eq("id", r.id));
        return { pesan: rekap || rekapDiPdf ? `Slip gaji dan rekap absen dikirim ke ${email}.` : `Surat dikirim ke ${email}.` };
      }
      case "hapus": {
        const r: any = await q(db.from("surat").select("file_path").eq("id", +b.id).maybeSingle());
        if (!r) gagal("Surat tidak ditemukan.");
        await hapusFileArsip(r.file_path);
        await q(db.from("surat").delete().eq("id", +b.id));
        return { pesan: "Surat dihapus dari arsip." };
      }
      case "atur": {
        await q(db.from("pengaturan").upsert([
          { kunci: "surat_kode", nilai: teks(b.kode, 10).toUpperCase().replace(/[^A-Z0-9.-]/g, "") || "BGC" },
          { kunci: "surat_kota", nilai: teks(b.kota, 60) },
          { kunci: "surat_penanda_jabatan", nilai: teks(b.jabatan, 60) || "Pemilik" },
        ]));
        return { pesan: "Pengaturan surat disimpan." };
      }
      // Slip gaji dari aplikasi Penggajian (login dengan akun admin absen yang sama).
      // Satu slip gaji dan satu slip THR per staf per bulan: slip yang dibuat ulang menggantikan arsip lama (revisi).
      case "slip_gaji": {
        const bln = +b.bulan, th = +b.tahun;
        if (!(bln >= 1 && bln <= 12 && th >= 2000 && th <= 2100)) gagal("Periode slip tidak valid.");
        const periode = `${th}-${String(bln).padStart(2, "0")}`;
        const kategori = b.jenis_slip === "thr" ? "Slip THR" : "Slip Gaji";
        const nama = teks(b.nama, 80), idStaf = teks(b.id_staf, 30), email = cekEmail(b.email), nomor = teks(b.nomor, 40);
        if (!nama) gagal("Nama staf di slip kosong.");
        if (!/^SG-[0-9A-F]{8}$/.test(nomor)) gagal("Nomor slip tidak valid.");
        const peg: any[] = (await q(db.from("pegawai").select("id,nama,id_staf,email").eq("pending", false))) ?? [];
        const kecil = (x: string) => String(x || "").trim().toLowerCase();
        // ID Staf dicocokkan dari angkanya: BGC-001 di aplikasi Penggajian = BGC-0001 di Absen.
        const noId = (x: string) => { const m = /^bgc-?0*(\d+)$/.exec(kecil(x)); return m ? +m[1] : null; };
        const p = (noId(idStaf) !== null && peg.find((x: any) => noId(x.id_staf) === noId(idStaf))) || (email && peg.find((x: any) => kecil(x.email) === email))
          || peg.find((x: any) => kecil(x.nama) === kecil(nama)) || null;
        const lama: any = p
          ? await q(db.from("surat").select("*").eq("jenis", "gaji").eq("kategori", kategori).eq("periode", periode).eq("pegawai_id", p.id).maybeSingle())
          : await q(db.from("surat").select("*").eq("jenis", "gaji").eq("kategori", kategori).eq("periode", periode).is("pegawai_id", null).ilike("tujuan", nama).maybeSingle());
        // Nomor sama = isi slip sama (mis. disimpan lalu dikirim): file diganti yang terbaru, tidak dihitung revisi.
        const sama = !!lama && lama.nomor === nomor;
        const f = await simpanFileArsip(b.pdf, "gaji");
        if (f.tipe !== "application/pdf") { await hapusFileArsip(f.path); gagal("Slip harus berupa PDF."); }
        const tglSlip = `${periode}-${String(new Date(Date.UTC(th, bln, 0)).getUTCDate()).padStart(2, "0")}`;
        const baris = {
          jenis: "gaji", kategori, nomor, tanggal: tglSlip, periode, perihal: `${kategori} ${teks(b.periode_label, 40) || periode}`, tujuan: p?.nama || nama, pegawai_id: p?.id ?? null,
          file_path: f.path, file_tipe: f.tipe, file_ukuran: f.ukuran, file_nama: teks(b.file_nama, 120) || `Slip-Gaji-${periode}-${namaFileAman(nama)}.pdf`, sumber: "penggajian", dibuat_oleh: await admin(),
          data: { gaji_bersih: num(b.gaji_bersih), penghasilan: num(b.penghasilan), potongan: num(b.potongan), rekap_absen: b.rekap_absen === true, rekap_periode: /^\d{4}-(0[1-9]|1[0-2])$/.test(String(b.rekap_periode)) ? b.rekap_periode : null, id_staf: p?.id_staf || idStaf || null, email: email || p?.email || null, revisi: (lama?.data?.revisi ?? 0) + (lama && !sama ? 1 : 0), nomor_lama: [...(lama?.data?.nomor_lama ?? []), ...(lama && !sama ? [lama.nomor] : [])].slice(-10) },
        };
        if (lama) {
          await q(db.from("surat").update({ ...baris, diubah_at: new Date().toISOString() }).eq("id", lama.id));
          await hapusFileArsip(lama.file_path);
          return { pesan: sama ? `${kategori} ${baris.tujuan} ${periode} sudah ada di arsip.` : `${kategori} ${baris.tujuan} ${periode} diperbarui di arsip (revisi ${baris.data.revisi}).`, pegawai: p?.nama ?? null };
        }
        try { await q(db.from("surat").insert(baris)); } catch (e) { await hapusFileArsip(f.path); throw e; }
        return { pesan: `${kategori} ${baris.tujuan} ${periode} masuk ke arsip Batang Garing.`, pegawai: p?.nama ?? null };
      }
    }
    gagal("Aksi tidak dikenal.");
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
  let bodyAksi = "", bodySub = "", bodyToken: unknown = null, bodyIp = "", bodyUa = "";
  try {
    if (req.method !== "POST") return json({ error: "Metode tidak didukung" }, 405);
    const b = await req.json().catch(() => ({}));
    bodyAksi = teks(b?.aksi_api, 40); bodySub = typeof b?.aksi === "string" ? teks(b.aksi, 20) : ""; bodyToken = b?.token;
    const fn = AKSI[b?.aksi_api];
    if (!fn) return json({ error: "Aksi tidak dikenal" }, 400);
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "0.0.0.0";
    const ua = (req.headers.get("user-agent") ?? "").slice(0, 300);
    bodyIp = ip; bodyUa = ua;
    return json({ ok: true, data: await fn(b, { ip, ua }) });
  } catch (e) {
    if (e instanceof Gagal) {
      // Catat setiap penolakan untuk pegawai (bukan admin) agar penyebab gagal absen bisa ditelusuri.
      if (!String(bodyAksi).startsWith("admin_")) {
        const h = typeof bodyToken === "string" && bodyToken.length >= 20 ? await sha256(bodyToken).catch(() => null) : null;
        await db.from("log_gagal").insert({ aksi: bodyAksi + (bodySub ? ":" + bodySub : ""), pesan: e.message.slice(0, 500), token_hash: h, ip: bodyIp, ua: bodyUa }).then(() => {}, () => {});
      }
      return json({ ok: false, error: e.message });
    }
    console.error(e);
    return json({ ok: false, error: "Terjadi kesalahan server." }, 500);
  }
});
