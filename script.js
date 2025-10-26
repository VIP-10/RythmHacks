// ---------- CONFIG ----------
const API_BASE = "http://127.0.0.1:8000"; // Backend URL

// ---------- DOM ELEMENTS ----------
const temperatureEl = document.getElementById('temperature');
const humidityEl = document.getElementById('humidity');
const diseaseRiskEl = document.getElementById('diseaseRisk');
const suggestionEl = document.getElementById('suggestion');
const alertEl = document.getElementById('alert');
const ctx = document.getElementById('diseaseChart').getContext('2d');

const locationNameEl = document.getElementById('locationName');
const seasonNameEl = document.getElementById('seasonName');
const setLocationBtn = document.getElementById('setLocationBtn');
const detectLocationBtn = document.getElementById('detectLocationBtn');

const plantPredictionEl = document.getElementById('plantPrediction');

// ---------- STATE ----------
let season = 'Unknown';
let userLocation = { lat: null, lon: null, city: null, region: null, country: null, label: null };
let intervalData = {}; // store readings per 20-sec interval
let latestLeafClass = "None";

// ---------- CHART.JS SETUP ----------
Chart.defaults.font.family = 'Inter, system-ui, sans-serif';
Chart.defaults.font.size = 12;
Chart.defaults.font.weight = '500';

const chart = new Chart(ctx, {
    type: 'line',
    data: {
        labels: [],
        datasets: [
            {
                label: 'Raw Disease Probability (%)',
                data: [],
                borderColor: '#2d6a4f',
                backgroundColor: 'rgba(64,145,108,0.18)',
                tension: 0.35,
                fill: true,
                pointRadius: 3,
                borderWidth: 2
            },
            {
                label: 'Adjusted Probability (%)',
                data: [],
                borderColor: '#f59e0b',
                backgroundColor: 'rgba(245,158,11,0.15)',
                tension: 0.35,
                fill: true,
                pointRadius: 3,
                borderWidth: 2
            }
        ]
    },
    options: {
        responsive: true,
        plugins: { 
            legend: { display: true }, 
            tooltip: { mode: 'index', intersect: false } 
        },
        scales: {
            y: { min: 0, max: 100, title: { display: true, text: 'Disease Probability (%)' } },
            x: { title: { display: true, text: 'Time (HH:MM:SS)' } }
        }
    }
});

// ---------- HELPERS ----------
function adjustProbability(rawPct, leafClass, season) {
    let adj = rawPct;
    if (leafClass === 'At-risk' && season === 'Fall') adj = Math.max(0, rawPct - 20);
    if (leafClass === 'Diseased') adj = Math.min(100, adj + 12);
    return adj;
}

function computeSeason(monthIndexZeroBased, lat) {
    const north = (lat == null) ? true : (lat >= 0);
    if (north) {
        if ([11,0,1].includes(monthIndexZeroBased)) return 'Winter';
        if ([2,3,4].includes(monthIndexZeroBased))  return 'Spring';
        if ([5,6,7].includes(monthIndexZeroBased))  return 'Summer';
        return 'Fall';
    } else {
        if ([11,0,1].includes(monthIndexZeroBased)) return 'Summer';
        if ([2,3,4].includes(monthIndexZeroBased))  return 'Fall';
        if ([5,6,7].includes(monthIndexZeroBased))  return 'Winter';
        return 'Spring';
    }
}

