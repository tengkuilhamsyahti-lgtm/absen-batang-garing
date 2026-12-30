// Kontrak kerja digital: teks bawaan, pengisian data pegawai, dan pembuatan PDF.
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";

export const KONTRAK_DEFAULT = `Pada hari ini, {tanggal}, yang bertanda tangan di bawah ini:

1. Nama: {pemilik}
   Jabatan: Pemilik {tempat}
   Alamat: {alamat_usaha}
   selanjutnya disebut PIHAK PERTAMA.

2. Nama: {nama}
   ID Staf: {id_staf}
   NIK: {nik}
   Tempat, Tgl. Lahir: {ttl}
   Jenis Kelamin: {jenis_kelamin}
   Alamat: {alamat}
   No. HP: {no_hp}
   Email: {email}
   Rekening Gaji: {bank}, No. {rekening}, a.n. {nama}
   selanjutnya disebut PIHAK KEDUA.

Kedua belah pihak sepakat untuk mengikatkan diri dalam Perjanjian Kerja dengan ketentuan sebagai berikut:

Pasal 1 - Jabatan dan Tugas
(1) PIHAK KEDUA bekerja di {tempat} sebagai {jabatan} dan wajib melaksanakan tugas yang diberikan PIHAK PERTAMA dengan penuh tanggung jawab.
(2) Sebagai {jabatan}, PIHAK KEDUA wajib melaksanakan tugas utama berikut:
{tugas_jabatan}
(3) Kebersihan {tempat} adalah tanggung jawab bersama. Apa pun jabatannya, PIHAK KEDUA wajib melaksanakan tugas kebersihan berikut:
a. menyapu dan mengepel lantai serta membersihkan meja, kursi, dan area pelanggan;
b. membuang sampah setiap akhir shift atau setiap kali tempat sampah penuh, serta menjaga tempat sampah tetap bersih;
c. mencuci dan merapikan peralatan makan, peralatan minum, dan peralatan kerja yang telah digunakan;
d. membersihkan area bar, dapur, wastafel, dan toilet;
e. menjaga kebersihan halaman dan lingkungan sekitar {tempat};
f. melaksanakan pekerjaan kebersihan lainnya sesuai jadwal atau arahan PIHAK PERTAMA.
(4) Selain tugas sebagaimana dimaksud pada ayat (2) dan ayat (3), PIHAK KEDUA juga wajib melaksanakan tugas tambahan berikut:
a. menjaga ketertiban, keamanan, dan ketenteraman {tempat} agar pelanggan dan rekan kerja merasa nyaman;
b. menghitung, mencatat, dan memeriksa stok bahan serta barang secara rutin sesuai jadwal yang ditetapkan PIHAK PERTAMA;
c. berbelanja bahan dan perlengkapan usaha, termasuk membeli es, sesuai arahan PIHAK PERTAMA, serta menyerahkan nota dan sisa uang belanja kepada PIHAK PERTAMA;
d. segera melaporkan kepada PIHAK PERTAMA apabila terjadi kendala, kerusakan, kekurangan stok, keluhan pelanggan, atau kejadian lain yang mengganggu operasional.
(5) Tugas kebersihan dan tugas tambahan sebagaimana dimaksud pada ayat (3) dan ayat (4) merupakan bagian dari pekerjaan PIHAK KEDUA dan tidak menimbulkan hak atas upah tambahan, kecuali ditentukan lain oleh PIHAK PERTAMA.

Pasal 2 - Jangka Waktu dan Perpanjangan
(1) Perjanjian ini berlaku selama 1 (satu) tahun, terhitung sejak {mulai} sampai dengan {selesai}.
(2) Paling lambat 30 (tiga puluh) hari sebelum perjanjian berakhir, PIHAK PERTAMA melakukan evaluasi kinerja PIHAK KEDUA, antara lain kehadiran, kedisiplinan, sikap, dan hasil kerja.
(3) Perjanjian dapat diperpanjang berdasarkan hasil evaluasi sebagaimana dimaksud pada ayat (2) dan atas kesepakatan kedua belah pihak.
(4) Sebelum perjanjian ini dibuat, PIHAK KEDUA telah bekerja di {tempat} sejak {mulai_kerja_lama}. Perjanjian ini merupakan perjanjian kerja tertulis pertama antara kedua belah pihak. Masa kerja PIHAK KEDUA sebelum perjanjian ini tetap diakui, sedangkan hak dan kewajiban yang diatur dalam perjanjian ini berlaku mulai {mulai}.

Pasal 3 - Kepatuhan pada Jam Kerja
(1) Waktu kerja mengikuti jadwal shift yang ditetapkan oleh PIHAK PERTAMA, yaitu Shift Siang pukul {shift_siang} dan Shift Malam pukul {shift_malam}.
(2) Pada hari Sabtu, PIHAK KEDUA wajib bekerja 2 (dua) shift, yaitu Shift Siang dan Shift Malam, kecuali dalam kondisi tertentu yang diizinkan oleh PIHAK PERTAMA.
(3) PIHAK KEDUA wajib mematuhi jam kerja, yaitu datang tepat waktu sesuai shift, bekerja penuh selama jam kerja, dan tidak meninggalkan tempat kerja sebelum jam kerja selesai tanpa izin PIHAK PERTAMA.
(4) PIHAK KEDUA wajib mengisi absensi yang disediakan oleh PIHAK PERTAMA, baik berbasis web melalui aplikasi absensi {tempat} di lokasi kerja maupun secara manual. Setiap keterlambatan dan ketidakhadiran tanpa keterangan dicatat dan menjadi bahan penilaian kinerja.
(5) Perubahan jadwal atau tukar shift hanya dapat dilakukan dengan persetujuan PIHAK PERTAMA.
(6) Shift pegawai yang sedang mengambil cuti wajib digantikan oleh pegawai lain yang tidak sedang mengambil cuti, sesuai pengaturan PIHAK PERTAMA. PIHAK KEDUA wajib bersedia menggantikan shift rekan kerja yang sedang cuti apabila diminta.
(7) Apabila PIHAK KEDUA tidak masuk kerja melebihi jatah cuti sebagaimana diatur dalam Pasal 6 ayat (6), shift yang ditinggalkan digantikan oleh pegawai lain, dan upah PIHAK KEDUA untuk jam kerja tersebut dipindahkan kepada pegawai yang menggantikan sesuai dengan jumlah jam kerja yang digantikan.
(8) Apabila diperlukan, misalnya saat ada acara atau pengunjung sedang ramai, PIHAK KEDUA bersedia bekerja melebihi jam kerja atas permintaan PIHAK PERTAMA.
(9) Bonus atau kompensasi atas tambahan jam kerja sebagaimana dimaksud pada ayat (8) dihitung dan dibayarkan oleh PIHAK PERTAMA.

Pasal 4 - Kepatuhan pada Aturan Batang Garing
(1) PIHAK KEDUA wajib melaksanakan semua aturan yang berlaku di {tempat}, termasuk Peraturan Kerja yang dibuat dalam dokumen terpisah dari perjanjian ini, serta aturan dan arahan lain yang ditetapkan oleh PIHAK PERTAMA di kemudian hari. PIHAK PERTAMA dapat memperbarui Peraturan Kerja sesuai kebutuhan usaha, dan setiap perubahan berlaku setelah diberitahukan kepada PIHAK KEDUA.
(2) PIHAK KEDUA wajib menjaga nama baik usaha dan menjaga kerahasiaan resep, harga pokok, data, dan informasi usaha, baik selama maupun setelah masa kerja.
(3) Selama masa perjanjian, PIHAK KEDUA dilarang bekerja pada, membantu, atau menjalankan usaha lain yang sejenis atau menjadi pesaing {tempat} tanpa izin tertulis dari PIHAK PERTAMA.
(4) Pelanggaran terhadap aturan tersebut dikenai sanksi sebagaimana diatur dalam Pasal 11.

Pasal 5 - Bekerja Sepenuh Hati dan Profesional
(1) PIHAK KEDUA wajib melaksanakan semua pekerjaan dengan sepenuh hati, sungguh-sungguh, jujur, dan bertanggung jawab.
(2) PIHAK KEDUA wajib bersikap profesional dan tidak membawa masalah pribadi, masalah hati, masalah keluarga, maupun masalah lain dari luar ke tempat kerja, agar tidak mengganggu pekerjaan, pelayanan kepada pelanggan, dan hubungan dengan rekan kerja.
(3) Apabila PIHAK KEDUA sedang menghadapi masalah yang mengganggu pekerjaan, PIHAK KEDUA dapat membicarakannya secara baik-baik dengan PIHAK PERTAMA.
(4) PIHAK KEDUA wajib berpakaian rapi, bersih, dan sopan selama bekerja. Karena bekerja dengan makanan dan minuman, PIHAK KEDUA juga wajib menjaga kebersihan diri, antara lain rambut rapi atau diikat, kuku pendek dan bersih, mencuci tangan sebelum mengolah pesanan, dan tidak mengolah pesanan saat menderita penyakit menular.

Pasal 6 - Hak PIHAK KEDUA
(1) PIHAK KEDUA berhak menerima hak sesuai dengan kesepakatan yang dibuat bersama PIHAK PERTAMA.
(2) Besaran upah PIHAK KEDUA ditetapkan tersendiri berdasarkan kesepakatan dengan PIHAK PERTAMA, bersifat rahasia, dan dibayarkan melalui transfer ke rekening bank atau akun dompet digital atas nama PIHAK KEDUA, yaitu {bank} dengan nomor {rekening}, yang selanjutnya disebut rekening.
(3) Upah dibayarkan setiap bulan pada tanggal 1 (satu) untuk masa kerja bulan sebelumnya. Apabila tanggal tersebut jatuh pada hari libur, pembayaran dilakukan pada hari kerja berikutnya.
(4) PIHAK KEDUA wajib memberitahukan setiap perubahan rekening kepada PIHAK PERTAMA paling lambat 7 (tujuh) hari sebelum tanggal pembayaran upah. Selama belum ada pemberitahuan, pembayaran tetap dilakukan ke rekening sebagaimana tercantum pada ayat (2).
(5) Pembayaran yang telah ditransfer ke rekening sebagaimana dimaksud pada ayat (2), atau ke rekening terakhir yang diberitahukan oleh PIHAK KEDUA, dianggap sah dan telah diterima. PIHAK PERTAMA tidak bertanggung jawab atas kegagalan, keterlambatan, atau kesalahan penerimaan pembayaran yang disebabkan oleh rekening tidak aktif, ditutup, diblokir, akun hilang atau diambil alih pihak lain, kesalahan data rekening, maupun perubahan rekening yang tidak diberitahukan oleh PIHAK KEDUA.
(6) PIHAK KEDUA berhak atas libur (cuti) sebanyak {jatah_libur} hari setiap bulan, yang diajukan melalui aplikasi absensi. Apabila jatah cuti tersebut tidak diambil dalam bulan yang bersangkutan, PIHAK PERTAMA memberikan bonus kepada PIHAK KEDUA yang dihitung dan dibayarkan oleh PIHAK PERTAMA.
(7) Ketentuan hari kerja dan libur pada hari besar, seperti Hari Raya Idul Fitri (Lebaran) dan Hari Natal, ditetapkan berdasarkan kesepakatan antara PIHAK PERTAMA dan PIHAK KEDUA.
(8) Hak lain di luar yang tercantum dalam pasal ini hanya berlaku apabila telah disepakati bersama oleh kedua belah pihak.

Pasal 7 - Kekayaan Intelektual
(1) Segala bentuk kekayaan intelektual {tempat}, termasuk namun tidak terbatas pada nama dan merek usaha, logo, menu, resep, racikan dan cara penyajian, nama produk, desain, foto, video, konten media sosial, materi promosi, serta ide dan karya lain yang dibuat, dikembangkan, atau disempurnakan oleh PIHAK KEDUA selama masa kerja atau dengan memakai fasilitas usaha, sepenuhnya menjadi milik {tempat}.
(2) PIHAK PERTAMA berhak sepenuhnya untuk memakai, mengubah, mengembangkan, menjual, dan mendaftarkan seluruh kekayaan intelektual tersebut tanpa memerlukan izin dari PIHAK KEDUA dan tanpa kewajiban memberikan imbalan tambahan kepada PIHAK KEDUA di luar hak yang telah disepakati.
(3) PIHAK KEDUA dilarang mengklaim, mengakui sebagai miliknya, mendaftarkan atas namanya, menjual, atau memakai kekayaan intelektual tersebut untuk kepentingan pribadi maupun pihak lain, baik selama maupun setelah masa kerja berakhir, tanpa izin tertulis dari PIHAK PERTAMA.
(4) Pelanggaran terhadap pasal ini merupakan pelanggaran berat, dan PIHAK PERTAMA berhak menuntut ganti rugi sesuai ketentuan hukum yang berlaku.

Pasal 8 - Izin Sakit
Izin tidak masuk kerja karena sakit hanya dapat diberikan secara langsung oleh PIHAK PERTAMA.

Pasal 9 - Evaluasi Kondisi Usaha dan Keadaan Kahar
(1) Apabila selama 3 (tiga) bulan berturut-turut {tempat} tidak dapat memenuhi kebutuhan dasar operasional usahanya, PIHAK PERTAMA berhak melakukan evaluasi terhadap kebutuhan dan jumlah staf.
(2) PIHAK KEDUA bersedia dievaluasi dan menerima hasil evaluasi tersebut, termasuk diistirahatkan (dirumahkan) untuk sementara waktu sampai kondisi usaha kembali membaik.
(3) PIHAK PERTAMA memberitahukan hasil evaluasi kepada PIHAK KEDUA secara langsung paling lambat 7 (tujuh) hari sebelum hasil evaluasi tersebut berlaku. Hak PIHAK KEDUA selama diistirahatkan diatur berdasarkan kesepakatan kedua belah pihak.
(4) Keadaan kahar (force majeure) adalah kejadian di luar kemampuan dan kendali kedua belah pihak, antara lain gempa bumi, banjir, tanah longsor, kebakaran, angin puting beliung, wabah penyakit, atau bencana lain yang menyebabkan kerusakan pada tempat usaha atau menghentikan kegiatan usaha {tempat}.
(5) Kewajiban yang tidak dapat dilaksanakan oleh salah satu pihak karena keadaan kahar tidak dianggap sebagai pelanggaran perjanjian ini.
(6) Selama kegiatan usaha terhenti atau terganggu akibat keadaan kahar, PIHAK KEDUA bersedia untuk sementara waktu tidak menerima upah atau menerima upah yang dibayarkan sebagian, sesuai dengan kemampuan usaha dan kesepakatan dengan PIHAK PERTAMA.
(7) Setelah keadaan kahar berakhir, PIHAK KEDUA bersedia membantu memulihkan tempat usaha, antara lain membersihkan, merapikan, dan menata kembali area kerja serta peralatan, sesuai dengan arahan PIHAK PERTAMA. Atas pekerjaan pemulihan tersebut, PIHAK KEDUA menerima upah sesuai dengan kesepakatan kedua belah pihak.
(8) PIHAK PERTAMA memberitahukan kepada PIHAK KEDUA secara langsung mengenai terjadinya keadaan kahar, perkiraan lamanya kegiatan usaha terhenti, dan waktu dimulainya kembali kegiatan usaha.

Pasal 10 - Tanggung Jawab atas Barang dan Kas
(1) PIHAK KEDUA wajib menjaga dan menggunakan peralatan, perlengkapan, bahan, dan barang milik {tempat} dengan baik dan hanya untuk keperluan usaha.
(2) Kerusakan atau kehilangan barang milik usaha yang terjadi karena kelalaian atau kesengajaan PIHAK KEDUA menjadi tanggung jawab PIHAK KEDUA dan wajib diganti sesuai nilai kerugian.
(3) PIHAK KEDUA yang bertugas memegang kas wajib mencocokkan uang kas dengan catatan penjualan pada setiap akhir shift. Selisih kurang yang tidak dapat dijelaskan menjadi tanggung jawab PIHAK KEDUA yang bertugas pada shift tersebut dan wajib diganti.
(4) Penggantian sebagaimana dimaksud pada ayat (2) dan ayat (3) dibicarakan bersama dan dapat diperhitungkan dari upah PIHAK KEDUA.

Pasal 11 - Pelanggaran dan Sanksi
(1) Pelanggaran terhadap perjanjian ini atau Peraturan Kerja dikenai sanksi secara bertahap: teguran lisan, Surat Peringatan Pertama (SP1), Surat Peringatan Kedua (SP2), dan Surat Peringatan Ketiga (SP3). Setiap surat peringatan berlaku selama 6 (enam) bulan.
(2) Apabila PIHAK KEDUA kembali melakukan pelanggaran selama SP3 masih berlaku, PIHAK PERTAMA berhak mengakhiri perjanjian ini.
(3) Yang termasuk pelanggaran berat, antara lain:
a. mencuri, menggelapkan, atau menipu, termasuk memanipulasi absensi, catatan penjualan, atau uang kas;
b. datang dalam keadaan mabuk, atau membawa, memakai, maupun mengedarkan minuman keras atau narkoba di tempat kerja;
c. berkelahi, menganiaya, mengancam, menghina, atau melecehkan pelanggan, rekan kerja, maupun PIHAK PERTAMA;
d. dengan sengaja merusak atau menghilangkan barang milik usaha;
e. membocorkan rahasia usaha atau melanggar Pasal 7 tentang Kekayaan Intelektual;
f. tidak masuk kerja 5 (lima) hari berturut-turut tanpa keterangan yang sah;
g. melakukan perbuatan lain yang diancam pidana.
(4) Pelanggaran berat dapat langsung dikenai pengakhiran perjanjian tanpa melalui tahapan sanksi sebagaimana dimaksud pada ayat (1), dan tidak menghapus kewajiban PIHAK KEDUA untuk mengganti kerugian.

Pasal 12 - Berakhirnya Perjanjian dan Pengunduran Diri
(1) Perjanjian berakhir apabila jangka waktu habis, atas kesepakatan kedua belah pihak, atau karena pelanggaran sebagaimana diatur dalam Pasal 11.
(2) PIHAK KEDUA yang ingin mengundurkan diri wajib memberitahukan secara tertulis kepada PIHAK PERTAMA paling lambat 14 (empat belas) hari sebelum hari terakhir bekerja, dan tetap bekerja seperti biasa sampai hari terakhir tersebut. PIHAK PERTAMA yang ingin mengakhiri perjanjian lebih awal di luar pelanggaran berat juga wajib memberitahukan paling lambat 14 (empat belas) hari sebelumnya.
(3) Sisa upah PIHAK KEDUA dan kewajiban yang belum selesai, termasuk penggantian sebagaimana diatur dalam Pasal 10, diselesaikan paling lambat pada tanggal pembayaran upah berikutnya.
(4) Apabila hubungan kerja berakhir, baik karena jangka waktu 1 (satu) tahun telah habis, karena PIHAK KEDUA mengundurkan diri atau sebab lain sebelum jangka waktu tersebut habis, maupun karena perjanjian kerja yang baru belum diterbitkan, seluruh ketentuan mengenai pembayaran dalam perjanjian ini, termasuk upah, bonus, dan kompensasi tambahan jam kerja, tidak berlaku lagi untuk masa setelah hari terakhir PIHAK KEDUA bekerja. Pembayaran untuk masa kerja berikutnya diatur dalam perjanjian kerja yang baru.
(5) Ketentuan pada ayat (4) tidak menghapus hak PIHAK KEDUA atas pekerjaan yang telah dilaksanakan sampai dengan hari terakhir bekerja dan hak lain yang wajib dibayarkan menurut peraturan perundang-undangan, serta tidak menghapus kewajiban PIHAK KEDUA sebagaimana diatur dalam Pasal 4 ayat (2), Pasal 7, dan Pasal 10.

Pasal 13 - Penyelesaian Perselisihan dan Penutup
(1) Hal-hal yang belum diatur dalam perjanjian ini, serta setiap perselisihan yang timbul antara kedua belah pihak, diselesaikan secara musyawarah untuk mufakat.
(2) PIHAK KEDUA menyatakan bahwa data diri sebagaimana tercantum di atas adalah benar dan sesuai dengan KTP.
(3) Perjanjian ini ditandatangani secara elektronik oleh kedua belah pihak melalui sistem {tempat}, mengikat setelah disetujui oleh kedua belah pihak, dan berlaku selama jangka waktu sebagaimana diatur dalam Pasal 2.`;

