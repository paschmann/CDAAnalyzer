/**
 * CDA (Coefficient of Drag Area) Calculator
 *
 * This module calculates CDA based on power, speed, elevation, and environmental factors.
 *
 * Power equation for cycling:
 * P_total = P_aero + P_rolling + P_gravity + P_acceleration
 *
 * Where:
 * - P_aero = 0.5 * rho * CDA * (v + v_wind)^3
 * - P_rolling = CRR * m * g * v * cos(slope)
 * - P_gravity = m * g * v * sin(slope)
 * - P_acceleration = m * v * a (usually negligible for steady segments)
 */

const GRAVITY = 9.8067; // m/s^2
const AIR_GAS_CONSTANT = 287.05; // J/(kg·K)

module.exports = {
  calculateCDA
};

function calculateCDA(records, userParams, weatherDataPoints = []) {
  // Group records into 15-second intervals
  const intervals = groupRecordsByInterval(records, 15000); // 15 seconds in milliseconds

  const cdaPerInterval = [];
  let totalCDA = 0;
  let validIntervals = 0;

  // Store the start time of the activity for calculating elapsed time
  const activityStartTime = records.length > 0 ? new Date(records[0].timestamp).getTime() : 0;

  intervals.forEach((interval) => {
    if (interval.length < 3) {
      // Skip intervals with too few data points (reduced from 5 to 3 for 15-second intervals)
      return;
    }

    // Calculate average values for the interval
    const avgSpeed = average(interval.map(r => r.speed)); // km/h
    const avgPower = average(interval.map(r => r.power)); // watts
    const elevation = interval.map(r => r.altitude);
    const avgGrade = calculateGrade(elevation, interval);

    // Calculate rider heading (direction of travel) using GPS coordinates
    const heading = calculateHeading(interval);

    // Convert speed to m/s
    const speedMs = avgSpeed / 3.6;

    if (speedMs < 1 || avgPower < 10) {
      // Skip very low speeds or powers
      return;
    }

    // Get weather data for this interval
    const intervalTime = new Date(interval[0].timestamp);
    const environmentalParams = getWeatherForInterval(intervalTime, interval[0].lat, interval[0].lon, weatherDataPoints);

    // Calculate air density
    const rho = calculateAirDensity(
      environmentalParams.temperature,
      environmentalParams.pressure,
      environmentalParams.humidity
    );

    // Get CRR based on road surface
    const crr = userParams.crr || getCRR(userParams.roadSurface);

    // Total mass (rider + bike)
    const mass = userParams.riderWeight + userParams.bikeWeight;

    // Calculate wind resistance component using rider heading and wind direction
    const windSpeedMs = (environmentalParams.windSpeed || 0) / 3.6;
    const windDirection = environmentalParams.windDirection || 0;
    // Calculate wind yaw angle relative to rider's heading
    const windYaw = calculateWindYaw(heading, windDirection);
    const apparentWindSpeed = calculateApparentWindSpeed(
      speedMs,
      windSpeedMs,
      windYaw
    );

    // Account for drivetrain losses (user-configurable, typically 2-3% for a well-maintained chain drive)
    // Power at the wheel = measured power × (1 - loss%)
    const drivetrainLossPercent = userParams.drivetrainLoss || 3; // default 3%
    const drivetrainEfficiency = 1 - (drivetrainLossPercent / 100);
    const powerAtWheel = avgPower * drivetrainEfficiency;

    // Calculate power components
    const P_rolling = crr * mass * GRAVITY * speedMs * Math.cos(Math.atan(avgGrade / 100));
    const P_gravity = mass * GRAVITY * speedMs * Math.sin(Math.atan(avgGrade / 100));

    // Remaining power is aerodynamic
    const P_aero = powerAtWheel - P_rolling - P_gravity;

    // Calculate CDA from aerodynamic power
    // P_aero = 0.5 * rho * CDA * v_apparent^3
    // CDA = (2 * P_aero) / (rho * v_apparent^3)

    let cda;
    if (P_aero > 0 && apparentWindSpeed > 0) {
      cda = (2 * P_aero) / (rho * Math.pow(apparentWindSpeed, 3));
    } else {
      cda = null;
    }

    // Filter unrealistic CDA values (typical range: 0.15 - 0.45)
    if (cda !== null && cda > 0.1 && cda < 0.6) {
      totalCDA += cda;
      validIntervals++;

      // Calculate elapsed time in seconds from start of activity
      const intervalTimeMs = new Date(interval[0].timestamp).getTime();
      const elapsedSeconds = (intervalTimeMs - activityStartTime) / 1000;

      cdaPerInterval.push({
        timestamp: interval[0].timestamp,
        time: elapsedSeconds, // elapsed time in seconds
        cda: cda,
        speed: avgSpeed,
        power: avgPower,
        altitude: average(elevation),
        grade: avgGrade,
        heading: heading, // direction of travel in degrees
        lat: interval[0].lat,
        lon: interval[0].lon,
        // Include interval-specific environmental data
        temperature: environmentalParams.temperature,
        windSpeed: environmentalParams.windSpeed,
        windDirection: environmentalParams.windDirection,
        humidity: environmentalParams.humidity,
        pressure: environmentalParams.pressure,
        airDensity: rho,
        P_aero: P_aero,
        P_rolling: P_rolling,
        P_gravity: P_gravity
      });
    }
  });

  const avgCDA = validIntervals > 0 ? totalCDA / validIntervals : 0;

  // Calculate overall averages
  const allSpeeds = cdaPerInterval.map(i => i.speed);
  const allPowers = cdaPerInterval.map(i => i.power);

  return {
    intervals: cdaPerInterval,
    avgCDA: avgCDA,
    avgSpeed: average(allSpeeds),
    avgPower: average(allPowers),
    validIntervals: validIntervals
  };
}

