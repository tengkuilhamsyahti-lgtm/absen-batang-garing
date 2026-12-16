// Kontrak kerja digital: teks bawaan, pengisian data pegawai, dan pembuatan PDF.
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";

export const KONTRAK_DEFAULT = `Pada hari ini, {tanggal}, yang bertanda tangan di bawah ini:

1. {pemilik}, selaku pemilik {tempat}, selanjutnya disebut PIHAK PERTAMA.

2. Nama: {nama}
   ID Staf: {id_staf}
   NIK: {nik}
   Alamat: {alamat}
   No. HP: {no_hp}
   Email: {email}
   selanjutnya disebut PIHAK KEDUA.

Kedua belah pihak sepakat mengikatkan diri dalam perjanjian kerja dengan ketentuan sebagai berikut.

Pasal 1 - Jabatan dan Tugas
PIHAK KEDUA bekerja di {tempat} sebagai {jabatan} dan wajib melaksanakan tugas yang diberikan PIHAK PERTAMA dengan penuh tanggung jawab.

Pasal 2 - Jangka Waktu
Perjanjian ini berlaku sejak {mulai} sampai {selesai}, dan dapat diperpanjang atas kesepakatan kedua belah pihak.

Pasal 3 - Waktu Kerja dan Libur
Waktu kerja mengikuti jadwal shift: Shift Siang {shift_siang} dan Shift Malam {shift_malam}. Kehadiran dicatat melalui aplikasi absensi {tempat}. PIHAK KEDUA berhak atas {jatah_libur} hari libur (cuti) setiap bulan yang diajukan melalui aplikasi.

Pasal 4 - Upah
PIHAK KEDUA menerima upah sebesar {gaji}, dibayarkan melalui transfer ke rekening {bank} nomor {rekening}.

Pasal 5 - Kewajiban
PIHAK KEDUA wajib mematuhi Peraturan Kerja {tempat} yang menjadi bagian tidak terpisahkan dari perjanjian ini, menjaga nama baik usaha, serta menjaga kerahasiaan resep, data, dan informasi usaha.

Pasal 6 - Izin Sakit
Izin tidak masuk karena sakit hanya dapat diberikan langsung oleh pemilik.

Pasal 7 - Berakhirnya Perjanjian
Perjanjian berakhir apabila jangka waktu habis, atas kesepakatan kedua belah pihak, atau apabila PIHAK KEDUA melakukan pelanggaran berat terhadap peraturan kerja. Pihak yang ingin mengakhiri perjanjian lebih awal wajib memberi tahu paling lambat 14 hari sebelumnya.

Pasal 8 - Penutup
Hal-hal yang belum diatur dalam perjanjian ini diselesaikan secara musyawarah. Perjanjian ini disetujui secara elektronik oleh PIHAK KEDUA melalui aplikasi absensi {tempat} dan berlaku sejak tanggal persetujuan.`;

export const PERATURAN_DEFAULT = `1. Datang tepat waktu sesuai shift, lalu absen masuk dan absen pulang melalui aplikasi dengan selfie di lokasi.
2. Keterlambatan lebih dari {toleransi} menit dicatat sebagai terlambat. Keterlambatan berulang akan mendapat teguran.
3. Tidak masuk kerja tanpa keterangan dicatat sebagai alpa dan dapat dikenai sanksi.
4. Cuti paling banyak {jatah_libur} hari per bulan dan diajukan melalui aplikasi pada hari yang bersangkutan.
5. Izin sakit hanya dapat diberikan langsung oleh pemilik.
6. Menjaga kebersihan, kerapian, dan kenyamanan area kerja serta pelanggan.
7. Bersikap sopan dan ramah kepada pelanggan dan rekan kerja.
8. Tidak menggunakan HP untuk keperluan pribadi saat melayani pelanggan, kecuali keadaan darurat.
9. Dilarang mengambil, memakai, atau membawa pulang barang dan bahan milik usaha tanpa izin.
10. Menjaga kerahasiaan resep, harga pokok, dan data usaha.
11. Pelanggaran terhadap peraturan ini dapat dikenai teguran lisan, teguran tertulis, sampai pemutusan hubungan kerja.`;

const BULAN_PANJANG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const HARI_PANJANG = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
export const tglPanjang = (t: string) => (/^\d{4}-\d{2}-\d{2}/.test(t || "")
  ? `${+t.slice(8, 10)} ${BULAN_PANJANG[+t.slice(5, 7) - 1]} ${t.slice(0, 4)}` : "-");
export const hariTglPanjang = (t: string) => `${HARI_PANJANG[new Date(t.slice(0, 10) + "T00:00:00Z").getUTCDay()]}, ${tglPanjang(t)}`;

// Ganti {kunci} dengan nilai. Kunci yang tidak dikenal dibiarkan apa adanya.
export const isiTemplate = (t: string, v: Record<string, string>) =>
  String(t || "").replace(/\{(\w+)\}/g, (m, k) => (k in v ? (v[k] || "-") : m));

export type DataPdf = {
  tempat: string; judul: string; periode: string; kontrak: string; peraturan: string;
  pemilik: string; nama: string; tanggal: string; waktu: string; id: string; ip?: string;
  ttd?: Uint8Array | null; logo?: Uint8Array | null; contoh?: boolean;
};

