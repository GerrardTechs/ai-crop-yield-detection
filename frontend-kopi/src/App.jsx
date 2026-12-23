import { useState, useEffect, useMemo } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';

const API_BASE = 'https://be-ai-crop-yield-detection.vercel.app/';

// Helper AI Sistem Rekomendasi & Aspek Keberlanjutan
function getEcoRecommendation(item) {
  if (!item) return null;

  const hujan = Number(item.curah_hujan);
  const tanah = Number(item.kualitas_tanah);
  const luas = Number(item.luas_lahan) || 1;
  const panen = Number(item.estimasi_panen);
  const produktivitas = (panen / luas).toFixed(2);

  const tips = [];

  // Analisis Konservasi Tanah
  if (tanah < 6) {
    tips.push({
      kategori: 'Konservasi Tanah',
      warna: 'amber',
      saran: 'Kualitas tanah rendah. Gunakan kompos organik & biochar untuk memulihkan unsur hara alami serta kurangi pupuk kimia sintetis.',
    });
  } else if (tanah <= 8) {
    tips.push({
      kategori: 'Konservasi Tanah',
      warna: 'blue',
      saran: 'Kualitas tanah cukup baik. Pertahankan kelembapan dan mikroba tanah dengan mulsa daun kopi kering.',
    });
  } else {
    tips.push({
      kategori: 'Konservasi Tanah',
      warna: 'emerald',
      saran: 'Kondisi tanah optimal. Terapkan pola tanam naungan (agroforestri) untuk menjaga kesuburan jangka panjang.',
    });
  }

  // Analisis Efisiensi Air
  if (hujan < 1500) {
    tips.push({
      kategori: 'Efisiensi Air',
      warna: 'amber',
      saran: 'Curah hujan rendah. Terapkan irigasi tetes (drip irrigation) untuk menghemat penggunaan air hingga 40%.',
    });
  } else if (hujan > 2500) {
    tips.push({
      kategori: 'Efisiensi Air',
      warna: 'blue',
      saran: 'Curah hujan tinggi. Buat lubang resapan biopori dan parit drainase untuk mencegah erosi dan pencucian nutrisi tanah.',
    });
  } else {
    tips.push({
      kategori: 'Efisiensi Air',
      warna: 'emerald',
      saran: 'Curah hujan ideal. Manfaatkan penampungan air hujan (rainwater harvesting) sebagai cadangan musim kemarau.',
    });
  }

  return {
    produktivitas,
    statusLahan: Number(produktivitas) >= 4.5 ? 'Sangat Efisien' : 'Perlu Optimasi',
    tips,
  };
}