function groupRecordsByInterval(records, intervalMs) {
  const intervals = [];
  let currentInterval = [];
  let currentIntervalKey = null;

  records.forEach(record => {
    const recordTime = new Date(record.timestamp);
    const intervalKey = Math.floor(recordTime.getTime() / intervalMs);

    if (currentIntervalKey === null) {
      currentIntervalKey = intervalKey;
    }

    if (intervalKey === currentIntervalKey) {
      currentInterval.push(record);
    } else {
      if (currentInterval.length > 0) {
        intervals.push(currentInterval);
      }
      currentInterval = [record];
      currentIntervalKey = intervalKey;
    }
  });

  // Add the last interval
  if (currentInterval.length > 0) {
    intervals.push(currentInterval);
  }

  return intervals;
}

function calculateGrade(elevations, interval) {
  if (elevations.length < 2) return 0;

  const firstElevation = elevations[0];
  const lastElevation = elevations[elevations.length - 1];
  const elevationChange = lastElevation - firstElevation;

  // Estimate horizontal distance from speed and time
  const duration = (new Date(interval[interval.length - 1].timestamp) -
                    new Date(interval[0].timestamp)) / 1000; // seconds
  const avgSpeed = average(interval.map(r => r.speed)) / 3.6; // m/s
  const distance = avgSpeed * duration;

  if (distance < 1) return 0;

  // Grade as percentage
  return (elevationChange / distance) * 100;
}

function calculateAirDensity(temperature, pressure, humidity) {
  // Temperature in Celsius, convert to Kelvin
  const tempK = temperature + 273.15;

  // Pressure in hPa, convert to Pa
  const pressurePa = pressure * 100;

  // Calculate saturation vapor pressure (Magnus formula)
  const es = 6.1078 * Math.exp((17.27 * temperature) / (temperature + 237.3)) * 100; // Pa

  // Calculate actual vapor pressure
  const e = (humidity / 100) * es;

  // Calculate dry air pressure
  const pd = pressurePa - e;

  // Calculate air density using ideal gas law
  // rho = (pd / (R_d * T)) + (e / (R_v * T))
  const R_d = 287.05; // Specific gas constant for dry air
  const R_v = 461.495; // Specific gas constant for water vapor

  const rho = (pd / (R_d * tempK)) + (e / (R_v * tempK));

  return rho;
}

