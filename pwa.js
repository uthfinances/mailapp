// MailApp - reglages "application web" (icone d'ecran d'accueil + manifeste).
// Les icones PNG sont generees par le code (aucune dependance, aucun fichier image a envoyer).
const zlib = require('zlib');

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crc]);
}

const VIOLET = [109, 40, 217];
const TURQUOISE = [6, 182, 212];
const VIOLET_FONCE = [91, 33, 182];

function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function distSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  let t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy);
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function inRoundRect(u, v, x0, y0, x1, y1, r) {
  const cx = Math.min(Math.max(u, x0 + r), x1 - r);
  const cy = Math.min(Math.max(v, y0 + r), y1 - r);
  return (u - cx) * (u - cx) + (v - cy) * (v - cy) <= r * r;
}

// Couleur d'un point (u, v entre 0 et 1) : fond degrade violet -> turquoise + enveloppe blanche
function colorAt(u, v) {
  const bg = mix(VIOLET, TURQUOISE, Math.min(1, Math.max(0, (u + v) / 2)));
  if (!inRoundRect(u, v, 0.22, 0.32, 0.78, 0.68, 0.035)) return bg;
  const d = Math.min(
    distSegment(u, v, 0.22, 0.32, 0.5, 0.54),
    distSegment(u, v, 0.78, 0.32, 0.5, 0.54)
  );
  return d < 0.014 ? VIOLET_FONCE : [255, 255, 255];
}

const cache = {};

function getPng(size) {
  if (cache[size]) return cache[size];
  const SS = 3; // lissage des bords (3x3 echantillons par pixel)
  const stride = size * 3 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = colorAt((x + (sx + 0.5) / SS) / size, (y + (sy + 0.5) / SS) / size);
          r += c[0]; g += c[1]; b += c[2];
        }
      }
      const n = SS * SS;
      const o = y * stride + 1 + x * 3;
      raw[o] = Math.round(r / n);
      raw[o + 1] = Math.round(g / n);
      raw[o + 2] = Math.round(b / n);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // 8 bits par couleur
  ihdr[9] = 2; // RVB, sans transparence
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  cache[size] = png;
  return png;
}

const MANIFEST = {
  name: 'MailApp',
  short_name: 'MailApp',
  description: "Campagnes d'e-mails programmees",
  lang: 'fr',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: '#1e1240',
  theme_color: '#6d28d9',
  icons: [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
  ],
};

module.exports = function installPwa(app) {
  const sendIcon = (size) => (req, res) => {
    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'public, max-age=86400');
    res.send(getPng(size));
  };
  app.get('/apple-touch-icon.png', sendIcon(180));
  app.get('/apple-touch-icon-precomposed.png', sendIcon(180));
  app.get('/icon-192.png', sendIcon(192));
  app.get('/icon-512.png', sendIcon(512));
  app.get('/manifest.json', (req, res) => {
    res.set('Content-Type', 'application/manifest+json');
    res.send(JSON.stringify(MANIFEST));
  });
};
