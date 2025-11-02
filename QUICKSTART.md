# Quick Start Guide - CDA Analyzer

## Installation & Setup

### 1. Backend Setup (5 minutes)

```bash
cd server
npm install
```

Configure your `.env` file:
```bash
# server/.env
NODE_ENV=dev
API_PORT=8000
OPENWEATHER_API_KEY=your_api_key_here  # Optional but recommended
```

Get a free OpenWeather API key at: https://openweathermap.org/api

Start the backend:
```bash
npm run dev
```

The backend will be running at http://localhost:8000

### 2. Frontend Setup (5 minutes)

In a new terminal:
```bash
cd frontend
npm install
npm start
```

The app will open at http://localhost:3000

### 3. Using the Startup Scripts (Easy Mode)

**Option A - Start both services together:**
```bash
# From project root
./start.sh
```

**Option B - Start services separately:**
```bash
# Terminal 1 - Backend only
cd server
./start.sh

# Terminal 2 - Frontend only
cd frontend
./start.sh
```

The startup scripts automatically:
- Kill any existing processes on the required ports (8000 for backend, 3000 for frontend)
- Check for dependencies and install if needed
- Start the services

This prevents "port already in use" errors!

## How to Use

1. **Upload a FIT File**
   - Open http://localhost:3000
   - Drag & drop your cycling FIT file
   - Fill in required parameters:
     - Rider weight (kg)
     - Bike weight (kg)
     - Road surface type

2. **Optional Advanced Parameters**
   - Custom rolling resistance coefficient (CRR)
   - Manual weather data (temperature, wind, humidity, pressure)
   - If not provided, weather will be fetched automatically

3. **Analyze**
   - Click "Analyze FIT File"
   - Wait for processing (usually 5-10 seconds)

4. **View Results**
   - Interactive route map
   - Average CDA and statistics
   - Time-series charts:
     - CDA over time
     - Speed and power
     - Elevation profile
     - Combined analysis

## What You Need in Your FIT File

For accurate CDA calculation, your FIT file must include:
- ✅ GPS coordinates (latitude/longitude)
- ✅ Speed data
- ✅ Power data (from power meter)
- ✅ Elevation/altitude data
- ✅ Timestamps

Optional but helpful:
- Temperature sensor data
- Cadence data

## Troubleshooting

### Backend won't start
- Check if port 8000 is already in use
- Verify all dependencies installed: `npm install`
- Check `.env` file exists

### Frontend won't start
- Check if port 3000 is already in use
- Verify all dependencies installed: `npm install`
- Clear browser cache

### Analysis fails
- Ensure FIT file has power data
- Check that the ride has moving segments (speed > 0)
- Verify FIT file is not corrupted

### Weather data not loading
- Check OpenWeather API key in `.env`
- Check internet connection
- App will use default values if API fails

## Expected CDA Values

Use these as a reference:
- **0.20-0.25 m²**: Pro time trial position
- **0.25-0.30 m²**: Good aero position
- **0.30-0.35 m²**: Standard road position
- **0.35-0.45 m²**: Upright position

If your values are way outside this range, check:
- Power meter calibration
- Rider/bike weight settings
- Road surface selection
- Wind conditions

## Next Steps

- Try different rides to compare CDA
- Experiment with position changes
- Compare before/after equipment changes
- Use for time trial optimization

## Support

Check the main README.md for detailed documentation and architecture information.
