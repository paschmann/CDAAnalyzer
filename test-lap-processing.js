const FitParser = require('./server/node_modules/fit-file-parser').default;
const fs = require('fs');

const fitParser = new FitParser({
  force: true,
  speedUnit: 'km/h',
  lengthUnit: 'km',
  temperatureUnit: 'celsius',
  elapsedRecordField: true,
  mode: 'cascade',
});

const content = fs.readFileSync('./testFiles/Laps.fit');

fitParser.parse(content, (error, data) => {
  if (error) {
    console.error('Error:', error);
  } else {
    console.log('=== FIT File Lap Data ===\n');

    if (data.laps && data.laps.length > 0) {
      console.log(`Found ${data.laps.length} laps at top level`);

      // Show first lap details
      const lap = data.laps[0];
      console.log('\nFirst lap structure:');
      console.log('Keys:', Object.keys(lap));
      console.log('\nFirst lap data:');
      console.log('  start_time:', lap.start_time || lap.timestamp);
      console.log('  total_elapsed_time:', lap.total_elapsed_time);
      console.log('  total_timer_time:', lap.total_timer_time);
      console.log('  total_distance:', lap.total_distance);
      console.log('  avg_speed:', lap.avg_speed);
      console.log('  enhanced_avg_speed:', lap.enhanced_avg_speed);
      console.log('  avg_power:', lap.avg_power);
      console.log('  max_power:', lap.max_power);
      console.log('  avg_heart_rate:', lap.avg_heart_rate);
      console.log('  avg_cadence:', lap.avg_cadence);
      console.log('  total_ascent:', lap.total_ascent);
      console.log('  total_descent:', lap.total_descent);
    }
  }
});
