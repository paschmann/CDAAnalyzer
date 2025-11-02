var multer = require('multer');
var FitParser = require('fit-file-parser').default;
var weatherService = require('./weatherService');
var cdaCalculator = require('./cdaCalculator');
var trainingMetrics = require('./trainingMetrics');

// Configure multer for file upload
var storage = multer.memoryStorage();
var upload = multer({
  storage: storage,
  limits: { fileSize: 50 * 1024 * 1024 } // 50MB limit
});

module.exports = {
  uploadFitFile: upload.single('fitFile'),
  analyzeFitFile,
  reanalyze
};

/**
 * Calculate average environmental parameters from intervals
 * @param {Array} intervals - CDA calculation intervals with environmental data
 * @param {Array} weatherDataPoints - Weather data points
 * @returns {Object} Average environmental parameters
 */
function calculateAverageEnvironmentalParams(intervals, weatherDataPoints) {
  // If we have intervals with environmental data, calculate averages
  if (intervals && intervals.length > 0) {
    const temps = intervals.map(i => i.temperature).filter(t => t !== undefined);
    const winds = intervals.map(i => i.windSpeed).filter(w => w !== undefined);
    const windDirs = intervals.map(i => i.windDirection).filter(w => w !== undefined);
    const humidities = intervals.map(i => i.humidity).filter(h => h !== undefined);
    const pressures = intervals.map(i => i.pressure).filter(p => p !== undefined);

    return {
      temperature: temps.length > 0 ? temps.reduce((a, b) => a + b, 0) / temps.length : 20,
      windSpeed: winds.length > 0 ? winds.reduce((a, b) => a + b, 0) / winds.length : 0,
      windDirection: windDirs.length > 0 ? windDirs.reduce((a, b) => a + b, 0) / windDirs.length : 0,
      humidity: humidities.length > 0 ? humidities.reduce((a, b) => a + b, 0) / humidities.length : 50,
      pressure: pressures.length > 0 ? pressures.reduce((a, b) => a + b, 0) / pressures.length : 1013.25
    };
  }

  // Fallback to first weather data point if available
  if (weatherDataPoints && weatherDataPoints.length > 0) {
    const first = weatherDataPoints[0];
    return {
      temperature: first.temperature || 20,
      windSpeed: first.windSpeed || 0,
      windDirection: first.windDirection || 0,
      humidity: first.humidity || 50,
      pressure: first.pressure || 1013.25
    };
  }

  // Default values
  return {
    temperature: 20,
    windSpeed: 0,
    windDirection: 0,
    humidity: 50,
    pressure: 1013.25
  };
}

