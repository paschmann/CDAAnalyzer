var express = require('express');
var cors = require('cors');
var bodyParser = require('body-parser');
var path = require('path');

require('dotenv').config();

var routes = require('./routes/index');

var app = express();
app.use(cors());

// Body parser for JSON
app.use(bodyParser.json({
  limit: '50mb'
}));
app.use(bodyParser.urlencoded({
  limit: '50mb',
  extended: true
}));

// API routes
app.use('/api/v1/', routes);

// Error handling
if (process.env.NODE_ENV !== 'dev') {
  app.use(function (err, req, res, next) {
    res.status(err.code || 500)
      .json({
        status: 'error',
        message: err
      });
  });
} else {
  app.use(function (err, req, res, next) {
    res.status(err.status || 500)
      .json({
        status: 'error',
        message: err.message
      });
  });
}

console.log("CDA Analyzer Backend");
console.log("Environment: " + process.env.NODE_ENV);
console.log("Port: " + process.env.API_PORT);

const server = require('http').createServer(app);
server.listen(process.env.API_PORT);
module.exports = server;