// Tugas utama menurut jabatan. Staf yang merangkap mendapat gabungan tugas dari semua jabatannya.
const TUGAS: [RegExp, string[]][] = [
  [/barista/i, [
    "meracik dan menyajikan kopi serta minuman lain sesuai resep dan standar yang ditetapkan PIHAK PERTAMA",
    "menjaga mutu, rasa, dan tampilan minuman serta memastikan minuman sesuai dengan pesanan pelanggan",
    "mengoperasikan, membersihkan, dan merawat mesin kopi, penggiling kopi, dan peralatan bar lainnya",
    "memeriksa kelayakan dan masa pakai bahan minuman serta menyimpannya dengan benar",
  ]],
  [/kasir|penyaji/i, [
    "menyambut dan melayani pelanggan dengan ramah serta mencatat pesanan dengan benar",
    "menerima pembayaran tunai dan nontunai serta mencatat setiap transaksi pada sistem kasir",
    "mengantarkan pesanan kepada pelanggan dan membereskan meja setelah digunakan",
    "mencocokkan uang kas dengan catatan penjualan pada setiap akhir shift sebagaimana diatur dalam Pasal 10 ayat (3)",
  ]],
  [/juru masak|koki|dapur/i, [
    "menyiapkan dan memasak makanan sesuai menu, resep, dan standar yang ditetapkan PIHAK PERTAMA",
    "menjaga mutu, rasa, kematangan, porsi, dan kebersihan makanan yang disajikan",
    "menjaga kebersihan dapur dan peralatan masak serta menggunakan kompor, gas, dan peralatan listrik dengan aman",
    "memeriksa kelayakan dan masa pakai bahan makanan serta menyimpannya dengan benar",
  ]],
  [/keuangan|pembukuan|akunt/i, [
    "mencatat setiap pemasukan dan pengeluaran usaha secara benar dan lengkap serta menyimpan buktinya",
    "menyusun dan menyerahkan laporan keuangan secara berkala kepada PIHAK PERTAMA",
    "menjaga kerahasiaan seluruh data keuangan usaha",
  ]],
];
export function tugasJabatan(jabatan: string): string {
  const t = TUGAS.filter(([pola]) => pola.test(jabatan)).flatMap(([, isi]) => isi);
  if (!t.length) t.push("melaksanakan seluruh pekerjaan yang berkaitan dengan jabatannya dengan baik dan tepat waktu", "mengikuti pembagian kerja dan arahan yang ditetapkan PIHAK PERTAMA");
  return t.map((x, i) => `${String.fromCharCode(97 + i)}. ${x}${i === t.length - 1 ? "." : ";"}`).join("\n");
}

