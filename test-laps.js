const FitParser = require('./server/node_modules/fit-file-parser').default;
const fs = require('fs');

const fitParser = new FitParser();
const content = fs.readFileSync('./testFiles/Laps.fit');

fitParser.parse(content, (error, data) => {
  if (error) {
    console.error('Error:', error);
  } else {
    console.log('Top-level keys:', Object.keys(data));
    console.log('Sessions:', data.sessions ? data.sessions.length : 0);
    console.log('Laps:', data.laps ? data.laps.length : 0);
    console.log('Has activity:', !!data.activity);

    if (data.activity && data.activity.sessions) {
      console.log('\nActivity sessions:', data.activity.sessions.length);
      data.activity.sessions.forEach((s, i) => {
        console.log(`  Session ${i} has ${s.laps ? s.laps.length : 0} laps`);
      });
    }

    if (data.laps) {
      console.log('\nTop-level laps count:', data.laps.length);
    }
  }
});
