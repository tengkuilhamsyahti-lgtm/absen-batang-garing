// Arsip persuratan: kategori & nomor surat keluar, dan PDF surat resmi ber-kop Batang Garing Coffee.
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";

// Kategori surat keluar beserta kode singkat di nomor surat (mis. 001/SP/BGC/XII/2026).
// Kode SKK tidak dipakai di sini: sudah dipakai surat keterangan kerja otomatis dari kontrak (surat.ts), supaya nomornya tidak kembar.
export const KATEGORI_SURAT: Record<string, string> = {
  "Surat Peringatan": "SP",
  "Surat Keterangan Kerja": "SKET",
  "Surat Tugas": "ST",
  "Surat Keputusan": "SKEP",
  "Surat Pemberitahuan / Edaran": "SE",
  "Surat Undangan": "UND",
  "Surat Penawaran / Kerja Sama": "SPK",
  "Surat Lainnya": "UM",
};
export const KATEGORI_MASUK = ["Surat dari Instansi / Pemerintah", "Surat dari Pemasok / Mitra", "Tagihan / Invoice", "Surat Lamaran Kerja", "Surat Lainnya"];

const ROMAWI = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
// Nomor surat keluar: urut/kode kategori/kode usaha/bulan romawi/tahun.
export const formatNomor = (urut: number, kategori: string, kodeUsaha: string, tgl: string) =>
  `${String(urut).padStart(3, "0")}/${KATEGORI_SURAT[kategori] || "UM"}/${kodeUsaha || "BGC"}/${ROMAWI[+tgl.slice(5, 7) - 1]}/${tgl.slice(0, 4)}`;
