// Surat Keterangan Kerja: isi surat dan pembuatan PDF satu halaman.
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";
import { tglPanjang } from "./kontrak.ts";

export type DataSurat = {
  nomor: string; tempat: string; alamatUsaha: string; pemilik: string;
  nama: string; id_staf: string; nik: string; ttl: string; jenis_kelamin: string; alamat: string; jabatan: string;
  mulaiKerja: string;       // tanggal pertama bekerja (YYYY-MM-DD)
  perpanjangan: boolean;    // true = sudah bekerja sebelum periode kontrak ini
  noKontrak: string; kontrakMulai: string; kontrakSelesai: string;
  terbit: string; waktuTerbit: string; kode: string; // tanggal terbit (YYYY-MM-DD), jam WIB, kode verifikasi
  logo?: Uint8Array | null; contoh?: boolean;
};

const ROMAWI = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
export const nomorSurat = (id: number, tgl: string) => `${String(id).padStart(3, "0")}/SKK/BGC/${ROMAWI[+tgl.slice(5, 7) - 1]}/${tgl.slice(0, 4)}`;

// Lama bekerja dalam tahun, bulan, dan hari penuh, mis. "1 tahun 2 bulan". Kosong bila belum mulai atau kurang dari sehari.
export function masaKerja(mulai: string, sampai: string): string {
  if (sampai <= mulai) return "";
  const [y1, m1, d1] = mulai.split("-").map(Number), [y2, m2, d2] = sampai.split("-").map(Number);
  let bulan = (y2 - y1) * 12 + (m2 - m1);
  // Tanggal ulang bulan ke-n; tanggal 31 dibatasi ke akhir bulan yang lebih pendek.
  const ulang = (n: number) => { const t = m1 - 1 + n; return Date.UTC(y1, t, Math.min(d1, new Date(Date.UTC(y1, t + 1, 0)).getUTCDate())); };
  const akhir = Date.UTC(y2, m2 - 1, d2);
  if (ulang(bulan) > akhir) bulan--;
  const th = Math.floor(bulan / 12), bl = bulan % 12, hr = Math.round((akhir - ulang(bulan)) / 864e5);
  return [th ? `${th} tahun` : "", bl ? `${bl} bulan` : "", !th && hr ? `${hr} hari` : ""].filter(Boolean).join(" ");
}

export function isiSurat(d: DataSurat): string[] {
  const kontrak = `Perjanjian Kerja Nomor ${d.noKontrak} yang berlaku sejak ${tglPanjang(d.kontrakMulai)} sampai dengan ${tglPanjang(d.kontrakSelesai)}`;
  const lama = masaKerja(d.mulaiKerja, d.terbit);
  if (d.mulaiKerja > d.terbit) {
    return [`adalah benar karyawan yang diterima bekerja di ${d.tempat} sebagai ${d.jabatan}, terhitung mulai tanggal ${tglPanjang(d.mulaiKerja)}, berdasarkan ${kontrak}.`];
  }
  const aktif = `adalah benar karyawan ${d.tempat} yang bekerja sebagai ${d.jabatan} terhitung sejak tanggal ${tglPanjang(d.mulaiKerja)}${lama ? `, dengan masa kerja ${lama},` : ""} dan sampai surat ini diterbitkan masih aktif bekerja.`;
  return d.perpanjangan
    ? [aktif, `Hubungan kerja tersebut diperpanjang berdasarkan ${kontrak}. Masa kerja yang bersangkutan tetap dihitung sejak tanggal pertama kali bekerja sebagaimana disebutkan di atas.`]
    : [aktif, `Hubungan kerja tersebut didasarkan pada ${kontrak}.`];
}

