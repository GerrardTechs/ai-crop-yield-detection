require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');

const app = express();

// 1. Konfigurasi CORS (Aman untuk Express v5 & Vercel)
const allowedOrigins = [
  'https://ai-crop-yield-detection.vercel.app',
  'http://localhost:5173',
];

app.use(
  cors({
    origin: function (origin, callback) {
      // Izinkan request tanpa origin (seperti Postman / curl / browser langsung)
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  })
);

app.use(express.json());

const PORT = process.env.PROXY_PORT || 8080;
const FONNTE_TOKEN = process.env.FONNTE_TOKEN || '';
const WA_TARGET = process.env.WA_TARGET || '';

// Daftar 3 Worker (Prioritas Active-Passive: index 0 -> 1 -> 2)
// Bisa diisi lewat Environment Variables di Vercel jika worker sudah online
const workers = [
  {
    name: 'Worker-1 (Primary)',
    url: process.env.WORKER_1_URL || 'http://localhost:3001',
    status: 'ONLINE',
  },
  {
    name: 'Worker-2 (Backup 1)',
    url: process.env.WORKER_2_URL || 'http://localhost:3002',
    status: 'ONLINE',
  },
  {
    name: 'Worker-3 (Backup 2)',
    url: process.env.WORKER_3_URL || 'http://localhost:3003',
    status: 'ONLINE',
  },
];

// Fungsi Kirim Notifikasi WhatsApp via Fonnte
async function sendWhatsAppAlert(message) {
  if (!FONNTE_TOKEN || !WA_TARGET) {
    console.log('⚠️ [WA Alert dilewati - FONNTE_TOKEN atau WA_TARGET kosong]');
    return;
  }
  try {
    await axios.post(
      'https://api.fonnte.com/send',
      { target: WA_TARGET, message },
      { headers: { Authorization: FONNTE_TOKEN }, timeout: 5000 }
    );
    console.log('📲 [WA Alert terkirim]');
  } catch (err) {
    console.error('❌ [Gagal kirim WA Alert]:', err.message);
  }
}

// Cari Worker pertama yang statusnya ONLINE (Active-Passive)
function getActiveWorker() {
  return workers.find((w) => w.status === 'ONLINE') || null;
}

// Background Health Check HANYA dijalankan di lokal (bukan di Vercel)
if (!process.env.VERCEL) {
  setInterval(async () => {
    for (const worker of workers) {
      try {
        await axios.get(`${worker.url}/health`, { timeout: 1000 });

        if (worker.status === 'OFFLINE') {
          worker.status = 'ONLINE';
          console.log(`✅ [RECOVERY] ${worker.name} kembali ONLINE`);
          sendWhatsAppAlert(
            `✅ *RECOVERY SYSTEM*\n${worker.name} (${worker.url}) telah kembali ONLINE.`
          );
        }
      } catch {
        if (worker.status === 'ONLINE') {
          worker.status = 'OFFLINE';
          const backup = getActiveWorker();
          const backupInfo = backup
            ? `Trafik dialihkan otomatis ke *${backup.name}*.`
            : '⚠️ *SEMUA WORKER OFFLINE!*';

          console.log(`🚨 [DOWN] ${worker.name} OFFLINE! ${backupInfo}`);
          sendWhatsAppAlert(
            `🚨 *ALERT FAILOVER*\n${worker.name} (${worker.url}) terdeteksi MATI.\n${backupInfo}`
          );
        }
      }
    }
  }, 1500);
}

// Root endpoint untuk cek cepat apakah server hidup
app.get('/', (req, res) => {
  res.json({
    status: 'OK',
    message: 'Failover Proxy berjalan dengan baik.',
    active_worker: getActiveWorker()?.name || 'NONE',
  });
});

// 2. Endpoint Status Cluster untuk Dashboard React
app.get('/proxy/status', (req, res) => {
  res.json({
    active_worker: getActiveWorker()?.name || 'NONE',
    workers,
  });
});

// 3. Reverse Proxy untuk semua Endpoint /api/* (Kompatibel Express v5)
app.use('/api', async (req, res) => {
  for (let attempt = 0; attempt < workers.length; attempt++) {
    const targetWorker = getActiveWorker();

    if (!targetWorker) {
      return res.status(503).json({
        error: 'Service Unavailable: Semua Backend Worker sedang OFFLINE.',
      });
    }

    try {
      const response = await axios({
        method: req.method,
        url: `${targetWorker.url}${req.originalUrl}`,
        data: req.body,
        headers: {
          'Content-Type': 'application/json',
          ...(req.headers.authorization && {
            Authorization: req.headers.authorization,
          }),
        },
        timeout: 20000,
        validateStatus: () => true,
      });

      return res.status(response.status).json(response.data);
    } catch (err) {
      if (err.code === 'ECONNABORTED') {
        return res.status(504).json({
          error: `Gateway Timeout: ${targetWorker.name} terlalu lama merespons database.`,
        });
      }

      if (targetWorker.status === 'ONLINE') {
        targetWorker.status = 'OFFLINE';
        const nextBackup = getActiveWorker();
        console.log(
          `🔄 [FAILOVER] ${targetWorker.name} gagal dihubungi, beralih ke ${nextBackup?.name || 'NONE'}`
        );
        sendWhatsAppAlert(
          `🚨 *ALERT FAILOVER (Real-time)*\n${targetWorker.name} gagal merespons.\nDialihkan ke: *${nextBackup?.name || 'TIDAK ADA'}*.`
        );
      }
    }
  }

  return res.status(503).json({
    error: 'Service Unavailable: Failover gagal karena semua worker tidak merespons.',
  });
});

// Jalankan app.listen hanya saat di lokal (bukan di Vercel)
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`🚀 Failover Proxy (Non-Docker) berjalan di http://localhost:${PORT}`);
  });
}

// Export untuk Vercel Serverless Function
module.exports = app;