export const PERATURAN_DEFAULT = `1. Datang tepat waktu sesuai shift, lalu wajib mengisi absensi yang disediakan pengelola, baik melalui aplikasi (absen masuk dengan selfie di lokasi) maupun secara manual. Jika kamera bermasalah, gunakan pilihan absen tanpa foto dengan alasan yang benar.
2. Pada hari Sabtu, semua staf masuk 2 shift (siang dan malam), kecuali diizinkan oleh pemilik.
3. Keterlambatan lebih dari {toleransi} menit dicatat sebagai terlambat. Keterlambatan yang berulang akan mendapat teguran.
4. Tidak masuk kerja tanpa keterangan dicatat sebagai alpa dan dapat dikenai sanksi.
5. Cuti paling banyak {jatah_libur} hari per bulan dan diajukan melalui aplikasi pada hari yang bersangkutan. Cuti yang tidak diambil diganti dengan bonus dari pemilik.
6. Izin sakit hanya dapat diberikan secara langsung oleh pemilik.
7. Semua staf, apa pun jabatannya, wajib menjaga kebersihan dan kerapian {tempat}, termasuk membuang sampah, menyapu, mengepel, mencuci peralatan, serta membersihkan area kerja dan area pelanggan.
8. Bersikap sopan dan ramah kepada pelanggan dan rekan kerja.
9. Tidak menggunakan HP untuk keperluan pribadi saat melayani pelanggan, kecuali keadaan darurat.
10. Dilarang mengambil, memakai, atau membawa pulang barang dan bahan milik usaha tanpa izin.
11. Menjaga kerahasiaan resep, harga pokok, dan data usaha. Menu, logo, konten, dan karya lain yang dibuat selama bekerja adalah milik {tempat} dan tidak boleh diklaim atau digunakan di luar usaha.
12. Pelanggaran terhadap peraturan ini dikenai sanksi sesuai Pasal 11 Perjanjian Kerja, mulai dari teguran lisan, surat peringatan (SP1 sampai SP3), hingga pengakhiran perjanjian.`;

