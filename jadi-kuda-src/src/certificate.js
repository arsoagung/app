// Menulis nama ke template sertifikat (public/sertifikat.png) dan mengembalikan PNG.
const NAME_BOX = { cx: 527, y: 798, maxW: 680 }; // area kotak "Dengan ini menyatakan bahwa:" di template 1054x1492

export const cleanName = (v) => v.replace(/[^\p{L}]/gu, '').slice(0, 14);
export const prettyName = (v) => (v ? v[0].toUpperCase() + v.slice(1).toLowerCase() : v);

// Template 2 MB dimuat di latar belakang selama bermain, supaya saat submit nama tidak menunggu.
let tplPromise = null;
export function preloadCertificate() {
  if (!tplPromise) {
    const img = new Image();
    img.src = './sertifikat.png';
    tplPromise = img.decode().then(() => img);
    tplPromise.catch(() => (tplPromise = null));
  }
  return tplPromise;
}

export async function drawCertificate(raw, target) {
  const name = prettyName(raw);
  const img = await preloadCertificate();
  try {
    await document.fonts?.load('800 40px "Plus Jakarta Sans"');
  } catch {
    /* pakai font cadangan */
  }
  const c = target;
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const k = c.width / 1054;
  let size = 66 * k;
  const font = (s) => `800 ${s}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
  g.font = font(size);
  while (g.measureText(name).width > NAME_BOX.maxW * k && size > 24) {
    size -= 2;
    g.font = font(size);
  }
  g.fillStyle = '#2b1a0e';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillText(name, NAME_BOX.cx * k, NAME_BOX.y * k);
  return c;
}

// Menggambar sertifikat langsung ke canvas (tanpa encode PNG/JPEG yang lambat).
export const renderCertificate = (name, canvas) => drawCertificate(name, canvas);