function calculateApparentWindSpeed(bikeSpeed, windSpeed, windYaw) {
  // Wind yaw angle in degrees (0 = headwind, 180 = tailwind, 90 = crosswind)
  const yawRad = (windYaw * Math.PI) / 180;

  // Calculate apparent wind components
  const headwindComponent = windSpeed * Math.cos(yawRad);
  const crosswindComponent = windSpeed * Math.sin(yawRad);

  // Apparent wind speed (bike speed + headwind component)
  const apparentWind = bikeSpeed + headwindComponent;

  // For simplicity, using headwind component
  // More complex models would account for yaw effects on CDA
  return apparentWind;
}

function getCRR(roadSurface) {
  const crrMap = {
    'asphalt': 0.004,
    'concrete': 0.005,
    'gravel': 0.008,
    'dirt': 0.010,
    'smooth_asphalt': 0.003,
    'rough_asphalt': 0.006
  };

  return crrMap[roadSurface] || 0.004;
}

function average(arr) {
  if (arr.length === 0) return 0;
  return arr.reduce((sum, val) => sum + val, 0) / arr.length;
}

/**
 * Calculate rider heading (direction of travel) from GPS coordinates
 * @param {Array} interval - Array of records in the interval
 * @returns {number} Heading in degrees (0-360, where 0=North, 90=East, 180=South, 270=West)
 */
function calculateHeading(interval) {
  if (interval.length < 2) {
    return 0; // Default to North if insufficient data
  }

  // Use first and last point in interval to calculate bearing
  const start = interval[0];
  const end = interval[interval.length - 1];

  // Convert lat/lon to radians
  const lat1 = (start.lat * Math.PI) / 180;
  const lat2 = (end.lat * Math.PI) / 180;
  const lon1 = (start.lon * Math.PI) / 180;
  const lon2 = (end.lon * Math.PI) / 180;

  const dLon = lon2 - lon1;

  // Calculate bearing using forward azimuth formula
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) -
            Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);

  let bearing = Math.atan2(y, x);

  // Convert from radians to degrees
  bearing = (bearing * 180) / Math.PI;

  // Normalize to 0-360
  bearing = (bearing + 360) % 360;

  return bearing;
}

/**
 * Calculate wind yaw angle relative to rider's heading
 * @param {number} riderHeading - Rider's heading in degrees (0-360)
 * @param {number} windDirection - Wind direction in degrees (0-360, direction wind is coming FROM)
 * @returns {number} Yaw angle in degrees (0=headwind, 180=tailwind, 90/-90=crosswind)
 */
function calculateWindYaw(riderHeading, windDirection) {
  // Wind direction is where wind is coming FROM
  // Rider heading is where rider is going TO
  // Yaw angle is the difference: 0=headwind, 180=tailwind

  let yaw = windDirection - riderHeading;

  // Normalize to -180 to +180 range
  while (yaw > 180) yaw -= 360;
  while (yaw < -180) yaw += 360;

  return yaw;
}

/**
 * Get weather data for a specific interval
 * @param {Date} intervalTime - Timestamp of the interval
 * @param {number} lat - Latitude of the interval
 * @param {number} lon - Longitude of the interval
 * @param {Array} weatherDataPoints - Array of weather data points with timestamps
 * @returns {Object} Environmental parameters for this interval
 */
function getWeatherForInterval(intervalTime, lat, lon, weatherDataPoints) {
  // If no weather data points, return defaults
  if (!weatherDataPoints || weatherDataPoints.length === 0) {
    return {
      temperature: 20,
      pressure: 1013.25,
      humidity: 50,
      windSpeed: 10,
      windDirection: 0
    };
  }

  // Find the closest weather data point by time
  const intervalMs = intervalTime.getTime();
  let closestPoint = weatherDataPoints[0];
  let minDiff = Math.abs(new Date(weatherDataPoints[0].timestamp).getTime() - intervalMs);

  for (const point of weatherDataPoints) {
    const pointMs = new Date(point.timestamp).getTime();
    const diff = Math.abs(pointMs - intervalMs);
    if (diff < minDiff) {
      minDiff = diff;
      closestPoint = point;
    }
  }

  return {
    temperature: closestPoint.temperature || 20,
    pressure: closestPoint.pressure || 1013.25,
    humidity: closestPoint.humidity || 50,
    windSpeed: closestPoint.windSpeed || 0,
    windDirection: closestPoint.windDirection || 0
  };
}