const BULAN_PANJANG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const HARI_PANJANG = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
export const tglPanjang = (t: string) => (/^\d{4}-\d{2}-\d{2}/.test(t || "")
  ? `${+t.slice(8, 10)} ${BULAN_PANJANG[+t.slice(5, 7) - 1]} ${t.slice(0, 4)}` : "-");
export const hariTglPanjang = (t: string) => `${HARI_PANJANG[new Date(t.slice(0, 10) + "T00:00:00Z").getUTCDay()]}, ${tglPanjang(t)}`;

// Ganti {kunci} dengan nilai. Kunci yang tidak dikenal dibiarkan apa adanya.
export const isiTemplate = (t: string, v: Record<string, string>) =>
  String(t || "").replace(/\{(\w+)\}/g, (m, k) => (k in v ? (v[k] || "-") : m));

export type TtdElektronik = { nama: string; waktu: string; kode: string };
export type DataPdf = {
  tempat: string; alamatUsaha?: string; judul: string; periode: string; kontrak: string; peraturan: string;
  pemilik: string; nama: string; tanggal: string; waktu: string; id: string; ip?: string;
  // Tanda tangan elektronik: tt1 = PIHAK PERTAMA (pemilik), tt2 = PIHAK KEDUA (staf). Null = belum.
  tt1?: TtdElektronik | null; tt2?: TtdElektronik | null; logo?: Uint8Array | null; contoh?: boolean;
};

