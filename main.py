from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from datetime import datetime
import sqlite3

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],  # replace with your frontend URL
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# --- CORS ---
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- Database Setup ---
conn = sqlite3.connect("agrisense.db", check_same_thread=False)
c = conn.cursor()
c.execute("""
CREATE TABLE IF NOT EXISTS readings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT,
    temperature REAL,
    humidity REAL,
    disease_prob REAL,
    suggestion TEXT
)
""")
conn.commit()

# --- Data Model ---
class Reading(BaseModel):
    temperature: float
    humidity: float
    disease_prob: float = None
    suggestion: str = None

# --- Disease Probability Algorithm ---
def calculate_disease_prob(temperature: float, humidity: float) -> float:
    temp_factor = max(0, min((temperature - 10) / 25, 1))
    hum_factor = max(0, min(humidity / 100, 1))
    risk = (0.4 * hum_factor + 0.6 * temp_factor) * 100
    if humidity > 70 and 20 <= temperature <= 30:
        risk += 15
    elif humidity < 40:
        risk -= 10
    return round(max(0, min(risk, 100)), 1)

# --- Suggestion Generator ---
def generate_suggestion(prob: float, temperature: float, humidity: float) -> str:
    if prob < 15:
        return "Environment too dry — consider light watering." if humidity < 40 else "Healthy conditions. No signs of plant disease."
    elif 15 <= prob < 50:
        return "Monitor plant closely — early-stage humidity stress."
    elif 50 <= prob < 75:
        return "⚠️ Possible fungal conditions — improve airflow."
    else:
        return "🚨 High disease risk! Treat with antifungal spray and reduce moisture."

# --- Routes ---
@app.get("/")
def root():
    return {"message": "🌿 AgriSense AI Backend Running Smoothly"}

@app.post("/add_reading")
def add_reading(reading: Reading):
    disease_prob = reading.disease_prob if reading.disease_prob is not None else calculate_disease_prob(reading.temperature, reading.humidity)
    suggestion = reading.suggestion if reading.suggestion else generate_suggestion(disease_prob, reading.temperature, reading.humidity)

    c.execute("""
        INSERT INTO readings (timestamp, temperature, humidity, disease_prob, suggestion)
        VALUES (?, ?, ?, ?, ?)
    """, (
        datetime.now().isoformat(),
        reading.temperature,
        reading.humidity,
        disease_prob,
        suggestion
    ))
    conn.commit()

    return {
        "status": "success",
        "temperature": reading.temperature,
        "humidity": reading.humidity,
        "disease_prob": disease_prob,
        "suggestion": suggestion
    }

@app.get("/latest_reading")
def latest_reading():
    c.execute("SELECT * FROM readings ORDER BY id DESC LIMIT 1")
    row = c.fetchone()
    if row:
        return {
            "id": row[0],
            "timestamp": row[1],
            "temperature": row[2],
            "humidity": row[3],
            "disease_prob": row[4],
            "suggestion": row[5]
        }
    return {
        "id": 0,
        "timestamp": "",
        "temperature": 0,
        "humidity": 0,
        "disease_prob": 0,
        "suggestion": "No data yet"
    }

@app.get("/readings")
def get_readings():
    c.execute("SELECT * FROM readings ORDER BY id DESC LIMIT 20")
    rows = c.fetchall()
    return [
        {
            "id": r[0],
            "timestamp": r[1],
            "temperature": r[2],
            "humidity": r[3],
            "disease_prob": r[4],
            "suggestion": r[5]
        } for r in rows
    ]
