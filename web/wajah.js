// Pengenalan wajah di HP pegawai (face-api, MIT). Model disimpan lokal di vendor/face-api/model.
// Hasilnya hanya vektor 128 angka; pencocokan dengan wajah pendaftaran dilakukan di server.
(function () {
  const BASE = 'vendor/face-api/';
  let siap = null;

  function muatSkrip(src) {
    return new Promise((ok, gagal) => {
      const s = document.createElement('script'); s.src = src; s.onload = ok;
      s.onerror = () => gagal(new Error('Gagal memuat pengenal wajah'));
      document.head.appendChild(s);
    });
  }

  // Muat library + 3 model (sekitar 8 MB, sekali saja lalu disimpan cache browser).
  function muat() {
    if (!siap) {
      siap = (async () => {
        if (!window.faceapi) await muatSkrip(BASE + 'face-api.js?v=1.7.15');
        const f = window.faceapi, M = BASE + 'model';
        try { await f.tf.setBackend('webgl'); } catch (e) { await f.tf.setBackend('cpu'); }
        await f.tf.ready();
        await Promise.all([
          f.nets.tinyFaceDetector.loadFromUri(M),
          f.nets.faceLandmark68Net.loadFromUri(M),
          f.nets.faceRecognitionNet.loadFromUri(M),
        ]);
        return f;
      })();
      siap.catch(() => { siap = null; });
    }
    return siap;
  }

  // Salin gambar mentah (tanpa cap waktu) ke kanvas kecil agar deteksi cepat dan stabil.
  function salin(src, sw, sh) {
    const s = Math.min(1, 640 / Math.max(sw, sh));
    const c = document.createElement('canvas');
    c.width = Math.round(sw * s); c.height = Math.round(sh * s);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c;
  }

  // Hasil: { vektor: number[128] } atau { vektor: null, info: 'alasan' }.
  async function baca(kanvas) {
    let f;
    try { f = await muat(); } catch (e) { return { vektor: null, info: 'pengenal wajah gagal dimuat' }; }
    try {
      const opt = new f.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.45 });
      const semua = await f.detectAllFaces(kanvas, opt).withFaceLandmarks().withFaceDescriptors();
      if (!semua.length) return { vektor: null, info: 'wajah tidak terdeteksi' };
      // Ambil wajah terbesar (paling dekat ke kamera).
      semua.sort((a, b) => b.detection.box.area - a.detection.box.area);
      return { vektor: Array.from(semua[0].descriptor, x => Math.round(x * 1e5) / 1e5), jumlah: semua.length };
    } catch (e) {
      return { vektor: null, info: 'pemeriksaan wajah gagal' };
    }
  }

  window.WAJAH = { muat, salin, baca };
})();
