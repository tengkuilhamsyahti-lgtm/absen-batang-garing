# Absen Batang Garing (v2)

Aplikasi absensi pegawai Batang Garing.

- **Tampilan** (folder `web/`): halaman statis, di-host gratis di GitHub Pages.
  - `index.html` untuk pegawai: masuk dengan kode 6 angka, daftar, absen selfie + GPS, Cuti Bulanan, Sakit.
  - `admin.html` untuk admin: Hari Ini, Rekap Bulanan, download Excel / Excel + Foto (ZIP), hapus rekap, Pegawai, Pengaturan.
- **Server** (folder `supabase/`): Supabase gratis (database Postgres, penyimpanan foto, Edge Function `api`).

## Ganti logo
Simpan logo sebagai `web/logo.png` (persegi, mis. 512×512). Jika tidak ada, tampil tulisan "BG".

## Penyimpanan gratis Supabase
Foto 1 GB, database 500 MB. Pakai menu Rekap Bulanan → download → hapus foto bulan lama bila hampir penuh.
Proyek Supabase gratis dijeda bila tidak dipakai 7 hari; absen harian membuatnya tetap aktif.

## Verifikasi wajah (v2.1)
- Saat daftar, pegawai wajib selfie wajah + centang persetujuan. Wajah diubah menjadi vektor 128 angka di HP (library `web/vendor/face-api`, MIT, model ±7 MB disimpan cache browser).
- Saat absen, selfie dicocokkan dengan wajah pendaftaran di server (jarak vektor, ambang `wajah_ambang` = 0.55). Absen **tidak ditolak**; yang tidak cocok/tidak terdeteksi diberi tanda "⚠ Cek wajah" di admin dan kolom "Cek Wajah" di Excel.
- Pegawai lama yang belum punya foto wajah: selfie absen berikutnya otomatis jadi acuan (ditandai "acuan wajah baru, mohon dicek").
- Admin: menu Pegawai → "Reset wajah"; Pengaturan → saklar "Cocokkan wajah".

Urutan pasang: jalankan `supabase/migrations/03_verifikasi_wajah.sql` → deploy ulang Edge Function `api` → push folder `web/` ke `main`.

## Arsip Surat (v2.4)
Menu **Arsip Surat** di panel admin menyimpan semua surat Batang Garing Coffee di satu tempat:
- **Surat keluar**: dibuat langsung di sistem (PDF ber-kop, nomor otomatis `001/SP/BGC/XII/2026`, tanda tangan elektronik pemilik + kode verifikasi) atau diunggah (PDF / foto). Bisa dikirim ke email dari arsip.
- **Surat masuk**: unggah PDF / foto surat dari pihak lain.
- **Slip gaji**: otomatis masuk dari aplikasi Penggajian (repo `slip-gaji-flutter`) setiap kali slip disimpan, dibagikan, atau dikirim email. Satu slip gaji dan satu slip THR per staf per bulan; slip yang dibuat ulang menggantikan arsip lama (revisi).
- **Perjanjian kerja**: kontrak hasil daftar ulang (tabel `kontrak`) ikut tampil. Persetujuan owner & kirim email tetap di menu Pegawai.

File disimpan di bucket privat `dokumen`, hanya bisa dibuka admin lewat tautan sementara (5 menit).

Urutan pasang: jalankan `supabase/migrations/15_arsip_surat.sql` → deploy ulang Edge Function `api` (`index.ts`, `arsip_surat.ts`, `surat.ts`, `kontrak.ts`) → push folder `web/` ke `main`.
