var multer = require('multer');
var FitParser = require('fit-file-parser').default;
var weatherService = require('./weatherService');
var cdaCalculator = require('./cdaCalculator');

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

    // Get weather data if requested or if not provided by user
    let weatherData = null;
    let weatherDataPoints = [];

    if (userParams.useWeatherAPI) {
      console.log('Fetching weather data for entire ride (every 15 minutes)...');
      weatherDataPoints = await weatherService.getWeatherForRide(processedRecords, 15);

      // Use the first weather point for overall environmental params
      if (weatherDataPoints.length > 0) {
        weatherData = weatherDataPoints[0];
      }
    } else if (!userParams.temperature || !userParams.windSpeed || !userParams.pressure || !userParams.humidity) {
      const midpoint = Math.floor(processedRecords.length / 2);
      const midRecord = processedRecords[midpoint];

      console.log('Fetching single weather data point...');
      weatherData = await weatherService.getHistoricalWeather(
        midRecord.lat,
        midRecord.lon,
        midRecord.timestamp
      );
    }

    // Merge weather data with user inputs (user inputs take precedence)
    const environmentalParams = {
      temperature: userParams.temperature || weatherData?.temperature || 20,
      windSpeed: userParams.windSpeed || weatherData?.windSpeed || 0,
      windDirection: userParams.windDirection || weatherData?.windDirection || 0,
      humidity: userParams.humidity || weatherData?.humidity || 50,
      pressure: userParams.pressure || weatherData?.pressure || 1013.25
    };

    console.log('Environmental parameters:', environmentalParams);

    // Calculate CDA for each minute of moving time
    console.log('Calculating CDA...');
    const cdaResults = cdaCalculator.calculateCDA(
      processedRecords,
      userParams,
      environmentalParams
    );

    console.log('Analysis complete');

    // Return results
    res.status(200).json({
      status: 'success',
      data: {
        records: processedRecords,
        cdaResults: cdaResults,
        weatherData: weatherDataPoints.length > 0 ? weatherDataPoints : null,
        summary: {
          totalRecords: processedRecords.length,
          duration: (processedRecords.length > 0) ?
            (new Date(processedRecords[processedRecords.length - 1].timestamp) - new Date(processedRecords[0].timestamp)) / 1000 : 0,
          avgSpeed: cdaResults.avgSpeed,
          avgPower: cdaResults.avgPower,
          avgCDA: cdaResults.avgCDA,
          totalDistance: processedRecords[processedRecords.length - 1]?.distance || 0
        },
        parameters: {
          ...userParams,
          ...environmentalParams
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
      crr: null
    };

    // Use environmental parameters from request
    const environmentalParams = {
      temperature: parseFloat(parameters.temperature) || 20,
      windSpeed: parseFloat(parameters.windSpeed) || 0,
      windDirection: parseFloat(parameters.windDirection) || 0,
      humidity: parseFloat(parameters.humidity) || 50,
      pressure: parseFloat(parameters.pressure) || 1013.25
    };

    console.log('Recalculating CDA...');
    const cdaResults = cdaCalculator.calculateCDA(
      records,
      userParams,
      environmentalParams
    );

    console.log('Reanalysis complete');

    // Return results
    res.status(200).json({
      status: 'success',
      data: {
        cdaResults: cdaResults,
        summary: {
          totalRecords: records.length,
          duration: (records.length > 0) ?
            (new Date(records[records.length - 1].timestamp) - new Date(records[0].timestamp)) / 1000 : 0,
          avgSpeed: cdaResults.avgSpeed,
          avgPower: cdaResults.avgPower,
          avgCDA: cdaResults.avgCDA,
          totalDistance: records[records.length - 1]?.distance || 0
        },
        parameters: {
          ...userParams,
          ...environmentalParams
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
