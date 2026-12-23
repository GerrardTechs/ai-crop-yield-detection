from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import pickle
import pandas as pd

app = FastAPI(title="Green AI - Crop Yield API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Muat model Scikit-Learn
with open("model_panen.pkl", "rb") as f:
    model = pickle.load(f)

class DataLahan(BaseModel):
    rainfall_mm: float
    soil_quality_index: float
    farm_size_hectares: float

@app.post("/prediksi")
def prediksi_panen(data: DataLahan):
    try:
        # Ubah pesanan ke DataFrame (Scikit-Learn sangat kompatibel dengan ini)
        df_input = pd.DataFrame([data.dict()])
        
        # Jalankan prediksi
        hasil = model.predict(df_input)[0]
        
        return {
            "status": "sukses",
            "prediksi_yield_ton": round(float(hasil), 2)
        }
    except Exception as e:
        print(f"Detail error: {e}")
        return {"status": "gagal", "pesan": str(e)}