async function analyzeFitFile(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({
        status: 'error',
        message: 'No FIT file uploaded'
      });
    }

    // Parse user inputs
    const userParams = {
      riderWeight: parseFloat(req.body.riderWeight) || 75, // kg
      bikeWeight: parseFloat(req.body.bikeWeight) || 8, // kg
      roadSurface: req.body.roadSurface || 'asphalt',
      drivetrainLoss: parseFloat(req.body.drivetrainLoss) || 3, // % loss, default 3%
      crr: parseFloat(req.body.crr) || null, // Will be calculated if not provided
      frontalArea: parseFloat(req.body.frontalArea) || null,
      ftp: parseFloat(req.body.ftp) || null, // Functional Threshold Power (optional)
      temperature: parseFloat(req.body.temperature) || null,
      windSpeed: parseFloat(req.body.windSpeed) || null,
      windDirection: parseFloat(req.body.windDirection) || null,
      humidity: parseFloat(req.body.humidity) || null,
      pressure: parseFloat(req.body.pressure) || null,
      useWeatherAPI: req.body.useWeatherAPI === 'true' || req.body.useWeatherAPI === true
    };

    console.log('Parsing FIT file...');
    const fitParser = new FitParser({
      force: true,
      speedUnit: 'km/h',
      lengthUnit: 'km',
      temperatureUnit: 'celsius',
      elapsedRecordField: true,
      mode: 'cascade',
    });

    // Parse FIT file
    const fitData = await new Promise((resolve, reject) => {
      fitParser.parse(req.file.buffer, (error, data) => {
        if (error) {
          reject(error);
        } else {
          resolve(data);
        }
      });
    });

    console.log('FIT file parsed successfully');
    console.log('FIT data structure:', Object.keys(fitData));

    // Extract laps from FIT file if available
    let laps = [];
    if (fitData.laps && fitData.laps.length > 0) {
      console.log(`Found ${fitData.laps.length} laps in FIT file`);
      laps = fitData.laps;
    } else if (fitData.activity && fitData.activity.sessions) {
      // Try to extract laps from sessions
      fitData.activity.sessions.forEach(session => {
        if (session.laps && session.laps.length > 0) {
          laps = laps.concat(session.laps);
        }
      });
      if (laps.length > 0) {
        console.log(`Found ${laps.length} laps in activity sessions`);
      }
    }

    // Extract records from FIT file - fit-file-parser uses 'activity' structure
    let records = [];

    if (fitData.activity && fitData.activity.sessions) {
      // Extract records from sessions
      fitData.activity.sessions.forEach(session => {
        if (session.laps) {
          session.laps.forEach(lap => {
            if (lap.records) {
              records = records.concat(lap.records);
            }
          });
        }
      });
    } else if (fitData.records) {
      // Fallback to direct records if available
      records = fitData.records;
    }

    console.log(`Found ${records.length} data records`);

    if (records.length === 0) {
      console.log('Available FIT data keys:', Object.keys(fitData));
      return res.status(400).json({
        status: 'error',
        message: 'No data records found in FIT file. Please ensure your FIT file contains activity data with GPS and power information.'
      });
    }

    // Debug: Check first record structure
    if (records.length > 0) {
      console.log('Sample record keys:', Object.keys(records[0]));
      console.log('Sample record:', JSON.stringify(records[0], null, 2));
    }

    // Process records - filter for moving time and valid data
    const processedRecords = records
      .filter(record => {
        const hasSpeed = record.speed !== undefined && record.speed > 0;
        const hasPower = record.power !== undefined && record.power > 0;
        const hasGPS = record.position_lat !== undefined && record.position_long !== undefined;

        return hasSpeed && hasPower && hasGPS;
      })
      .map(record => ({
        timestamp: record.timestamp,
        speed: record.speed, // km/h
        power: record.power, // watts
        // Altitude is parsed in km by fit-file-parser when lengthUnit='km', convert to meters
        altitude: (record.altitude || record.enhanced_altitude || 0) * 1000, // meters
        cadence: record.cadence || 0,
        heartRate: record.heart_rate || 0,
        temperature: record.temperature,
        lat: record.position_lat,
        lon: record.position_long,
        distance: record.distance || 0
      }));

    console.log(`Filtered to ${processedRecords.length} valid records from ${records.length} total records`);

    if (processedRecords.length < 10) {
      // Count what's missing
      const withSpeed = records.filter(r => r.speed > 0).length;
      const withPower = records.filter(r => r.power !== undefined && r.power > 0).length;
      const withGPS = records.filter(r => r.position_lat !== undefined && r.position_long !== undefined).length;

      console.log(`Records with speed: ${withSpeed}, power: ${withPower}, GPS: ${withGPS}`);

      return res.status(400).json({
        status: 'error',
        message: `Insufficient valid data points for analysis. Found ${processedRecords.length} records with speed, power, and GPS data. Need at least 10. Check that your FIT file includes power meter data.`
      });
    }

    // Get weather data for each interval if requested
    let weatherDataPoints = [];

    if (userParams.useWeatherAPI) {
      console.log('Fetching weather data for entire ride (every 1 minute for 15-second intervals)...');
      // Fetch weather every 1 minute to provide sufficient coverage for 15-second intervals
      weatherDataPoints = await weatherService.getWeatherForRide(processedRecords, 1);
    } else {
      // Use user-provided values for all intervals
      console.log('Using user-provided environmental parameters for all intervals');
      // Create a single weather point with user parameters that will be used for all intervals
      weatherDataPoints = [{
        timestamp: processedRecords[0].timestamp,
        temperature: userParams.temperature || 20,
        windSpeed: userParams.windSpeed || 0,
        windDirection: userParams.windDirection || 0,
        humidity: userParams.humidity || 50,
        pressure: userParams.pressure || 1013.25
      }];
    }

    // Calculate CDA for each interval with interval-specific weather
    console.log('Calculating CDA with per-interval weather data...');
    const cdaResults = cdaCalculator.calculateCDA(
      processedRecords,
      userParams,
      weatherDataPoints
    );

    console.log('Analysis complete');

    // Process laps - map them to interval indices
    let processedLaps = null;
    if (laps && laps.length > 0) {
      console.log('Processing lap data...');
      processedLaps = laps.map((lap, index) => {
        // Find the interval indices that correspond to this lap's timestamps
        const lapStartTime = lap.start_time || lap.timestamp;
        const lapEndTime = new Date(lapStartTime.getTime() + (lap.total_elapsed_time || lap.total_timer_time || 0) * 1000);

        // Find start and end interval indices based on timestamps
        let startIntervalIndex = null;
        let endIntervalIndex = null;

        for (let i = 0; i < cdaResults.intervals.length; i++) {
          const intervalTime = new Date(cdaResults.intervals[i].timestamp);

          if (startIntervalIndex === null && intervalTime >= lapStartTime) {
            startIntervalIndex = i;
          }

          if (intervalTime <= lapEndTime) {
            endIntervalIndex = i;
          }
        }

        return {
          lapNumber: index + 1,
          startTime: lapStartTime,
          endTime: lapEndTime,
          startIntervalIndex: startIntervalIndex,
          endIntervalIndex: endIntervalIndex,
          totalDistance: lap.total_distance || 0,
          avgSpeed: lap.avg_speed || lap.enhanced_avg_speed || 0,
          maxSpeed: lap.max_speed || lap.enhanced_max_speed || 0,
          avgPower: lap.avg_power || 0,
          maxPower: lap.max_power || 0,
          avgHeartRate: lap.avg_heart_rate || 0,
          maxHeartRate: lap.max_heart_rate || 0,
          avgCadence: lap.avg_cadence || 0,
          totalElapsedTime: lap.total_elapsed_time || lap.total_timer_time || 0,
          totalAscent: lap.total_ascent || 0,
          totalDescent: lap.total_descent || 0
        };
      });

      console.log(`Processed ${processedLaps.length} laps`);
    }

    // Calculate average environmental parameters from intervals for backward compatibility
    const avgEnvironmentalParams = calculateAverageEnvironmentalParams(cdaResults.intervals, weatherDataPoints);

    // Calculate training metrics (NP, IF, TSS, VI, Work, Watts/kg)
    const summary = {
      totalRecords: processedRecords.length,
      duration: (processedRecords.length > 0) ?
        (new Date(processedRecords[processedRecords.length - 1].timestamp) - new Date(processedRecords[0].timestamp)) / 1000 : 0,
      avgSpeed: cdaResults.avgSpeed,
      avgPower: cdaResults.avgPower,
      avgCDA: cdaResults.avgCDA,
      totalDistance: processedRecords[processedRecords.length - 1]?.distance || 0
    };

    const metrics = trainingMetrics.calculateTrainingMetrics(processedRecords, userParams, summary);

    // Return results
    res.status(200).json({
      status: 'success',
      data: {
        records: processedRecords,
        cdaResults: cdaResults,
        weatherData: weatherDataPoints.length > 0 ? weatherDataPoints : null,
        laps: processedLaps, // Include lap data if available
        summary: {
          ...summary,
          normalizedPower: metrics.normalizedPower,
          intensityFactor: metrics.intensityFactor,
          trainingStressScore: metrics.trainingStressScore,
          variabilityIndex: metrics.variabilityIndex,
          work: metrics.work,
          wattsPerKg: metrics.wattsPerKg
        },
        parameters: {
          riderWeight: userParams.riderWeight,
          bikeWeight: userParams.bikeWeight,
          roadSurface: userParams.roadSurface,
          drivetrainLoss: userParams.drivetrainLoss,
          crr: userParams.crr,
          ftp: userParams.ftp,
          useWeatherAPI: userParams.useWeatherAPI,
          // Include average environmental parameters for backward compatibility
          // (actual per-interval values are in cdaResults.intervals)
          temperature: avgEnvironmentalParams.temperature,
          windSpeed: avgEnvironmentalParams.windSpeed,
          windDirection: avgEnvironmentalParams.windDirection,
          humidity: avgEnvironmentalParams.humidity,
          pressure: avgEnvironmentalParams.pressure
        }
      }
    });

  } catch (error) {
    console.error('Error analyzing FIT file:', error);
    res.status(500).json({
      status: 'error',
      message: 'Error analyzing FIT file: ' + error.message
    });
  }
}