// Angka urut dari nomor surat yang sudah ada ("007/SP/BGC/XII/2026" -> 7).
export const urutDariNomor = (n: string) => { const m = /^(\d{1,5})\//.exec(n || ""); return m ? +m[1] : 0; };

export type DataSurat = {
  tempat: string; alamatUsaha?: string; kota?: string; tanggal: string; nomor: string; lampiran?: string; perihal: string;
  tujuan: string; isi: string; penanda: string; jabatan: string; logo?: Uint8Array | null;
  tte?: { waktu: string; kode: string } | null; contoh?: boolean;
};

export async function buatPdfSurat(d: DataSurat): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${d.perihal || "Surat"} - ${d.nomor}`); pdf.setAuthor(d.tempat); pdf.setCreator("Arsip Surat " + d.tempat);
  const reg = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ok = new Set(reg.getCharacterSet());
  const bersih = (s: string) => [...String(s ?? "").replace(/\r/g, "").replace(/\t/g, "  ")].map((ch) => (ch === "\n" || ok.has(ch.codePointAt(0)!) ? ch : "?")).join("");
  const W = 595.28, H = 841.89, M = 62, LW = W - 2 * M, SZ = 11, LH = SZ * 1.5;
  const hitam = rgb(0.06, 0.09, 0.16), abu = rgb(0.4, 0.45, 0.52), maroon = rgb(0.42, 0.06, 0.1);
  let logo: any = null;
  if (d.logo) { try { logo = await pdf.embedPng(d.logo); } catch (_) { logo = null; } }
  let page = pdf.addPage([W, H]), y = H - M + 14;
  const watermark = (pg: any) => {
    if (logo) { const t = 220, s = t / logo.height; pg.drawImage(logo, { x: (W - logo.width * s) / 2, y: (H - t) / 2, width: logo.width * s, height: t, opacity: 0.05 }); }
    if (d.contoh) {
      const t = "CONTOH", sz = 90, w = bold.widthOfTextAtSize(t, sz);
      pg.drawText(t, { x: (W - w * 0.7071) / 2 - 20, y: H / 2 - 160, size: sz, font: bold, color: rgb(0.8, 0.1, 0.1), opacity: 0.1, rotate: { type: "degrees", angle: 45 } as any });
    }
  };
  watermark(page);
  const butuh = (h: number) => { if (y - h < M + 20) { page = pdf.addPage([W, H]); watermark(page); y = H - M; } };
  const bungkus = (teks: string, f = reg, size = SZ, lebar = LW) => {
    const out: string[] = [];
    for (const baris of bersih(teks).split("\n")) {
      const kata = baris.trim().split(/\s+/).filter(Boolean);
      if (!kata.length) { out.push(""); continue; }
      let cur = "";
      for (const k of kata) {
        const coba = cur ? cur + " " + k : k;
        if (cur && f.widthOfTextAtSize(coba, size) > lebar) { out.push(cur); cur = k; } else cur = coba;
      }
      out.push(cur);
    }
    return out;
  };
  const tulis = (teks: string, o: { f?: any; size?: number; x?: number; lebar?: number; warna?: any; tengah?: boolean; kanan?: boolean } = {}) => {
    const f = o.f ?? reg, size = o.size ?? SZ, lh = size * 1.5, x0 = o.x ?? M, lebar = o.lebar ?? (W - M - x0);
    for (const ln of bungkus(teks, f, size, lebar)) {
      butuh(lh);
      const w = f.widthOfTextAtSize(ln, size);
      const x = o.tengah ? (W - w) / 2 : o.kanan ? W - M - w : x0;
      if (ln) page.drawText(ln, { x, y: y - size, size, font: f, color: o.warna ?? hitam });
      y -= lh;
    }
  };
  // Kop surat
  const yKop = y;
  if (logo) { const s = 58 / logo.height; page.drawImage(logo, { x: M, y: yKop - 58, width: logo.width * s, height: 58 }); }
  const xKop = logo ? M + 72 : M, lKop = W - M - xKop;
  page.drawText(bersih(d.tempat.toUpperCase()), { x: xKop, y: yKop - 20, size: 18, font: bold, color: maroon });
  let yA = yKop - 36;
  for (const ln of (d.alamatUsaha ? bungkus(d.alamatUsaha, reg, 9.5, lKop) : []).slice(0, 2)) { page.drawText(ln, { x: xKop, y: yA, size: 9.5, font: reg, color: hitam }); yA -= 12.5; }
  y = Math.min(yKop - 66, yA - 6);
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 2, color: maroon });
  page.drawLine({ start: { x: M, y: y - 3.5 }, end: { x: W - M, y: y - 3.5 }, thickness: 0.6, color: maroon });
  y -= 26;
  // Tempat & tanggal, lalu nomor / lampiran / perihal
  tulis(`${d.kota ? d.kota + ", " : ""}${d.tanggal}`, { kanan: true });
  y -= 4;
  const KL = 62;
  for (const [l, v] of [["Nomor", d.nomor], ["Lampiran", d.lampiran || "-"], ["Perihal", d.perihal || "-"]] as [string, string][]) {
    butuh(LH);
    page.drawText(l, { x: M, y: y - SZ, size: SZ, font: reg, color: hitam });
    page.drawText(":", { x: M + KL, y: y - SZ, size: SZ, font: reg, color: hitam });
    const f = l === "Perihal" ? bold : reg;
    bungkus(v, f, SZ, LW - KL - 10).forEach((ln, i) => { if (i) butuh(LH); page.drawText(ln, { x: M + KL + 10, y: y - SZ, size: SZ, font: f, color: hitam }); y -= LH; });
  }
  y -= 14;
  tulis("Kepada Yth.");
  tulis(d.tujuan || "-", { f: bold });
  tulis("di tempat");
  y -= 14;
  // Isi: paragraf dipisah baris kosong
  for (const par of bersih(d.isi).split(/\n{2,}/)) { tulis(par); y -= 8; }
  // Penutup & tanda tangan elektronik
  butuh(150);
  y -= 6;
  const xT = W - M - 220, lT = 220;
  tulis("Hormat kami,", { x: xT, lebar: lT });
  tulis(d.tempat, { x: xT, lebar: lT, f: bold });
  y -= 4;
  const tk = 62;
  page.drawRectangle({ x: xT, y: y - tk, width: lT, height: tk, borderColor: d.tte ? maroon : abu, borderWidth: d.tte ? 1.1 : 0.6, color: d.tte ? rgb(0.98, 0.93, 0.94) : rgb(0.98, 0.98, 0.98) });
  const isiKotak: [string, any, number, any][] = d.tte
    ? [["DITANDATANGANI SECARA ELEKTRONIK", bold, 8, maroon], [d.tte.waktu, reg, 8.5, hitam], ["Kode verifikasi: " + d.tte.kode, reg, 7.5, abu]]
    : [["CONTOH - BELUM DITANDATANGANI", bold, 8, abu]];
  let yy = y - 16;
  for (const [t, f, sz, w] of isiKotak) { page.drawText(bersih(t), { x: xT + 8, y: yy, size: sz, font: f, color: w }); yy -= sz + 8; }
  y -= tk + 6;
  tulis(d.penanda || "-", { x: xT, lebar: lT, f: bold });
  tulis(d.jabatan || "Pemilik", { x: xT, lebar: lT, warna: abu, size: 10 });
  // Kaki halaman
  const hal = pdf.getPages();
  hal.forEach((p, i) => {
    const t = bersih(`No. ${d.nomor} · ${d.tempat.toUpperCase()} · Arsip Surat${d.tte ? " · kode " + d.tte.kode : ""} · Hal. ${i + 1}/${hal.length}`);
    p.drawText(t, { x: M, y: 30, size: 7.5, font: reg, color: abu });
  });
  return await pdf.save();
}
