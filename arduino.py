import serial
import requests
import json
import time

# ------------------ Configuration ------------------
SERIAL_PORT = 'COM3'       # Your Arduino port
BAUD_RATE = 9600
BACKEND_URL = 'http://127.0.0.1:8000/add_reading'
READ_INTERVAL = 2           # seconds

# ------------------ Initialize Serial ------------------
try:
    arduino = serial.Serial(SERIAL_PORT, BAUD_RATE, timeout=1)
    print(f"✅ Connected to Arduino on {SERIAL_PORT}")
    time.sleep(2)
except Exception as e:
    print(f"❌ Error connecting to Arduino: {e}")
    exit(1)

# ------------------ Disease Risk Algorithm ------------------
def calculate_disease_risk(temperature, humidity):
    temp_factor = max(0, (temperature - 20) / 20)
    humid_factor = max(0, (humidity - 40) / 60)
    risk = (0.6 * (temp_factor ** 1.5)) + (0.4 * (humid_factor ** 1.3))
    return round(min(max(risk, 0), 1) * 100, 1)

# ------------------ Main Loop ------------------
while True:
    try:
        line = arduino.readline().decode().strip()
        if not line:
            continue

        # Parse JSON from Arduino
        try:
            data = json.loads(line)
        except json.JSONDecodeError:
            print(f"⚠️ Invalid JSON from Arduino: {line}")
            continue

        temperature = float(data.get("temperature", 0.0))
        humidity = float(data.get("humidity", 0.0))

        disease_prob = calculate_disease_risk(temperature, humidity)
        suggestion_from_arduino = str(data.get("suggestion", "All good"))

        # Payload
        reading_payload = {
            "temperature": temperature,
            "humidity": humidity,
            "disease_prob": disease_prob,
            "suggestion": suggestion_from_arduino
        }

        # POST to backend
        max_retries = 3
        for attempt in range(max_retries):
            try:
                response = requests.post(BACKEND_URL, json=reading_payload, timeout=5)
                if response.status_code == 200:
                    print(f"✅ Sent: {reading_payload}")
                else:
                    print(f"❌ Failed to send. Status {response.status_code}: {response.text}")
                break
            except requests.exceptions.RequestException as e:
                print(f"⚠️ Attempt {attempt+1} failed. Retrying in 5s... ({e})")
                time.sleep(5)

        time.sleep(READ_INTERVAL)

    except Exception as e:
        print(f"⚠️ Unexpected error: {e}")
        time.sleep(2)
