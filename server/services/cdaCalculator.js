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

function calculateCDA(records, userParams, environmentalParams) {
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
    const avgTemp = interval[0].temperature || environmentalParams.temperature;

    // Convert speed to m/s
    const speedMs = avgSpeed / 3.6;

    if (speedMs < 1 || avgPower < 10) {
      // Skip very low speeds or powers
      return;
    }

    // Calculate air density
    const rho = calculateAirDensity(
      avgTemp,
      environmentalParams.pressure,
      environmentalParams.humidity
    );

    // Get CRR based on road surface
    const crr = userParams.crr || getCRR(userParams.roadSurface);

    // Total mass (rider + bike)
    const mass = userParams.riderWeight + userParams.bikeWeight;

    // Calculate wind resistance component
    const windSpeedMs = (environmentalParams.windSpeed || 0) / 3.6;
    const windYaw = environmentalParams.windDirection || 0;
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
      const intervalTime = new Date(interval[0].timestamp).getTime();
      const elapsedSeconds = (intervalTime - activityStartTime) / 1000;

      cdaPerInterval.push({
        timestamp: interval[0].timestamp,
        time: elapsedSeconds, // elapsed time in seconds
        cda: cda,
        speed: avgSpeed,
        power: avgPower,
        altitude: average(elevation),
        grade: avgGrade,
        lat: interval[0].lat,
        lon: interval[0].lon,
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
