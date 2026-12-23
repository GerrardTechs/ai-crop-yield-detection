import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
import pickle

# Membaca data dataset lokal
df = pd.read_csv('crop_yield_data.csv')

# Menentukan fitur
X = df[['rainfall_mm', 'soil_quality_index', 'farm_size_hectares']]
y = df['crop_yield']

print("Melatih model Green AI (HistGradientBoosting)...")
# Menggunakan kembaran LightGBM yang anti-crash di Windows
model = HistGradientBoostingRegressor(max_iter=100, learning_rate=0.05, random_state=42)
model.fit(X, y)

# Menyimpan model
with open('model_panen.pkl', 'wb') as f:
    pickle.dump(model, f)

print("Sukses! Model AI versi Windows (Scikit-Learn) berhasil disimpan.")