export default function App() {
  // State Autentikasi
  const [token, setToken] = useState(localStorage.getItem('jwt_token') || '');
  const [user, setUser] = useState(JSON.parse(localStorage.getItem('user_info') || 'null'));
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin123');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // State Dashboard (GET & POST)
  const [predictions, setPredictions] = useState([]);
  const [activeWorker, setActiveWorker] = useState('-');
  const [clusterStatus, setClusterStatus] = useState([]);
  const [loadingData, setLoadingData] = useState(false);
  const [submitLoading, setSubmitLoading] = useState(false);
  const [notif, setNotif] = useState(null);

  // State Form POST
  const [curahHujan, setCurahHujan] = useState('1800');
  const [kualitasTanah, setKualitasTanah] = useState('8.5');
  const [luasLahan, setLuasLahan] = useState('2.5');

  // 1. Fungsi Login (POST /api/login)
  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Login gagal');

      localStorage.setItem('jwt_token', data.token);
      localStorage.setItem('user_info', JSON.stringify(data.user));
      setToken(data.token);
      setUser(data.user);
      setActiveWorker(data.handled_by || '-');
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  // 2. Fungsi Logout
  const handleLogout = () => {
    localStorage.removeItem('jwt_token');
    localStorage.removeItem('user_info');
    setToken('');
    setUser(null);
    setPredictions([]);
  };

  // 3. Fungsi GET Data (Wajib JWT)
  const fetchPredictions = async () => {
    if (!token) return;
    setLoadingData(true);
    try {
      const res = await fetch(`${API_BASE}/api/predictions`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401 || res.status === 403) {
        handleLogout();
        return;
      }
      const result = await res.json();
      if (res.ok) {
        setPredictions(result.data || []);
        setActiveWorker(result.handled_by || '-');
      }
    } catch (err) {
      console.error('Gagal GET data:', err);
    } finally {
      setLoadingData(false);
    }
  };

  // 4. Fungsi POST Data (Wajib JWT)
  const handlePostPrediction = async (e) => {
    e.preventDefault();
    setSubmitLoading(true);
    setNotif(null);
    try {
      const res = await fetch(`${API_BASE}/api/predictions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          curah_hujan: Number(curahHujan),
          kualitas_tanah: Number(kualitasTanah),
          luas_lahan: Number(luasLahan),
        }),
      });
      if (res.status === 401 || res.status === 403) {
        handleLogout();
        return;
      }
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'Gagal menyimpan data');

      setActiveWorker(result.handled_by || '-');
      setNotif({
        type: 'success',
        text: `Berhasil disimpan oleh ${result.handled_by} (Estimasi: ${result.data.estimasi_panen} Ton)`,
      });
      fetchPredictions();
    } catch (err) {
      setNotif({ type: 'error', text: err.message });
    } finally {
      setSubmitLoading(false);
    }
  };

  // 5. Polling Status 3 Worker dari Proxy (tiap 3 detik)
  const fetchClusterStatus = async () => {
    try {
      const res = await fetch(`${API_BASE}/proxy/status`);
      const data = await res.json();
      if (res.ok) setClusterStatus(data.workers || []);
    } catch {
      setClusterStatus([]);
    }
  };

  // 6. Fungsi Export Laporan CSV
  const handleExportCSV = () => {
    if (predictions.length === 0) return;

    const headers = [
      'ID',
      'Curah Hujan (mm)',
      'Kualitas Tanah (1-10)',
      'Luas Lahan (Ha)',
      'Estimasi Panen (Ton)',
      'Diproses Oleh',
    ];
    const rows = predictions.map((item) => [
      item.id,
      item.curah_hujan,
      item.kualitas_tanah,
      item.luas_lahan,
      item.estimasi_panen,
      item.handled_by,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `laporan-estimasi-panen-kopi.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Data untuk Grafik (12 data terbaru, diurutkan dari lama ke baru)
  const chartData = useMemo(() => {
    return [...predictions]
      .slice(0, 12)
      .reverse()
      .map((item) => ({
        name: `#${item.id}`,
        estimasi: Number(item.estimasi_panen),
        tanah: Number(item.kualitas_tanah),
      }));
  }, [predictions]);

  // Rekomendasi AI berdasarkan data prediksi paling baru
  const latestEco = useMemo(() => {
    return predictions.length > 0 ? getEcoRecommendation(predictions[0]) : null;
  }, [predictions]);

  useEffect(() => {
    if (token) {
      fetchPredictions();
      fetchClusterStatus();
      const interval = setInterval(fetchClusterStatus, 3000);
      return () => clearInterval(interval);
    }
  }, [token]);

  // ==========================================
  // TAMPILAN 1: HALAMAN LOGIN
  // ==========================================
  if (!token) {
    return (
      <div className="min-h-screen bg-[#f4f6fb] flex items-center justify-center p-4 font-sans text-slate-800">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
          <div className="mb-6">
            <span className="inline-block px-3 py-1 text-xs font-semibold rounded-full bg-blue-50 text-[#2f6bff] mb-3">
              UAS Sistem Terdistribusi
            </span>
            <h1 className="text-2xl font-bold text-slate-900">Masuk ke Dashboard</h1>
            <p className="text-sm text-slate-500 mt-1">
              Autentikasi JWT terhubung ke Failover Proxy (Port 8080)
            </p>
          </div>

          {authError && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm">
              {authError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Username</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#2f6bff]"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#2f6bff]"
                required
              />
            </div>
            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-2.5 px-4 bg-[#2f6bff] hover:bg-blue-700 text-white font-semibold rounded-xl transition disabled:opacity-50"
            >
              {authLoading ? 'Memverifikasi...' : 'Login dengan JWT'}
            </button>
          </form>

          <p className="text-xs text-slate-400 text-center mt-5">
            Default akun: <strong>admin</strong> / <strong>admin123</strong>
          </p>
        </div>
      </div>
    );
  }

  // ==========================================
  // TAMPILAN 2: DASHBOARD UTAMA
  // ==========================================
  return (
    <div className="min-h-screen bg-[#f4f6fb] font-sans text-slate-800">
      {/* Top Navbar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10 print:static">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#2f6bff] text-white flex items-center justify-center font-bold">
              ST
            </div>
            <div>
              <h1 className="font-bold text-slate-900 leading-tight">Dashboard Panen Kopi</h1>
              <p className="text-xs text-slate-500">Active-Passive Failover • Green Computing</p>
            </div>
          </div>

          <div className="flex items-center gap-3 print:hidden">
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-100 text-xs font-semibold text-[#2f6bff]">
              <span className="w-2 h-2 rounded-full bg-[#2f6bff] animate-pulse"></span>
              Dilayani oleh: {activeWorker}
            </div>
            <span className="text-sm text-slate-600 hidden md:inline">
              Halo, <strong>{user?.username}</strong>
            </span>
            <button
              onClick={handleLogout}
              className="px-3.5 py-1.5 text-sm font-medium text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Live Status 3 Worker */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4 print:hidden">
          {clusterStatus.length === 0 ? (
            <div className="col-span-3 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm">
              Tidak dapat terhubung ke Failover Proxy di {API_BASE}. Pastikan container{' '}
              <code>failover-proxy</code> menyala.
            </div>
          ) : (
            clusterStatus.map((w, idx) => (
              <div
                key={idx}
                className="bg-white rounded-xl p-4 border border-slate-200 flex items-center justify-between shadow-sm"
              >
                <div>
                  <p className="text-xs text-slate-400 font-medium">{w.url}</p>
                  <p className="font-semibold text-slate-800">{w.name}</p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                    w.status === 'ONLINE'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-red-50 text-red-700 border border-red-200'
                  }`}
                >
                  {w.status}
                </span>
              </div>
            ))
          )}
        </section>

        {/* Visualisasi Grafik & Rekomendasi AI Keberlanjutan */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Grafik Tren Estimasi Panen */}
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Visualisasi Tren Estimasi Panen</h2>
                <p className="text-xs text-slate-500">
                  Grafik 12 data prediksi terbaru (dalam satuan Ton)
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#2f6bff] text-xs font-semibold">
                AI Regresi Linear
              </span>
            </div>

            {chartData.length === 0 ? (
              <div className="h-56 flex items-center justify-center text-sm text-slate-400">
                Belum ada data untuk ditampilkan pada grafik.
              </div>
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorPanen" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2f6bff" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#2f6bff" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#64748b' }} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #e2e8f0',
                        fontSize: '12px',
                      }}
                      formatter={(value) => [`${value} Ton`, 'Estimasi Panen']}
                    />
                    <Area
                      type="monotone"
                      dataKey="estimasi"
                      stroke="#2f6bff"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#colorPanen)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Kartu Rekomendasi AI & Keberlanjutan */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-lg font-bold text-slate-900">Rekomendasi Eco-AI</h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Keberlanjutan
                </span>
              </div>

              {!latestEco ? (
                <p className="text-xs text-slate-400">
                  Input data terlebih dahulu untuk melihat rekomendasi pengelolaan lahan berkelanjutan.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <div>
                      <p className="text-[11px] text-slate-500">Produktivitas Lahan (#{predictions[0].id})</p>
                      <p className="text-base font-bold text-slate-900">
                        {latestEco.produktivitas} Ton / Ha
                      </p>
                    </div>
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800">
                      {latestEco.statusLahan}
                    </span>
                  </div>

                  {latestEco.tips.map((tip, i) => (
                    <div
                      key={i}
                      className={`p-3 rounded-xl border text-xs leading-relaxed ${
                        tip.warna === 'emerald'
                          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                          : tip.warna === 'amber'
                          ? 'bg-amber-50/70 border-amber-200 text-amber-900'
                          : 'bg-blue-50/70 border-blue-200 text-blue-900'
                      }`}
                    >
                      <p className="font-bold mb-0.5">{tip.kategori}</p>
                      <p>{tip.saran}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Form POST Data */}
          <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm h-fit print:hidden">
            <h2 className="text-lg font-bold text-slate-900 mb-1">Input Data Baru (POST)</h2>
            <p className="text-xs text-slate-500 mb-5">
              Mengirim data ke <code>POST /api/predictions</code> dengan JWT Token.
            </p>

            {notif && (
              <div
                className={`mb-4 p-3 rounded-xl text-xs font-medium ${
                  notif.type === 'success'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-red-50 text-red-700 border border-red-200'
                }`}
              >
                {notif.text}
              </div>
            )}

            <form onSubmit={handlePostPrediction} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Curah Hujan (mm/tahun)
                </label>
                <input
                  type="number"
                  step="any"
                  value={curahHujan}
                  onChange={(e) => setCurahHujan(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#2f6bff]"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Kualitas Tanah (Skala 1 - 10)
                </label>
                <input
                  type="number"
                  step="any"
                  value={kualitasTanah}
                  onChange={(e) => setKualitasTanah(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#2f6bff]"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Luas Lahan (Hektar)
                </label>
                <input
                  type="number"
                  step="any"
                  value={luasLahan}
                  onChange={(e) => setLuasLahan(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#2f6bff]"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={submitLoading}
                className="w-full py-2.5 bg-[#2f6bff] hover:bg-blue-700 text-white text-sm font-semibold rounded-xl transition disabled:opacity-50"
              >
                {submitLoading ? 'Menyimpan...' : 'Simpan & Hitung Estimasi'}
              </button>
            </form>
          </section>

          {/* Tabel GET Data + Fitur Laporan */}
          <section className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Riwayat Data & Laporan (GET)</h2>
                <p className="text-xs text-slate-500">
                  Menampilkan 50 data terbaru dari Neon PostgreSQL
                </p>
              </div>
              <div className="flex items-center gap-2 print:hidden">
                <button
                  onClick={handleExportCSV}
                  disabled={predictions.length === 0}
                  className="px-3 py-1.5 text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg transition disabled:opacity-40"
                >
                  Export CSV
                </button>
                <button
                  onClick={() => window.print()}
                  disabled={predictions.length === 0}
                  className="px-3 py-1.5 text-xs font-semibold bg-blue-50 hover:bg-blue-100 text-[#2f6bff] border border-blue-200 rounded-lg transition disabled:opacity-40"
                >
                  Cetak PDF
                </button>
                <button
                  onClick={fetchPredictions}
                  disabled={loadingData}
                  className="px-3 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition"
                >
                  {loadingData ? 'Memuat...' : 'Refresh'}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                    <th className="py-2.5 px-3">ID</th>
                    <th className="py-2.5 px-3">Hujan</th>
                    <th className="py-2.5 px-3">Tanah</th>
                    <th className="py-2.5 px-3">Luas</th>
                    <th className="py-2.5 px-3">Estimasi</th>
                    <th className="py-2.5 px-3">Diproses Oleh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {predictions.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="py-8 text-center text-slate-400">
                        Belum ada data. Silakan input lewat form di sebelah kiri.
                      </td>
                    </tr>
                  ) : (
                    predictions.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 text-slate-400">#{item.id}</td>
                        <td className="py-2.5 px-3">{item.curah_hujan} mm</td>
                        <td className="py-2.5 px-3">{item.kualitas_tanah}</td>
                        <td className="py-2.5 px-3">{item.luas_lahan} Ha</td>
                        <td className="py-2.5 px-3 font-bold text-[#2f6bff]">
                          {item.estimasi_panen} Ton
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-700">
                            {item.handled_by}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}