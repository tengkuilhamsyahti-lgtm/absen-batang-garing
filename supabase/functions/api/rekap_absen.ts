// Rekap absensi bulanan satu staf dalam PDF, lampiran email slip gaji.
// Rumusnya sama dengan hitungRekap di web/admin.html dan AbsenBulan.rekap di aplikasi Slip Gaji: ubah ketiganya bersamaan.
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";

export type HariAbsen = { tgl: string; kode: string; status: string; shift: string; masuk: string; pulang: string; ket: string };
export type RekapAbsen = { hariKerja: number; hadir: number; terlambat: number; izin: number; cuti: number; dinasLuar: number; alpa: number; persen: number; hari: HariAbsen[] };

const menit = (j: string) => +j.slice(0, 2) * 60 + +j.slice(3, 5);
const jam = (j: unknown) => String(j ?? "").slice(0, 5);

export function hitungRekapAbsen(d: { awal: string; akhir: string; hariIni: string; dibuat: string; absensi: any[]; pengaturan: Record<string, string> }): RekapAbsen {
  const s = d.pengaturan, tol = +(s.toleransi_menit || 0), hk = String(s.hari_kerja || "1,2,3,4,5").split(",").map(Number);
  const masukShift: Record<string, string> = { Siang: s.siang_masuk || "10:00", Malam: s.malam_masuk || "18:00", Penuh: s.siang_masuk || "10:00" };
  const per = Object.fromEntries(d.absensi.map((r) => [r.tanggal, r]));
  const x: RekapAbsen = { hariKerja: 0, hadir: 0, terlambat: 0, izin: 0, cuti: 0, dinasLuar: 0, alpa: 0, persen: 0, hari: [] };
  for (const t = new Date(d.awal + "T00:00:00Z"); t.toISOString().slice(0, 10) <= d.akhir; t.setUTCDate(t.getUTCDate() + 1)) {
    const tgl = t.toISOString().slice(0, 10), r = per[tgl], kerja = hk.includes(t.getUTCDay()), sejak = tgl >= d.dibuat;
    if (kerja && sejak && (tgl < d.hariIni || (tgl === d.hariIni && r))) x.hariKerja++;
    let kode = "", status = kerja ? "" : "Libur";
    if (r) {
      status = r.status;
      if (r.status === "Hadir") {
        x.hadir++;
        const jadwal = r.jadwal_masuk ? jam(r.jadwal_masuk) : masukShift[r.shift] || masukShift.Siang;
        const telat = r.jam_masuk ? (menit(jam(r.jam_masuk)) - menit(jadwal) + 1440) % 1440 : 0;
        kode = telat > tol && telat < 720 ? "T" : "H";
        if (kode === "T") { x.terlambat++; status = "Hadir (terlambat)"; }
      } else if (r.status === "Izin") { x.izin++; kode = "I"; }
      else if (r.status === "Cuti") { x.cuti++; kode = "C"; }
      else if (r.status === "Dinas Luar") { x.dinasLuar++; kode = "DL"; }
      else kode = "?";
    } else if (kerja && sejak && tgl < d.hariIni) { x.alpa++; kode = "A"; status = "Alpa"; }
    x.hari.push({ tgl, kode, status, shift: r?.shift || "", masuk: jam(r?.jam_masuk), pulang: jam(r?.jam_pulang), ket: r?.keterangan || "" });
  }
  const wajib = x.hariKerja - x.cuti;
  x.persen = wajib > 0 ? Math.round(1000 * Math.min(x.hadir + x.dinasLuar, wajib) / wajib) / 10 : 0;
  return x;
}

const HARI = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