async function reanalyze(req, res, next) {
  try {
    const { records, parameters } = req.body;

    if (!records || !Array.isArray(records) || records.length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'No records provided for reanalysis'
      });
    }

    if (!parameters) {
      return res.status(400).json({
        status: 'error',
        message: 'No parameters provided for reanalysis'
      });
    }

    console.log('Reanalyzing with new parameters...');
    console.log('Records count:', records.length);
    console.log('New parameters:', parameters);

    // Build user params from request
    const userParams = {
      riderWeight: parseFloat(parameters.riderWeight) || 75,
      bikeWeight: parseFloat(parameters.bikeWeight) || 8,
      roadSurface: parameters.roadSurface || 'asphalt',
      drivetrainLoss: parseFloat(parameters.drivetrainLoss) || 3,
      ftp: parseFloat(parameters.ftp) || null,
      crr: null
    };

    // Create weather data points from user parameters
    // For reanalysis, use the provided environmental parameters for all intervals
    const weatherDataPoints = [{
      timestamp: records[0].timestamp,
      temperature: parseFloat(parameters.temperature) || 20,
      windSpeed: parseFloat(parameters.windSpeed) || 0,
      windDirection: parseFloat(parameters.windDirection) || 0,
      humidity: parseFloat(parameters.humidity) || 50,
      pressure: parseFloat(parameters.pressure) || 1013.25
    }];

    console.log('Recalculating CDA with updated parameters...');
    const cdaResults = cdaCalculator.calculateCDA(
      records,
      userParams,
      weatherDataPoints
    );

    console.log('Reanalysis complete');

    // Calculate average environmental parameters from intervals for backward compatibility
    const avgEnvironmentalParams = calculateAverageEnvironmentalParams(cdaResults.intervals, weatherDataPoints);

    // Calculate training metrics (NP, IF, TSS, VI, Work, Watts/kg)
    const summary = {
      totalRecords: records.length,
      duration: (records.length > 0) ?
        (new Date(records[records.length - 1].timestamp) - new Date(records[0].timestamp)) / 1000 : 0,
      avgSpeed: cdaResults.avgSpeed,
      avgPower: cdaResults.avgPower,
      avgCDA: cdaResults.avgCDA,
      totalDistance: records[records.length - 1]?.distance || 0
    };

    const metrics = trainingMetrics.calculateTrainingMetrics(records, userParams, summary);

    // Return results
    res.status(200).json({
      status: 'success',
      data: {
        cdaResults: cdaResults,
        summary: {
          ...summary,
          normalizedPower: metrics.normalizedPower,
          intensityFactor: metrics.intensityFactor,
          trainingStressScore: metrics.trainingStressScore,
          variabilityIndex: metrics.variabilityIndex,
          work: metrics.work,
          wattsPerKg: metrics.wattsPerKg
        },
        parameters: {
          riderWeight: userParams.riderWeight,
          bikeWeight: userParams.bikeWeight,
          roadSurface: userParams.roadSurface,
          drivetrainLoss: userParams.drivetrainLoss,
          crr: userParams.crr,
          ftp: userParams.ftp,
          // Include average environmental parameters for backward compatibility
          // (actual per-interval values are in cdaResults.intervals)
          temperature: avgEnvironmentalParams.temperature,
          windSpeed: avgEnvironmentalParams.windSpeed,
          windDirection: avgEnvironmentalParams.windDirection,
          humidity: avgEnvironmentalParams.humidity,
          pressure: avgEnvironmentalParams.pressure
        }
      }
    });

  } catch (error) {
    console.error('Error reanalyzing data:', error);
    res.status(500).json({
      status: 'error',
      message: 'Error reanalyzing data: ' + error.message
    });
  }
}