async function reverseGeocode(lat, lon) {
    try {
        const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&localityLanguage=en`;
        const res = await fetch(url);
        const data = await res.json();
        return {
            city: data.city || data.locality || null,
            region: data.principalSubdivision || null,
            country: data.countryName || null
        };
    } catch { return { city: null, region: null, country: null }; }
}

function updateSeasonLabel() {
    season = computeSeason(new Date().getMonth(), userLocation.lat);
    seasonNameEl.textContent = season;
}

function formatLocationLabel(loc) {
    if (loc.city || loc.region || loc.country) return [loc.city, loc.region, loc.country].filter(Boolean).join(', ');
    if (loc.lat && loc.lon) return `${loc.lat.toFixed(3)}, ${loc.lon.toFixed(3)}`;
    return loc.label || 'Unknown';
}

async function setCoords(lat, lon) {
    userLocation.lat = lat;
    userLocation.lon = lon;
    const loc = await reverseGeocode(lat, lon);
    userLocation.city = loc.city;
    userLocation.region = loc.region;
    userLocation.country = loc.country;
    locationNameEl.textContent = formatLocationLabel(userLocation);
    updateSeasonLabel();
}

// ---------- LOCATION EVENT LISTENERS ----------
detectLocationBtn.addEventListener('click', () => {
    if (!navigator.geolocation) return alert('Geolocation not supported.');
    navigator.geolocation.getCurrentPosition(
        async (pos) => { await setCoords(pos.coords.latitude, pos.coords.longitude); },
        () => {
            alert('Could not get your location. Using default.');
            setCoords(43.653, -79.383); // default location
        }
    );
});

setLocationBtn.addEventListener('click', async () => {
    const val = prompt('Enter a location (City, Country or lat, lon):', userLocation.label || '');
    if (!val) return;
    const m = val.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (m) {
        await setCoords(parseFloat(m[1]), parseFloat(m[2]));
    } else {
        userLocation.label = val.trim();
        locationNameEl.textContent = formatLocationLabel(userLocation);
        updateSeasonLabel();
    }
});

// ---------- LIVE SENSOR DATA ----------
async function updateSensors() {
    try {
        const data = await fetch(`${API_BASE}/latest_reading`).then(res => res.json());

        temperatureEl.textContent = data.temperature?.toFixed(1) ?? "--";
        humidityEl.textContent = data.humidity?.toFixed(1) ?? "--";
        diseaseRiskEl.textContent = data.disease_prob?.toFixed(1) ?? "--";
        suggestionEl.textContent = data.suggestion ?? "--";

        alertEl.textContent =
            data.disease_prob > 70 ? "🚨 High disease risk!" :
            data.disease_prob > 30 ? "⚠️ Monitor crops" :
            "✅ Low risk";

        const timestamp = new Date(data.timestamp || new Date());
        const sec = timestamp.getSeconds();
        const intervalSec = sec - (sec % 20);
        const label = `${timestamp.getHours()}:${timestamp.getMinutes()}:${intervalSec}`;

        if (!intervalData[label]) intervalData[label] = [];
        intervalData[label].push(data.disease_prob);

        const labels = Object.keys(intervalData).sort((a,b)=>new Date(`1970-01-01T${a}`)-new Date(`1970-01-01T${b}`));
        const rawData = labels.map(lbl=>{
            const arr = intervalData[lbl];
            return arr.reduce((sum,v)=>sum+v,0)/arr.length;
        });
        const adjData = rawData.map(p=>adjustProbability(p, latestLeafClass, season));

        chart.data.labels = labels;
        chart.data.datasets[0].data = rawData;
        chart.data.datasets[1].data = adjData;
        chart.update();

    } catch(err) { console.error("Error fetching sensor data:", err); }
}

updateSensors();
setInterval(updateSensors, 2000);

// ---------- TEACHABLE MACHINE WEBCAM ----------
let tmModel, webcam, maxPredictions;

async function initTM() {
    const URL = "tm-my-image-model/"; // replace with your path
    tmModel = await tmImage.load(URL + "model.json", URL + "metadata.json");
    maxPredictions = tmModel.getTotalClasses();

    webcam = new tmImage.Webcam(320, 320, true); // width, height, flip
    await webcam.setup(); // request camera permission
    await webcam.play();

    document.getElementById("webcamContainer").appendChild(webcam.canvas);
    window.requestAnimationFrame(loop);
}

async function loop() {
    webcam.update();
    await predict();
    window.requestAnimationFrame(loop);
}

async function predict() {
    const prediction = await tmModel.predict(webcam.canvas);
    const highest = prediction.reduce((prev, curr) => (curr.probability > prev.probability ? curr : prev));
    latestLeafClass = highest.className;
    plantPredictionEl.textContent = `${highest.className} (${(highest.probability*100).toFixed(1)}%)`;

    if (highest.className === "At-risk") suggestionEl.textContent = "⚠️ Leaf shows early stress.";
    else if (highest.className === "Diseased") suggestionEl.textContent = "🚨 Leaf shows disease! Take action.";
}

initTM();