export async function buatPdfRekapAbsen(d: { tempat: string; nama: string; idStaf?: string | null; periode: string; rekap: RekapAbsen; logo?: Uint8Array | null }): Promise<Uint8Array> {
  const pdf = await PDFDocument.create(), bulan = `${BULAN[+d.periode.slice(5, 7) - 1]} ${d.periode.slice(0, 4)}`;
  pdf.setTitle(`Rekap Absen ${bulan} - ${d.nama}`); pdf.setAuthor(d.tempat);
  const reg = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const huruf = new Set(reg.getCharacterSet());
  const bersih = (v: string) => [...v.replace(/\s+/g, " ")].map((ch) => (huruf.has(ch.codePointAt(0)!) ? ch : "?")).join("");
  const potong = (v: string, f: typeof reg, size: number, lebar: number) => {
    let t = bersih(v);
    if (f.widthOfTextAtSize(t, size) <= lebar) return t;
    while (t && f.widthOfTextAtSize(t + "...", size) > lebar) t = t.slice(0, -1);
    return t + "...";
  };
  const page = pdf.addPage([595.28, 841.89]), M = 48, L = 595.28 - 2 * M;
  const gelap = rgb(0.06, 0.09, 0.16), abu = rgb(0.4, 0.45, 0.52), maroon = rgb(0.42, 0.06, 0.1), garis = rgb(0.87, 0.89, 0.92), latar = rgb(0.96, 0.97, 0.98);
  let y = 841.89 - M, x0 = M;
  if (d.logo) {
    try { const g = await pdf.embedPng(d.logo), s = 44 / g.height; page.drawImage(g, { x: M, y: y - 44, width: g.width * s, height: 44 }); x0 = M + g.width * s + 12; } catch (_) { /* tanpa logo */ }
  }
  page.drawText(bersih(d.tempat.toUpperCase()), { x: x0, y: y - 14, size: 14, font: bold, color: maroon });
  page.drawText(`Rekap Absensi ${bulan}`, { x: x0, y: y - 30, size: 11, font: bold, color: gelap });
  page.drawText(potong(d.nama + (d.idStaf ? ` (${d.idStaf})` : ""), reg, 9.5, L - 70), { x: x0, y: y - 43, size: 9.5, font: reg, color: abu });
  y -= 60;
  const r = d.rekap, kotak: [string, string][] = [["Hari kerja", `${r.hariKerja}`], ["Hadir", `${r.hadir}`], ["Terlambat", `${r.terlambat}`], ["Izin", `${r.izin}`], ["Cuti", `${r.cuti}`], ["Dinas luar", `${r.dinasLuar}`], ["Alpa", `${r.alpa}`], ["% Hadir", `${String(r.persen).replace(".", ",")}%`]];
  page.drawRectangle({ x: M, y: y - 42, width: L, height: 42, color: latar, borderColor: garis, borderWidth: 0.6 });
  kotak.forEach(([l, v], i) => {
    const c = M + (L / 8) * (i + 0.5);
    page.drawText(v, { x: c - bold.widthOfTextAtSize(v, 13) / 2, y: y - 20, size: 13, font: bold, color: l === "Alpa" && r.alpa ? maroon : gelap });
    page.drawText(l, { x: c - reg.widthOfTextAtSize(l, 7) / 2, y: y - 33, size: 7, font: reg, color: abu });
  });
  y -= 56;
  const kolom: [string, number][] = [["Tanggal", 84], ["Status", 96], ["Shift", 50], ["Masuk", 46], ["Pulang", 46], ["Keterangan", L - 322]], T = 18;
  const baris = (isi: string[], f: typeof reg, warna: typeof gelap, dasar?: typeof gelap, warnaStatus?: typeof gelap) => {
    if (dasar) page.drawRectangle({ x: M, y: y - T, width: L, height: T, color: dasar });
    let x = M + 6;
    isi.forEach((v, i) => { page.drawText(potong(v, i === 1 && warnaStatus ? bold : f, 8, kolom[i][1] - 8), { x, y: y - 12, size: 8, font: i === 1 && warnaStatus ? bold : f, color: i === 1 && warnaStatus ? warnaStatus : warna }); x += kolom[i][1]; });
    page.drawLine({ start: { x: M, y: y - T }, end: { x: M + L, y: y - T }, thickness: 0.4, color: garis });
    y -= T;
  };
  baris(kolom.map((k) => k[0]), bold, rgb(1, 1, 1), maroon);
  for (const h of r.hari) {
    const t = new Date(h.tgl + "T00:00:00Z");
    baris([`${HARI[t.getUTCDay()]}, ${t.getUTCDate()} ${BULAN[t.getUTCMonth()].slice(0, 3)}`, h.status || "-", h.shift || "-", h.masuk || "-", h.pulang || "-", h.ket], reg, gelap,
      h.status === "Libur" ? latar : undefined, h.kode === "A" ? maroon : h.kode === "T" ? rgb(0.71, 0.33, 0.04) : undefined);
  }
  page.drawText("Alpa = hari kerja tanpa catatan absen. Rekap mengikuti jadwal dan toleransi di aplikasi Absen.", { x: M, y: y - 14, size: 7, font: reg, color: abu });
  return await pdf.save();
}