export async function buatPdfKontrak(d: DataPdf): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${d.judul} - ${d.nama}`); pdf.setAuthor(d.tempat); pdf.setCreator("Sistem Absensi " + d.tempat);
  const reg = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ok = new Set(reg.getCharacterSet());
  const bersih = (s: string) => [...String(s ?? "").replace(/\t/g, "  ")].map((ch) => (ch === "\n" || ok.has(ch.codePointAt(0)!) ? ch : "?")).join("");
  const W = 595.28, H = 841.89, M = 56, LW = W - 2 * M;
  const hitam = rgb(0.06, 0.09, 0.16), abu = rgb(0.4, 0.45, 0.52), hijau = rgb(0.42, 0.06, 0.1);
  let page = pdf.addPage([W, H]), y = H - M;
  // Watermark: logo samar di tengah pola garis ulir, nama usaha horizontal dengan spasi huruf lebar,
  // dan sub-judul kecil di antara dua garis halus. Semua berwarna maroon sangat tipis agar teks kontrak tetap jelas.
  let logoWm: any = null;
  if (d.logo) { try { logoWm = await pdf.embedPng(d.logo); } catch (_) { logoWm = null; } }
  const maroonWm = rgb(0.42, 0.06, 0.1);
  const lebarSpasi = (t: string, f: any, sz: number, tr: number) => f.widthOfTextAtSize(t, sz) + tr * Math.max(0, [...t].length - 1);
  const tulisSpasi = (pg: any, t: string, f: any, sz: number, tr: number, yy: number, op: number) => {
    let x = (W - lebarSpasi(t, f, sz, tr)) / 2;
    for (const ch of [...t]) { pg.drawText(ch, { x, y: yy, size: sz, font: f, color: maroonWm, opacity: op }); x += f.widthOfTextAtSize(ch, sz) + tr; }
  };
  const kataWm = bersih(d.tempat.toUpperCase()).trim().split(/\s+/).filter(Boolean);
  const judulWm = kataWm.length > 1 ? kataWm.slice(0, -1).join(" ") : kataWm.join(" ");
  const subWm = kataWm.length > 1 ? kataWm[kataWm.length - 1] : "";
  // Garis ulir (guilloche) seperti pada sertifikat: beberapa lingkaran bergelombang yang saling menyilang,
  // ditambah pita gelombang tipis di atas dan bawah halaman. Path dihitung sekali lalu dipakai di setiap halaman.
  const ulirLingkar = (r0: number, amp: number, k: number, fase: number, n = 540) => {
    let d = "";
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2, r = r0 + amp * Math.sin(k * t + fase);
      d += `${i ? "L" : "M"}${(r * Math.cos(t)).toFixed(1)} ${(r * Math.sin(t)).toFixed(1)}`;
    }
    return d + "Z";
  };
  const ulirPita = (lebar: number, amp: number, periode: number, fase: number) => {
    let d = "";
    for (let x = 0; x <= lebar; x += 2) d += `${x ? "L" : "M"}${x.toFixed(1)} ${(amp * Math.sin((x / periode) * Math.PI * 2 + fase)).toFixed(1)}`;
    return d;
  };
  const RINGS: string[] = [];
  for (let i = 0; i < 6; i++) RINGS.push(ulirLingkar(126, 7, 24, (i * Math.PI) / 6));
  for (let i = 0; i < 4; i++) RINGS.push(ulirLingkar(108, 4, 36, (i * Math.PI) / 4));
  const PITA: string[] = [];
  for (let i = 0; i < 4; i++) PITA.push(ulirPita(W - 2 * M, 3.2, 26, (i * Math.PI) / 4));
  const watermark = (pg: any) => {
    const cx = W / 2, cy = H / 2 + 40, r = 118;
    for (const d of RINGS) pg.drawSvgPath(d, { x: cx, y: cy, borderColor: maroonWm, borderWidth: 0.4, borderOpacity: 0.16 });
    for (const yb of [H - 24, 46]) for (const d of PITA) pg.drawSvgPath(d, { x: M, y: yb, borderColor: maroonWm, borderWidth: 0.35, borderOpacity: 0.16 });
    if (logoWm) { const t = 150, sc = t / logoWm.height, lw = logoWm.width * sc; pg.drawImage(logoWm, { x: cx - lw / 2, y: cy - t / 2, width: lw, height: t, opacity: 0.07 }); }
    const yJudul = cy - r - 42;
    tulisSpasi(pg, judulWm, reg, 24, 9, yJudul, 0.09);
    if (subWm) {
      const ySub = yJudul - 26, lsub = lebarSpasi(subWm, reg, 10, 6), gap = 12, garis = 46;
      tulisSpasi(pg, subWm, reg, 10, 6, ySub, 0.1);
      const yl = ySub + 3.5;
      pg.drawLine({ start: { x: cx - lsub / 2 - gap - garis, y: yl }, end: { x: cx - lsub / 2 - gap, y: yl }, thickness: 0.6, color: maroonWm, opacity: 0.1 });
      pg.drawLine({ start: { x: cx + lsub / 2 + gap, y: yl }, end: { x: cx + lsub / 2 + gap + garis, y: yl }, thickness: 0.6, color: maroonWm, opacity: 0.1 });
    }
  };
  watermark(page);
  const halBaru = () => { page = pdf.addPage([W, H]); watermark(page); y = H - M; };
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
  // Isi bertingkat: "(1)", "a.", "1." diberi indentasi gantung; "Label: isi" di blok data dibuat sejajar.
  const SZ = 10.5, LH = SZ * 1.45, KOLOM_LABEL = 96;
  const bungkusLebar = (teks: string, lebar: number) => {
    const out: string[] = []; let cur = "";
    for (const k of teks.trim().split(/\s+/).filter(Boolean)) {
      const coba = cur ? cur + " " + k : k;
      if (cur && reg.widthOfTextAtSize(coba, SZ) > lebar) { out.push(cur); cur = k; } else cur = coba;
    }
    if (cur) out.push(cur);
    return out;
  };
  const gambarBaris = (x: number, teks: string) => { butuh(LH); if (teks) page.drawText(teks, { x, y: y - SZ, size: SZ, font: reg, color: hitam }); y -= LH; };
  const tulisIsi = (teks: string) => {
    for (const mentah of bersih(teks).split("\n")) {
      const masuk = /^\s+/.test(mentah), baris = mentah.trim();
      if (!baris) { y -= LH * 0.5; continue; }
      const butir = /^(\(\d+\)|[a-z]\.|\d+\.)\s+(.*)$/.exec(baris);
      const label = masuk ? /^([^:]{2,24}):\s*(.*)$/.exec(baris) : null;
      if (butir) {
        const dasar = /^[a-z]\./.test(butir[1]) ? M + 22 : M, gantung = 22;
        const isi = butir[2], lbl = label;
        const nomorSaja = /^\d+\.$/.test(butir[1]) && /^[^:]{2,24}:/.test(isi);
        if (nomorSaja && lbl === null) {
          // Butir bernomor yang langsung berisi "Label: isi" (blok data PIHAK).
          const m = /^([^:]{2,24}):\s*(.*)$/.exec(isi)!;
          butuh(LH); page.drawText(butir[1], { x: dasar, y: y - SZ, size: SZ, font: reg, color: hitam });
          tulisLabel(m[1], m[2]); continue;
        }
        bungkusLebar(isi, LW - (dasar - M) - gantung).forEach((ln, i) => {
          if (i === 0) { butuh(LH); page.drawText(butir[1], { x: dasar, y: y - SZ, size: SZ, font: reg, color: hitam }); }
          gambarBaris(dasar + gantung, ln);
        });
      } else if (label) tulisLabel(label[1], label[2]);
      else bungkusLebar(baris, LW - (masuk ? 22 : 0)).forEach((ln) => gambarBaris(M + (masuk ? 22 : 0), ln));
    }
  };
  const tulisLabel = (lbl: string, isi: string) => {
    const xL = M + 22, xI = xL + KOLOM_LABEL + 10;
    bungkusLebar(isi || "-", W - M - xI).forEach((ln, i) => {
      if (i === 0) { butuh(LH); page.drawText(lbl, { x: xL, y: y - SZ, size: SZ, font: reg, color: hitam }); page.drawText(":", { x: xL + KOLOM_LABEL, y: y - SZ, size: SZ, font: reg, color: hitam }); }
      gambarBaris(xI, ln);
    });
  };
  // Kop: logo, nama usaha (huruf besar), alamat usaha.
  const yKop = y;
  if (d.logo) {
    try { const img = await pdf.embedPng(d.logo); const s = 54 / img.height; page.drawImage(img, { x: M, y: yKop - 54, width: img.width * s, height: 54 }); } catch (_) { /* logo opsional */ }
  }
  const xKop = M + 66, lKop = W - M - xKop;
  page.drawText(bersih(d.tempat.toUpperCase()), { x: xKop, y: yKop - 18, size: 16, font: bold, color: rgb(0, 0, 0) });
  let yA = yKop - 33;
  for (const ln of (d.alamatUsaha ? bungkus(d.alamatUsaha, reg, 9, lKop) : []).slice(0, 2)) { page.drawText(ln, { x: xKop, y: yA, size: 9, font: reg, color: hitam }); yA -= 12; }
  page.drawText(bersih("Dokumen kontrak kerja elektronik"), { x: xKop, y: yA, size: 8, font: reg, color: abu });
  y = Math.min(yKop - 62, yA - 10);
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1.5, color: hijau });
  page.drawLine({ start: { x: M, y: y - 3 }, end: { x: W - M, y: y - 3 }, thickness: 0.5, color: hijau });
  y -= 24;
  if (d.contoh) tulis("CONTOH - BELUM DISETUJUI", { f: bold, size: 11, warna: rgb(0.72, 0.1, 0.1), tengah: true, jarak: 4 });
  tulis(d.judul.toUpperCase(), { f: bold, size: 15, tengah: true });
  tulis("Periode " + d.periode, { size: 10, warna: abu, tengah: true, jarak: 12 });
  // Isi kontrak: baris "Pasal ..." ditebalkan
  for (const par of bersih(d.kontrak).split(/\n{2,}/)) {
    const [pertama, ...sisa] = par.split("\n");
    const ps = /^\s*(Pasal\s+\d+)\s*[-:.]?\s*(.*)$/i.exec(pertama);
    if (ps) {
      butuh(60); y -= 4;
      tulis(ps[1].replace(/^pasal/i, "Pasal"), { f: bold, size: 11, tengah: true });
      if (ps[2]) tulis(ps[2], { f: bold, size: 11, tengah: true });
      y -= 3;
      if (sisa.length) tulisIsi(sisa.join("\n"));
    } else tulisIsi(par);
    y -= 7;
  }
  // Peraturan Kerja adalah dokumen terpisah karena isinya bisa berubah. Hanya kontrak lama, yang teksnya menyebut
  // peraturan sebagai bagian tidak terpisahkan dari perjanjian, yang tetap memuatnya sebagai lampiran.
  if (d.peraturan && d.kontrak.includes("Peraturan Kerja yang menjadi bagian tidak terpisahkan")) {
    butuh(60); y -= 6;
    tulis("LAMPIRAN - PERATURAN KERJA " + d.tempat.toUpperCase(), { f: bold, size: 12, jarak: 4 });
    tulisIsi(d.peraturan); y -= 10;
  }
  // Tanda tangan elektronik
  butuh(170);
  tulis("Demikian perjanjian ini dibuat dengan sebenar-benarnya dan disetujui oleh kedua belah pihak dalam keadaan sadar, tanpa paksaan dari pihak mana pun.", { jarak: 10 });
  const kolom = (LW - 30) / 2, yAtas = y;
  const kotak = (x: number, judul: string, t: TtdElektronik | null | undefined, namaDefault: string, peran: string) => {
    page.drawText(judul, { x, y: yAtas - 11, size: 10.5, font: bold, color: hitam });
    const yk = yAtas - 22, tk = 78;
    page.drawRectangle({ x, y: yk - tk, width: kolom, height: tk, borderColor: t ? hijau : abu, borderWidth: t ? 1.2 : 0.7, color: t ? rgb(0.98, 0.93, 0.94) : rgb(0.98, 0.98, 0.98) });
    const baris = t
      ? [["DITANDATANGANI SECARA ELEKTRONIK", bold, 8.5, hijau], [t.nama, bold, 10, hitam], [t.waktu, reg, 8.5, hitam], ["Kode verifikasi: " + t.kode, reg, 7.5, abu]]
      : [[d.contoh ? "CONTOH - BELUM DITANDATANGANI" : "MENUNGGU PERSETUJUAN", bold, 8.5, abu], [namaDefault, bold, 10, hitam]];
    let yy = yk - 16;
    for (const [tx, f, sz, w] of baris as [string, any, number, any][]) {
      let teks = bersih(tx); while (teks.length > 4 && f.widthOfTextAtSize(teks, sz) > kolom - 16) teks = teks.slice(0, -2);
      page.drawText(teks, { x: x + 8, y: yy, size: sz, font: f, color: w }); yy -= sz + 7;
    }
    page.drawText(bersih(peran), { x, y: yk - tk - 14, size: 9, font: reg, color: abu });
  };
  kotak(M, "PIHAK PERTAMA", d.tt1, d.pemilik || "Pemilik " + d.tempat, "Pemilik " + d.tempat);
  kotak(M + kolom + 30, "PIHAK KEDUA", d.tt2, d.nama, "Staf " + d.tempat);
  y = yAtas - 130;
  // Kaki halaman
  const hal = pdf.getPages();
  hal.forEach((p, i) => {
    const t = bersih(`No. ${d.id} · ${d.tempat.toUpperCase()} · staf setuju ${d.tanggal} ${d.waktu} WIB${d.ip ? " · IP " + d.ip : ""} · Hal. ${i + 1}/${hal.length}`);
    p.drawText(t, { x: M, y: 30, size: 7.5, font: reg, color: abu });
  });
  return await pdf.save();
}