export async function buatPdfKontrak(d: DataPdf): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${d.judul} - ${d.nama}`); pdf.setAuthor(d.tempat); pdf.setCreator("Sistem Absensi " + d.tempat);
  const reg = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ok = new Set(reg.getCharacterSet());
  const bersih = (s: string) => [...String(s ?? "").replace(/\t/g, "  ")].map((ch) => (ch === "\n" || ok.has(ch.codePointAt(0)!) ? ch : "?")).join("");
  const W = 595.28, H = 841.89, M = 56, LW = W - 2 * M;
  const hitam = rgb(0.06, 0.09, 0.16), abu = rgb(0.4, 0.45, 0.52), hijau = rgb(0.06, 0.32, 0.2);
  let page = pdf.addPage([W, H]), y = H - M;
  const halBaru = () => { page = pdf.addPage([W, H]); y = H - M; };
  const butuh = (h: number) => { if (y - h < M + 30) halBaru(); };
  const bungkus = (teks: string, f = reg, size = 10.5, lebar = LW) => {
    const out: string[] = [];
    for (const baris of bersih(teks).split("\n")) {
      const indent = (/^\s*/.exec(baris)?.[0] ?? "");
      const kata = baris.trim().split(/\s+/).filter(Boolean);
      if (!kata.length) { out.push(""); continue; }
      let cur = indent;
      for (const k of kata) {
        const coba = cur.trim() ? cur + " " + k : indent + k;
        if (f.widthOfTextAtSize(coba, size) > lebar && cur.trim()) { out.push(cur); cur = indent + k; } else cur = coba;
      }
      out.push(cur);
    }
    return out;
  };
  const tulis = (teks: string, o: { f?: any; size?: number; warna?: any; tengah?: boolean; jarak?: number } = {}) => {
    const f = o.f ?? reg, size = o.size ?? 10.5, lh = size * 1.45;
    for (const ln of bungkus(teks, f, size)) {
      butuh(lh);
      const x = o.tengah ? (W - f.widthOfTextAtSize(ln, size)) / 2 : M;
      if (ln) page.drawText(ln, { x, y: y - size, size, font: f, color: o.warna ?? hitam });
      y -= lh;
    }
    y -= o.jarak ?? 0;
  };
  // Kepala
  if (d.logo) {
    try { const img = await pdf.embedPng(d.logo); const s = 46 / img.height; page.drawImage(img, { x: M, y: y - 46, width: img.width * s, height: 46 }); } catch (_) { /* logo opsional */ }
  }
  page.drawText(bersih(d.tempat), { x: M + 58, y: y - 20, size: 14, font: bold, color: hijau });
  page.drawText(bersih("Dokumen kontrak kerja elektronik"), { x: M + 58, y: y - 36, size: 9, font: reg, color: abu });
  y -= 60;
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1, color: hijau });
  y -= 22;
  if (d.contoh) tulis("CONTOH - BELUM DISETUJUI", { f: bold, size: 11, warna: rgb(0.72, 0.1, 0.1), tengah: true, jarak: 4 });
  tulis(d.judul.toUpperCase(), { f: bold, size: 15, tengah: true });
  tulis("Periode " + d.periode, { size: 10, warna: abu, tengah: true, jarak: 12 });
  // Isi kontrak: baris "Pasal ..." ditebalkan
  for (const par of bersih(d.kontrak).split(/\n{2,}/)) {
    const [pertama, ...sisa] = par.split("\n");
    if (/^\s*Pasal\b/i.test(pertama)) { butuh(40); tulis(pertama.trim(), { f: bold, size: 11 }); if (sisa.length) tulis(sisa.join("\n")); }
    else tulis(par);
    y -= 7;
  }
  // Peraturan kerja
  butuh(60); y -= 6;
  tulis("LAMPIRAN - PERATURAN KERJA " + d.tempat.toUpperCase(), { f: bold, size: 12, jarak: 4 });
  tulis(d.peraturan, { jarak: 10 });
  // Tanda tangan
  butuh(190);
  tulis(`Disetujui secara elektronik pada ${d.tanggal}, pukul ${d.waktu} WIB.`, { jarak: 14 });
  const kolom = (LW - 40) / 2, x2 = M + kolom + 40, yAtas = y;
  page.drawText("PIHAK PERTAMA", { x: M, y: yAtas - 11, size: 10.5, font: bold, color: hitam });
  page.drawText("PIHAK KEDUA", { x: x2, y: yAtas - 11, size: 10.5, font: bold, color: hitam });
  if (d.ttd) {
    try { const img = await pdf.embedPng(d.ttd); const s = Math.min(170 / img.width, 70 / img.height); page.drawImage(img, { x: x2, y: yAtas - 95, width: img.width * s, height: img.height * s }); } catch (_) { /* tanpa ttd */ }
  }
  page.drawLine({ start: { x: M, y: yAtas - 105 }, end: { x: M + kolom, y: yAtas - 105 }, thickness: 0.7, color: abu });
  page.drawLine({ start: { x: x2, y: yAtas - 105 }, end: { x: x2 + kolom, y: yAtas - 105 }, thickness: 0.7, color: abu });
  page.drawText(bersih(d.pemilik || "Pemilik " + d.tempat), { x: M, y: yAtas - 120, size: 10.5, font: bold, color: hitam });
  page.drawText(bersih(d.nama), { x: x2, y: yAtas - 120, size: 10.5, font: bold, color: hitam });
  page.drawText(bersih("Pemilik " + d.tempat), { x: M, y: yAtas - 134, size: 9, font: reg, color: abu });
  page.drawText(bersih(d.ttd ? "Tanda tangan elektronik" : "Belum ditandatangani"), { x: x2, y: yAtas - 134, size: 9, font: reg, color: abu });
  // Kaki halaman
  const hal = pdf.getPages();
  hal.forEach((p, i) => {
    const t = bersih(`No. ${d.id} · ${d.tempat} · disetujui ${d.tanggal} ${d.waktu} WIB${d.ip ? " · IP " + d.ip : ""} · Hal. ${i + 1}/${hal.length}`);
    p.drawText(t, { x: M, y: 30, size: 7.5, font: reg, color: abu });
  });
  return await pdf.save();
}