export async function buatPdfSurat(d: DataSurat): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Surat Keterangan Kerja - ${d.nama}`); pdf.setAuthor(d.tempat); pdf.setCreator("Sistem Absensi " + d.tempat);
  const reg = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ada = new Set(reg.getCharacterSet());
  const bersih = (s: string) => [...String(s ?? "").replace(/\s+/g, " ")].map((c) => (ada.has(c.codePointAt(0)!) ? c : "?")).join("").trim();
  const W = 595.28, H = 841.89, M = 64, LW = W - 2 * M;
  const hitam = rgb(0.06, 0.09, 0.16), abu = rgb(0.4, 0.45, 0.52), maroon = rgb(0.42, 0.06, 0.1);
  const page = pdf.addPage([W, H]);
  let logo: any = null;
  if (d.logo) { try { logo = await pdf.embedPng(d.logo); } catch (_) { logo = null; } }

  // Watermark: logo samar di dalam garis ulir, senada dengan kontrak kerja.
  const cx = W / 2, cy = H / 2;
  const ulir = (r0: number, amp: number, k: number, fase: number) => {
    let p = "";
    for (let i = 0; i <= 540; i++) {
      const t = (i / 540) * Math.PI * 2, r = r0 + amp * Math.sin(k * t + fase);
      p += `${i ? "L" : "M"}${(r * Math.cos(t)).toFixed(1)} ${(r * Math.sin(t)).toFixed(1)}`;
    }
    return p + "Z";
  };
  for (let i = 0; i < 6; i++) page.drawSvgPath(ulir(126, 7, 24, (i * Math.PI) / 6), { x: cx, y: cy, borderColor: maroon, borderWidth: 0.4, borderOpacity: 0.14 });
  if (logo) { const h = 150, w = logo.width * h / logo.height; page.drawImage(logo, { x: cx - w / 2, y: cy - h / 2, width: w, height: h, opacity: 0.06 }); }

  const bungkus = (teks: string, f: any, sz: number, lebar: number) => {
    const out: string[] = []; let cur = "";
    for (const k of bersih(teks).split(" ")) {
      const coba = cur ? cur + " " + k : k;
      if (cur && f.widthOfTextAtSize(coba, sz) > lebar) { out.push(cur); cur = k; } else cur = coba;
    }
    if (cur) out.push(cur);
    return out;
  };
  const SZ = 11, LH = 17;
  let y = H - 56;
  const tengah = (t: string, f: any, sz: number, warna = hitam) => { const s = bersih(t), w = f.widthOfTextAtSize(s, sz); page.drawText(s, { x: (W - w) / 2, y, size: sz, font: f, color: warna }); return w; };
  const paragraf = (t: string) => { for (const ln of bungkus(t, reg, SZ, LW)) { page.drawText(ln, { x: M, y, size: SZ, font: reg, color: hitam }); y -= LH; } y -= 7; };
  const data = (label: string, isi: string, tebal = false) => {
    const f = tebal ? bold : reg;
    page.drawText(label, { x: M + 16, y, size: SZ, font: reg, color: hitam });
    page.drawText(":", { x: M + 138, y, size: SZ, font: reg, color: hitam });
    for (const ln of bungkus(isi || "-", f, SZ, LW - 148)) { page.drawText(ln, { x: M + 148, y, size: SZ, font: f, color: hitam }); y -= LH; }
  };

  // Kop surat
  if (logo) page.drawImage(logo, { x: M, y: y - 44, width: logo.width * 54 / logo.height, height: 54 });
  page.drawText(bersih(d.tempat.toUpperCase()), { x: M + 68, y: y - 10, size: 17, font: bold, color: rgb(0, 0, 0) });
  let yA = y - 26;
  for (const ln of bungkus(d.alamatUsaha, reg, 9, LW - 68).slice(0, 2)) { page.drawText(ln, { x: M + 68, y: yA, size: 9, font: reg, color: hitam }); yA -= 12; }
  y -= 56;
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1.5, color: maroon });
  page.drawLine({ start: { x: M, y: y - 3 }, end: { x: W - M, y: y - 3 }, thickness: 0.5, color: maroon });
  y -= 36;
  if (d.contoh) { tengah("CONTOH - TIDAK BERLAKU", bold, 10, rgb(0.72, 0.1, 0.1)); y -= 22; }
  const wj = tengah("SURAT KETERANGAN KERJA", bold, 15);
  page.drawLine({ start: { x: (W - wj) / 2, y: y - 4 }, end: { x: (W + wj) / 2, y: y - 4 }, thickness: 0.8, color: hitam });
  y -= 19; tengah("Nomor: " + d.nomor, reg, 10.5); y -= 34;

  paragraf("Yang bertanda tangan di bawah ini:");
  data("Nama", d.pemilik, true); data("Jabatan", "Pemilik " + d.tempat); data("Alamat usaha", d.alamatUsaha);
  y -= 9;
  paragraf("dengan ini menerangkan bahwa:");
  data("Nama", d.nama, true); data("ID Staf", d.id_staf); data("NIK", d.nik); data("Tempat, tgl. lahir", d.ttl);
  data("Jenis kelamin", d.jenis_kelamin); data("Alamat", d.alamat); data("Jabatan", d.jabatan);
  y -= 9;
  for (const p of isiSurat(d)) paragraf(p);
  paragraf("Demikian surat keterangan ini dibuat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.");

  // Tanda tangan elektronik pemilik (kanan). Sisi kiri dibiarkan kosong untuk cap usaha bila diperlukan.
  const wk = 236, xk = W - M - wk;
  y -= 8;
  page.drawText(bersih("Diterbitkan pada " + tglPanjang(d.terbit)), { x: xk, y, size: 10.5, font: reg, color: hitam }); y -= 15;
  page.drawText(bersih("Pemilik " + d.tempat), { x: xk, y, size: 10.5, font: reg, color: hitam }); y -= 10;
  page.drawRectangle({ x: xk, y: y - 70, width: wk, height: 70, borderColor: maroon, borderWidth: 1.1, color: rgb(0.98, 0.93, 0.94) });
  let yy = y - 16;
  for (const [t, f, sz, w] of [
    ["DITANDATANGANI SECARA ELEKTRONIK", bold, 8.5, maroon], [d.pemilik, bold, 10.5, hitam],
    [`${tglPanjang(d.terbit)} ${d.waktuTerbit} WIB`, reg, 8.5, hitam], ["Kode verifikasi: " + d.kode, reg, 7.5, abu],
  ] as [string, any, number, any][]) {
    let s = bersih(t); while (s.length > 4 && f.widthOfTextAtSize(s, sz) > wk - 16) s = s.slice(0, -1);
    page.drawText(s, { x: xk + 8, y: yy, size: sz, font: f, color: w }); yy -= sz + 7;
  }
  page.drawText(bersih(`No. ${d.nomor} · ${d.tempat} · Keaslian surat dapat dikonfirmasi kepada pemilik dengan menyebutkan kode verifikasi.`), { x: M, y: 32, size: 7.5, font: reg, color: abu });
  return await pdf.save();
}
