var express = require('express');
var router = express.Router();
var fitAnalysis = require('../services/fitAnalysis');

router.post('/analyze', fitAnalysis.uploadFitFile, fitAnalysis.analyzeFitFile);
router.post('/reanalyze', fitAnalysis.reanalyze);

module.exports = router;
