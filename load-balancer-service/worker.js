require('dotenv').config();
console.log('🔍 Host DB terbaca:', process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL).hostname : 'KOSONG');

const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const jwt = require('jsonwebtoken');

const app = express();
app.use(cors());
app.use(express.json());

// Ambil PORT dan WORKER_NAME dari argumen terminal atau .env
const PORT = process.argv[2] || process.env.PORT || 3001;
const WORKER_NAME = process.argv[3] || process.env.WORKER_NAME || `Worker-${PORT}`;
const JWT_SECRET = process.env.JWT_SECRET || 'rahasia_uas_sister_2026';

// Koneksi ke Neon PostgreSQL (diperbesar ke max: 50 agar tahan stress test)
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 50
});

// Helper AI: Prediksi Regresi Linear + Rekomendasi Keberlanjutan
function generateEcoAnalysis(curah_hujan, kualitas_tanah, luas_lahan) {
  const hujan = Number(curah_hujan);
  const tanah = Number(kualitas_tanah);
  const luas = Number(luas_lahan) || 1;

  // 1. Prediksi Estimasi Panen (Regresi Linear)
  const estimasi_panen = Number(
    ((luas * 1.8) + (tanah * 0.45) + (hujan * 0.002)).toFixed(2)
  );

  // 2. Sistem Rekomendasi Pertanian Berkelanjutan
  const produktivitas = Number((estimasi_panen / luas).toFixed(2));
  const rekomendasi_tanah =
    tanah < 6
      ? 'Gunakan kompos organik & biochar untuk memulihkan unsur hara; kurangi pupuk kimia sintetis.'
      : tanah <= 8
      ? 'Pertahankan kelembapan tanah dengan mulsa daun kopi kering.'
      : 'Kondisi tanah optimal. Terapkan agroforestri (tanaman naungan) untuk menjaga kesuburan jangka panjang.';

  const rekomendasi_air =
    hujan < 1500
      ? 'Terapkan irigasi tetes (drip irrigation) untuk menghemat air hingga 40%.'
      : hujan > 2500
      ? 'Buat lubang resapan biopori dan drainase untuk mencegah erosi serta pencucian nutrisi.'
      : 'Manfaatkan penampungan air hujan (rainwater harvesting) sebagai cadangan musim kemarau.';

  return {
    estimasi_panen,
    rekomendasi_eco: {
      produktivitas_per_ha: produktivitas,
      status_lahan: produktivitas >= 4.5 ? 'Sangat Efisien' : 'Perlu Optimasi',
      konservasi_tanah: rekomendasi_tanah,
      efisiensi_air: rekomendasi_air
    }
  };
}

// Middleware Autentikasi JWT
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Akses ditolak. Token JWT tidak ditemukan.' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Token JWT tidak valid atau kedaluwarsa.' });
    }
    req.user = user;
    next();
  });
}

// 1. Endpoint Health Check (Dipantau oleh Proxy)
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'UP', worker: WORKER_NAME, port: PORT });
});

// 2. Endpoint Login (Menghasilkan JWT Token)
app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  try {
    const result = await pool.query(
      'SELECT * FROM users WHERE username = $1 AND password = $2',
      [username, password]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Username atau password salah.' });
    }

    const user = result.rows[0];
    const token = jwt.sign(
      { id: user.id, username: user.username },
      JWT_SECRET,
      { expiresIn: '2h' }
    );

    res.json({
      message: 'Login berhasil',
      token,
      user: { id: user.id, username: user.username },
      handled_by: WORKER_NAME
    });
  } catch (err) {
    console.error(`[${WORKER_NAME}] Login Error:`, err.message);
    res.status(500).json({ error: 'Terjadi kesalahan pada database.' });
  }
});

// 3. Endpoint GET Data (Wajib JWT)
app.get('/api/predictions', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM predictions ORDER BY created_at DESC LIMIT 50'
    );
    res.json({
      handled_by: WORKER_NAME,
      total: result.rows.length,
      data: result.rows
    });
  } catch (err) {
    console.error(`[${WORKER_NAME}] GET Error:`, err.message);
    res.status(500).json({ error: 'Gagal mengambil data dari database.' });
  }
});

// 4. Endpoint POST Data (Wajib JWT)
app.post('/api/predictions', authenticateToken, async (req, res) => {
  const { curah_hujan, kualitas_tanah, luas_lahan } = req.body;

  if (curah_hujan == null || kualitas_tanah == null || luas_lahan == null) {
    return res.status(400).json({ error: 'Semua field (curah_hujan, kualitas_tanah, luas_lahan) wajib diisi.' });
  }

  const { estimasi_panen, rekomendasi_eco } = generateEcoAnalysis(
    curah_hujan,
    kualitas_tanah,
    luas_lahan
  );

  try {
    const result = await pool.query(
      `INSERT INTO predictions (curah_hujan, kualitas_tanah, luas_lahan, estimasi_panen, handled_by)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [curah_hujan, kualitas_tanah, luas_lahan, estimasi_panen, WORKER_NAME]
    );

    res.status(201).json({
      message: 'Data berhasil disimpan',
      handled_by: WORKER_NAME,
      data: result.rows[0],
      rekomendasi_eco
    });
  } catch (err) {
    console.error(`[${WORKER_NAME}] POST Error:`, err.message);
    res.status(500).json({ error: 'Gagal menyimpan data ke database.' });
  }
});

app.listen(PORT, () => {
  console.log(`✅ [${WORKER_NAME}] berjalan di http://localhost:${PORT}`);
});