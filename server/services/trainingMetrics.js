/**
 * Training Metrics Calculator
 *
 * Calculates advanced cycling training metrics including:
 * - Normalized Power (NP)
 * - Intensity Factor (IF)
 * - Training Stress Score (TSS)
 * - Variability Index (VI)
 * - Work (kilojoules)
 * - Watts per kilogram
 */

module.exports = {
  calculateTrainingMetrics
};

/**
 * Calculate all training metrics for a ride
 * @param {Array} records - Array of record data with power and timestamps
 * @param {Object} userParams - User parameters including rider/bike weight and optional FTP
 * @param {Object} summary - Summary data including avgPower and duration
 * @returns {Object} Training metrics
 */
function calculateTrainingMetrics(records, userParams, summary) {
  // Calculate Normalized Power (NP)
  const normalizedPower = calculateNormalizedPower(records);

  // Calculate Work (kJ)
  const work = calculateWork(records);

  // Calculate Watts/kg
  const totalWeight = userParams.riderWeight + userParams.bikeWeight;
  const wattsPerKg = summary.avgPower / totalWeight;

  // If FTP is provided, calculate IF, TSS, and VI
  let intensityFactor = null;
  let trainingStressScore = null;
  let variabilityIndex = null;

  if (userParams.ftp && userParams.ftp > 0) {
    // Intensity Factor (IF) = NP / FTP
    intensityFactor = normalizedPower / userParams.ftp;

    // Training Stress Score (TSS) = (duration_in_seconds * NP * IF) / (FTP * 36) * 100
    const durationHours = summary.duration / 3600; // Convert seconds to hours
    trainingStressScore = (durationHours * normalizedPower * intensityFactor) / (userParams.ftp * 0.36) * 100;
  }

  // Variability Index (VI) = NP / Average Power
  if (summary.avgPower > 0) {
    variabilityIndex = normalizedPower / summary.avgPower;
  }

  return {
    normalizedPower: normalizedPower,
    intensityFactor: intensityFactor,
    trainingStressScore: trainingStressScore,
    variabilityIndex: variabilityIndex,
    work: work,
    wattsPerKg: wattsPerKg
  };
}

/**
 * Calculate Normalized Power (NP)
 * NP is calculated as the fourth root of the average of the 30-second rolling average power raised to the 4th power
 * @param {Array} records - Array of records with power values
 * @returns {number} Normalized Power in watts
 */
function calculateNormalizedPower(records) {
  if (!records || records.length === 0) {
    return 0;
  }

  // Step 1: Calculate 30-second rolling averages
  const rollingAverages = calculate30SecondRollingAverage(records);

  if (rollingAverages.length === 0) {
    return 0;
  }

  // Step 2: Raise each 30-second average to the 4th power
  const powersToFourth = rollingAverages.map(avg => Math.pow(avg, 4));

  // Step 3: Calculate the average of these values
  const avgPowerToFourth = powersToFourth.reduce((sum, val) => sum + val, 0) / powersToFourth.length;

  // Step 4: Take the 4th root
  const normalizedPower = Math.pow(avgPowerToFourth, 0.25);

  return normalizedPower;
}

/**
 * Calculate 30-second rolling average power
 * @param {Array} records - Array of records with power and timestamp
 * @returns {Array} Array of 30-second rolling averages
 */
function calculate30SecondRollingAverage(records) {
  const rollingAverages = [];
  const windowSize = 30000; // 30 seconds in milliseconds

  for (let i = 0; i < records.length; i++) {
    const currentTime = new Date(records[i].timestamp).getTime();
    const windowStart = currentTime - windowSize;

    // Collect all records within the 30-second window
    const windowRecords = [];
    for (let j = i; j >= 0; j--) {
      const recordTime = new Date(records[j].timestamp).getTime();
      if (recordTime >= windowStart) {
        windowRecords.push(records[j].power);
      } else {
        break; // No need to check further back
      }
    }

    // Calculate average power for this window
    if (windowRecords.length > 0) {
      const avgPower = windowRecords.reduce((sum, p) => sum + (p || 0), 0) / windowRecords.length;
      rollingAverages.push(avgPower);
    }
  }

  return rollingAverages;
}

/**
 * Calculate total work in kilojoules
 * Work = sum of (power × time) for all intervals
 * @param {Array} records - Array of records with power and timestamp
 * @returns {number} Work in kilojoules (kJ)
 */
function calculateWork(records) {
  if (!records || records.length < 2) {
    return 0;
  }

  let totalWork = 0; // in joules

  for (let i = 1; i < records.length; i++) {
    const power = records[i].power || 0; // watts
    const duration = (new Date(records[i].timestamp) - new Date(records[i - 1].timestamp)) / 1000; // seconds

    // Work = Power × Time (joules)
    totalWork += power * duration;
  }

  // Convert joules to kilojoules
  return totalWork / 1000;
}
