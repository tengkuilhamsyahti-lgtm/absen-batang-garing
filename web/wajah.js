// Pengenalan wajah di HP pegawai (face-api, MIT). Model disimpan lokal di vendor/face-api/model.
// Hasilnya hanya vektor 128 angka; pencocokan dengan wajah pendaftaran dilakukan di server.
(function () {
  const BASE = 'vendor/face-api/';
  const M = BASE + 'model';
  let siap = null, ssd = null;

  function muatSkrip(src) {
    return new Promise((ok, gagal) => {
      const s = document.createElement('script'); s.src = src; s.onload = ok;
      s.onerror = () => gagal(new Error('Gagal memuat pengenal wajah'));
      document.head.appendChild(s);
    });
  }

  // Muat library + 3 model (sekitar 7 MB, sekali saja lalu disimpan cache browser).
  function muat() {
    if (!siap) {
      siap = (async () => {
        if (!window.faceapi) await muatSkrip(BASE + 'face-api.js?v=1.7.15');
        const f = window.faceapi;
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
  // Detektor cadangan yang lebih teliti (5 MB), hanya diunduh bila detektor cepat gagal menemukan wajah.
  function muatSsd(f) {
    if (!ssd) { ssd = f.nets.ssdMobilenetv1.loadFromUri(M); ssd.catch(() => { ssd = null; }); }
    return ssd;
  }

  // Salin gambar mentah (tanpa cap waktu) ke kanvas. Resolusi dijaga cukup tinggi (maks 1280 px)
  // supaya potongan wajah yang dibaca tajam; detektor tetap bekerja cepat karena memperkecil sendiri.
  function salin(src, sw, sh) {
    const s = Math.min(1, 1280 / Math.max(sw, sh));
    const c = document.createElement('canvas');
    c.width = Math.round(sw * s); c.height = Math.round(sh * s);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c;
  }

  // Versi lebih terang & kontras untuk foto yang gelap / backlight.
  function terangkan(kanvas) {
    const c = document.createElement('canvas'); c.width = kanvas.width; c.height = kanvas.height;
    const x = c.getContext('2d');
    if ('filter' in x) { x.filter = 'brightness(1.45) contrast(1.15)'; x.drawImage(kanvas, 0, 0); return c; }
    x.drawImage(kanvas, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) for (let k = 0; k < 3; k++) p[i + k] = Math.min(255, (p[i + k] - 128) * 1.15 + 128 + 45);
    x.putImageData(d, 0, 0); return c;
  }

  const terbesar = list => list.sort((a, b) => b.detection.box.area - a.detection.box.area)[0];

  // Coba beberapa cara deteksi, dari yang tercepat sampai yang paling teliti, lalu ulangi pada versi yang diterangkan.
  async function cari(f, kanvas) {
    const cara = [
      () => new f.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.35 }),
      () => new f.TinyFaceDetectorOptions({ inputSize: 608, scoreThreshold: 0.3 }),
      () => new f.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.3 }),
      async () => { await muatSsd(f); return new f.SsdMobilenetv1Options({ minConfidence: 0.3 }); },
    ];
    for (const k of [kanvas, terangkan(kanvas)]) {
      for (const opsi of cara) {
        let r = [];
        try { r = await f.detectAllFaces(k, await opsi()).withFaceLandmarks().withFaceDescriptors(); } catch (e) { r = []; }
        if (r.length) return terbesar(r);
      }
    }
    return null;
  }

  // Hasil: { vektor: number[128] } atau { vektor: null, info: 'alasan' }.
  async function baca(kanvas) {
    let f;
    try { f = await muat(); } catch (e) { return { vektor: null, info: 'pengenal wajah gagal dimuat' }; }
    try {
      const w = await cari(f, kanvas);
      if (!w) return { vektor: null, info: 'wajah tidak terdeteksi' };
      return { vektor: Array.from(w.descriptor, x => Math.round(x * 1e5) / 1e5), skor: Math.round(w.detection.score * 100) / 100 };
    } catch (e) {
      return { vektor: null, info: 'pemeriksaan wajah gagal' };
    }
  }

  window.WAJAH = { muat, salin, baca };
})();
