var axios = require('axios');

module.exports = {
  getHistoricalWeather,
  getWeatherForRide
};

/**
 * Get historical weather data from OpenWeatherMap API
 * Note: For historical data, OpenWeatherMap requires a paid subscription.
 * For this implementation, we'll use current weather as a fallback.
 * For production, you would want to use a service that provides historical data.
 */
async function getHistoricalWeather(lat, lon, timestamp) {
  try {
    const apiKey = process.env.OPENWEATHER_API_KEY;

    if (!apiKey || apiKey === 'your_api_key_here') {
      console.warn('⚠️  OpenWeatherMap API key not configured!');
      console.warn('   Using default weather values (estimated wind based on location)');
      console.warn('   To fix: Get API key from https://openweathermap.org/api');
      console.warn('   and update .env file');
      return getDefaultWeather(lat, lon);
    }

    // Try to get historical weather data for any timestamp
    const rideDate = new Date(timestamp);
    const unixTime = Math.floor(rideDate.getTime() / 1000);

    try {
      const response = await axios.get(
        `https://api.openweathermap.org/data/3.0/onecall/timemachine`,
        {
          params: {
            lat: lat,
            lon: lon,
            dt: unixTime,
            appid: apiKey,
            units: 'metric'
          },
          timeout: 5000
        }
      );

      if (response.data && response.data.data && response.data.data[0]) {
        const weather = response.data.data[0];
        return {
          temperature: weather.temp,
          pressure: weather.pressure,
          humidity: weather.humidity,
          windSpeed: weather.wind_speed * 3.6, // Convert m/s to km/h
          windDirection: weather.wind_deg
        };
      }
    } catch (histError) {
      console.warn('Historical weather API failed:', histError.message);
      if (histError.response?.status === 401) {
        console.warn('⚠️  Invalid API key - check your OpenWeatherMap configuration');
      } else if (histError.response?.status === 429) {
        console.warn('⚠️  API rate limit exceeded - consider reducing query frequency');
      }
      console.warn('Using default weather as fallback...');
      return getDefaultWeather(lat, lon);
    }

    // Fallback to current weather
    const response = await axios.get(
      'https://api.openweathermap.org/data/2.5/weather',
      {
        params: {
          lat: lat,
          lon: lon,
          appid: apiKey,
          units: 'metric'
        },
        timeout: 5000
      }
    );

    if (response.data) {
      return {
        temperature: response.data.main.temp,
        pressure: response.data.main.pressure,
        humidity: response.data.main.humidity,
        windSpeed: response.data.wind.speed * 3.6, // Convert m/s to km/h
        windDirection: response.data.wind.deg || 0
      };
    }

    return getDefaultWeather(lat, lon);

  } catch (error) {
    console.error('Error fetching weather data:', error.message);
    if (error.response?.status === 401) {
      console.error('⚠️  Authentication failed - invalid API key');
      console.error('   Get a free key at: https://openweathermap.org/api');
    }
    return getDefaultWeather(lat, lon);
  }
}

/**
 * Get weather data for multiple points throughout the ride
 * @param {Array} records - All ride records with timestamps and GPS coordinates
 * @param {number} intervalMinutes - Interval in minutes for weather queries (default 15)
 * @returns {Promise<Array>} Array of weather data points with timestamps
 */
async function getWeatherForRide(records, intervalMinutes = 15) {
  if (!records || records.length === 0) {
    return [];
  }

  const apiKey = process.env.OPENWEATHER_API_KEY;

  if (!apiKey || apiKey === 'your_api_key_here' || apiKey === 'ea5514cdb0136ec876aa10b58d717151') {
    console.warn('⚠️  OpenWeatherMap API key not configured - using defaults for all intervals');
    // Return single default weather point
    const midpoint = Math.floor(records.length / 2);
    const defaultWeather = getDefaultWeather(records[midpoint].lat, records[midpoint].lon);
    return [{
      timestamp: records[0].timestamp,
      ...defaultWeather,
      isDefault: true
    }];
  }

  const weatherPoints = [];
  const intervalMs = intervalMinutes * 60 * 1000; // Convert to milliseconds
  const startTime = new Date(records[0].timestamp).getTime();
  const endTime = new Date(records[records.length - 1].timestamp).getTime();
  const duration = endTime - startTime;

  console.log(`Fetching weather data for ride (${Math.floor(duration / 60000)} minutes)...`);

  // Create sample points every intervalMinutes throughout the ride
  const samplePoints = [];
  for (let time = startTime; time <= endTime; time += intervalMs) {
    // Find the record closest to this time
    const targetTime = time;
    let closestRecord = records[0];
    let minDiff = Math.abs(new Date(records[0].timestamp).getTime() - targetTime);

    for (const record of records) {
      const recordTime = new Date(record.timestamp).getTime();
      const diff = Math.abs(recordTime - targetTime);
      if (diff < minDiff) {
        minDiff = diff;
        closestRecord = record;
      }
      if (recordTime > targetTime) break; // Stop searching once we've passed the target
    }

    samplePoints.push({
      timestamp: new Date(time),
      lat: closestRecord.lat,
      lon: closestRecord.lon
    });
  }

  console.log(`Querying weather for ${samplePoints.length} points...`);

  // Fetch weather for each sample point
  for (const point of samplePoints) {
    try {
      const weather = await getHistoricalWeather(point.lat, point.lon, point.timestamp);
      weatherPoints.push({
        timestamp: point.timestamp,
        lat: point.lat,
        lon: point.lon,
        ...weather,
        isDefault: false
      });

      // Add small delay between API calls to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 100));
    } catch (error) {
      console.warn(`Failed to fetch weather for ${point.timestamp}:`, error.message);
      // Use default for this point
      weatherPoints.push({
        timestamp: point.timestamp,
        lat: point.lat,
        lon: point.lon,
        ...getDefaultWeather(point.lat, point.lon),
        isDefault: true
      });
    }
  }

  console.log(`✓ Fetched weather data for ${weatherPoints.length} intervals`);
  return weatherPoints;
}

function getDefaultWeather(lat, lon) {
  // Return reasonable default values if weather API fails
  // Estimate wind based on latitude (very rough approximation)
  let estimatedWind = 10; // Default 10 km/h

  if (lat !== undefined) {
    // Higher latitudes tend to have more wind
    // This is a very rough estimate
    const absLat = Math.abs(lat);
    if (absLat > 50) {
      estimatedWind = 20; // Higher latitudes
    } else if (absLat > 30) {
      estimatedWind = 15; // Mid latitudes
    } else {
      estimatedWind = 10; // Lower latitudes
    }
  }

  console.log(`⚠️  Using estimated wind: ${estimatedWind} km/h (weather API unavailable)`);
  console.log('   For accurate CDA analysis, configure OpenWeatherMap API key');
  console.log('   or manually enter wind conditions in the upload form');

  return {
    temperature: 20, // Celsius - neutral temperature
    pressure: 1013.25, // hPa - sea level standard
    humidity: 50, // % - average humidity
    windSpeed: estimatedWind, // km/h - latitude-based estimate
    windDirection: 0 // degrees - assume headwind (worst case for CDA)
  };
}
