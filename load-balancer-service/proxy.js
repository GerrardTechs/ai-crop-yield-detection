require('dotenv').config();
const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');

const app = express();

// 1. Konfigurasi CORS (Aman untuk Express v5 & Vercel)
const allowedOrigins = [
  'https://ai-crop-yield-detection.vercel.app',
  'http://localhost:5173',
];

app.use(
  cors({
    origin: function (origin, callback) {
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
const JWT_SECRET = process.env.JWT_SECRET || 'rahasia-uas-sistem-terdistribusi-2026';

// Koneksi Database Neon PostgreSQL
const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
    })
  : null;

// Simulasi status 3 Worker di Vercel (Active-Passive)
const workers = [
  { name: 'Worker-1 (Primary)', url: 'https://be-ai-crop-yield-detection.vercel.app', status: 'ONLINE' },
  { name: 'Worker-2 (Backup 1)', url: 'vercel-serverless-node-2', status: 'ONLINE' },
  { name: 'Worker-3 (Backup 2)', url: 'vercel-serverless-node-3', status: 'ONLINE' },
];

function getActiveWorker() {
  return workers.find((w) => w.status === 'ONLINE') || workers[0];
}

// Middleware Verifikasi JWT
function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Token JWT tidak ditemukan.' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Token JWT tidak valid atau kedaluwarsa.' });
    }
    req.user = user;
    next();
  });
}

// Pastikan tabel predictions tersedia di Neon PostgreSQL
async function ensureTable() {
  if (!pool) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS predictions (
      id SERIAL PRIMARY KEY,
      curah_hujan NUMERIC NOT NULL,
      kualitas_tanah NUMERIC NOT NULL,
      luas_lahan NUMERIC NOT NULL,
      estimasi_panen NUMERIC NOT NULL,
      handled_by VARCHAR(100) NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);
}

// Root check
app.get('/', (req, res) => {
  res.json({
    status: 'OK',
    message: 'API Panen Kopi (Unified Proxy + Worker) berjalan di Vercel.',
    active_worker: getActiveWorker().name,
  });
});

// Endpoint Status Cluster
app.get('/proxy/status', (req, res) => {
  res.json({
    active_worker: getActiveWorker().name,
    workers,
  });
});

// 1. POST /api/login
app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};

  if (username === 'admin' && password === 'admin123') {
    const token = jwt.sign({ username, role: 'admin' }, JWT_SECRET, {
      expiresIn: '24h',
    });

    return res.json({
      token,
      user: { username, role: 'admin' },
      handled_by: getActiveWorker().name,
    });
  }

  return res.status(401).json({ error: 'Username atau password salah.' });
});

// 2. GET /api/predictions (Wajib JWT)
app.get('/api/predictions', authenticateToken, async (req, res) => {
  try {
    if (!pool) {
      return res.status(500).json({
        error: 'DATABASE_URL belum diset di Environment Variables Vercel Backend.',
      });
    }
    await ensureTable();
    const result = await pool.query(
      'SELECT id, curah_hujan, kualitas_tanah, luas_lahan, estimasi_panen, handled_by FROM predictions ORDER BY id DESC LIMIT 50'
    );

    return res.json({
      data: result.rows,
      handled_by: getActiveWorker().name,
    });
  } catch (err) {
    console.error('Error GET /api/predictions:', err.message);
    return res.status(500).json({ error: 'Gagal mengambil data dari database.' });
  }
});

// 3. POST /api/predictions (Wajib JWT)
app.post('/api/predictions', authenticateToken, async (req, res) => {
  try {
    if (!pool) {
      return res.status(500).json({
        error: 'DATABASE_URL belum diset di Environment Variables Vercel Backend.',
      });
    }

    const { curah_hujan, kualitas_tanah, luas_lahan } = req.body || {};
    const hujan = Number(curah_hujan);
    const tanah = Number(kualitas_tanah);
    const luas = Number(luas_lahan);

    if (Number.isNaN(hujan) || Number.isNaN(tanah) || Number.isNaN(luas)) {
      return res.status(400).json({ error: 'Input harus berupa angka yang valid.' });
    }

    // Perhitungan Estimasi Panen (Regresi Linear)
    const estimasi = Number(
      (luas * (0.0012 * hujan + 0.35 * tanah - 0.15)).toFixed(2)
    );
    const handledBy = getActiveWorker().name;

    await ensureTable();
    const result = await pool.query(
      `INSERT INTO predictions (curah_hujan, kualitas_tanah, luas_lahan, estimasi_panen, handled_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, curah_hujan, kualitas_tanah, luas_lahan, estimasi_panen, handled_by`,
      [hujan, tanah, luas, Math.max(estimasi, 0), handledBy]
    );

    return res.status(201).json({
      data: result.rows[0],
      handled_by: handledBy,
    });
  } catch (err) {
    console.error('Error POST /api/predictions:', err.message);
    return res.status(500).json({ error: 'Gagal menyimpan data prediksi.' });
  }
});

// Jalankan server lokal hanya jika bukan di Vercel
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`🚀 Server berjalan di http://localhost:${PORT}`);
  });
}

module.exports = app;