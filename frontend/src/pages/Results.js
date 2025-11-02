import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Card,
  Row,
  Col,
  Statistic,
  Button,
  Descriptions,
  Typography,
  Form,
  InputNumber,
  Select,
  Space,
  message,
  Spin
} from 'antd';
import { ArrowLeftOutlined, EditOutlined, SaveOutlined, CloseOutlined } from '@ant-design/icons';
import axios from 'axios';
import {
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ComposedChart,
  Area,
  ReferenceArea
} from 'recharts';
import { MapContainer, TileLayer, Polyline, Marker, Popup, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

// Fix for default marker icon in react-leaflet
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: require('leaflet/dist/images/marker-icon-2x.png'),
  iconUrl: require('leaflet/dist/images/marker-icon.png'),
  shadowUrl: require('leaflet/dist/images/marker-shadow.png'),
});

// Create a custom red icon for the hover marker - using external image for reliability
const hoverIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-red.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

const { Title, Text } = Typography;

// Helper function to format seconds into MM:SS or HH:MM:SS
function formatTime(seconds) {
  const totalSeconds = Math.round(seconds);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${minutes}:${secs.toString().padStart(2, '0')}`;
}

// Wind direction icon component
function WindIcon({ direction, size = 24 }) {
  return (
    <div style={{ display: 'inline-block', transform: `rotate(${direction}deg)`, transition: 'transform 0.3s' }}>
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M12 2L12 22M12 2L8 6M12 2L16 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    </div>
  );
}

// Get direction label (works for both wind and heading)
function getDirectionLabel(degrees) {
  const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const index = Math.round(((degrees % 360) / 22.5)) % 16;
  return directions[index];
}

// Alias for backward compatibility
function getWindDirectionLabel(degrees) {
  return getDirectionLabel(degrees);
}

// Heading icon component (arrow pointing in direction of travel)
function HeadingIcon({ direction, size = 24 }) {
  return (
    <div style={{ display: 'inline-block', width: size, height: size, verticalAlign: 'middle' }}>
      <svg width={size} height={size} viewBox="0 0 24 24" style={{ transform: `rotate(${direction}deg)` }}>
        {/* Arrow pointing up (North) when direction = 0 */}
        <path
          d="M12 2 L12 18 M12 2 L8 6 M12 2 L16 6"
          stroke="#1890ff"
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Small circle at the tail */}
        <circle cx="12" cy="20" r="2" fill="#1890ff" />
      </svg>
    </div>
  );
}

// Component to fit map bounds to route
function FitBounds({ coordinates, selectedSegment, chartData }) {
  const map = useMap();

  useEffect(() => {
    if (coordinates && coordinates.length > 0) {
      // If a segment is selected, zoom to that segment
      if (selectedSegment && chartData) {
        const segmentCoords = chartData
          .slice(selectedSegment.start, selectedSegment.end + 1)
          .map(d => [d.lat, d.lon])
          .filter(coord => coord[0] && coord[1]);

        if (segmentCoords.length > 0) {
          const bounds = L.latLngBounds(segmentCoords);
          map.fitBounds(bounds, { padding: [50, 50] });
          return;
        }
      }

      // Otherwise fit to entire route
      const bounds = L.latLngBounds(coordinates);
      map.fitBounds(bounds, { padding: [50, 50] });
    }
  }, [coordinates, selectedSegment, chartData, map]);

  return null;
}

// Component to handle the hover marker on the map
function HoverMarker({ position }) {
  const map = useMap();

  useEffect(() => {
    if (position) {
      // Center map on position when hovering if it's outside the current view
      const bounds = map.getBounds();
      if (!bounds.contains(position)) {
        map.panTo(position, { animate: false });
      }
    }
  }, [position, map]);

  if (!position) {
    return null;
  }

  return (
    <Marker
      key={`${position[0]}-${position[1]}`}
      position={position}
      icon={hoverIcon}
      zIndexOffset={1000}
    >
      <Popup>Current position</Popup>
    </Marker>
  );
}

function Results({ analysisResults, setAnalysisResults }) {
  const navigate = useNavigate();
  const [hoverPosition, setHoverPosition] = useState(null);
  const [snapshotData, setSnapshotData] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editedParams, setEditedParams] = useState(null);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [form] = Form.useForm();

  // Segment selection state
  const [segmentSelection, setSegmentSelection] = useState({
    startIndex: null,
    endIndex: null,
    isSelecting: false
  });
  const [selectedSegment, setSelectedSegment] = useState(null);

  // Lap selection state
  const [selectedLap, setSelectedLap] = useState('entire'); // 'entire' or lap number

  useEffect(() => {
    if (!analysisResults) {
      navigate('/');
      return;
    }
    // Initialize edited params with current parameters
    if (!editedParams) {
      setEditedParams({
        riderWeight: analysisResults.parameters.riderWeight,
        bikeWeight: analysisResults.parameters.bikeWeight,
        roadSurface: analysisResults.parameters.roadSurface,
        drivetrainLoss: analysisResults.parameters.drivetrainLoss || 3,
        ftp: analysisResults.parameters.ftp,
        temperature: analysisResults.parameters.temperature,
        windSpeed: analysisResults.parameters.windSpeed,
        windDirection: analysisResults.parameters.windDirection,
        humidity: analysisResults.parameters.humidity,
        pressure: analysisResults.parameters.pressure
      });
      form.setFieldsValue({
        riderWeight: analysisResults.parameters.riderWeight,
        bikeWeight: analysisResults.parameters.bikeWeight,
        roadSurface: analysisResults.parameters.roadSurface,
        drivetrainLoss: analysisResults.parameters.drivetrainLoss || 3,
        ftp: analysisResults.parameters.ftp,
        temperature: analysisResults.parameters.temperature,
        windSpeed: analysisResults.parameters.windSpeed,
        windDirection: analysisResults.parameters.windDirection,
        humidity: analysisResults.parameters.humidity,
        pressure: analysisResults.parameters.pressure
      });
    }
  }, [analysisResults, navigate, editedParams, form]);

  if (!analysisResults) {
    return null;
  }

  const { summary, cdaResults, parameters, records, laps } = analysisResults;

  // Prepare route coordinates for map
  const routeCoordinates = records.map(r => [r.lat, r.lon]);

  // Helper function to calculate elevation gain from data
  const calculateElevationGain = (data) => {
    let gain = 0;
    for (let i = 1; i < data.length; i++) {
      const elevationChange = data[i].altitude - data[i - 1].altitude;
      if (elevationChange > 0) {
        gain += elevationChange;
      }
    }
    return gain;
  };

  // Helper function to calculate averages for a segment or entire ride
  const calculateDisplayAverages = (selectedSegment, chartData, summary) => {
    if (selectedSegment && chartData) {
      const { start, end } = selectedSegment;
      const segmentData = chartData.slice(start, end + 1);

      if (segmentData.length === 0) {
        return summary; // Fallback to summary if no data
      }

      return {
        avgCDA: segmentData.reduce((sum, d) => sum + d.cda, 0) / segmentData.length,
        avgSpeed: segmentData.reduce((sum, d) => sum + d.speed, 0) / segmentData.length,
        avgPower: segmentData.reduce((sum, d) => sum + d.power, 0) / segmentData.length,
        avgAltitude: segmentData.reduce((sum, d) => sum + d.altitude, 0) / segmentData.length,
        avgGrade: segmentData.reduce((sum, d) => sum + d.grade, 0) / segmentData.length,
        avgPAero: segmentData.reduce((sum, d) => sum + d.fullData.P_aero, 0) / segmentData.length,
        avgPRolling: segmentData.reduce((sum, d) => sum + d.fullData.P_rolling, 0) / segmentData.length,
        avgPGravity: segmentData.reduce((sum, d) => sum + d.fullData.P_gravity, 0) / segmentData.length,
        avgAirDensity: segmentData.reduce((sum, d) => sum + d.fullData.airDensity, 0) / segmentData.length,
        elevationGain: calculateElevationGain(segmentData),
      };
    }

    // No segment selected, return entire ride summary with calculated values
    return {
      avgCDA: summary.avgCDA,
      avgSpeed: summary.avgSpeed,
      avgPower: summary.avgPower,
      avgAltitude: chartData.reduce((sum, d) => sum + d.altitude, 0) / chartData.length,
      avgGrade: chartData.reduce((sum, d) => sum + d.grade, 0) / chartData.length,
      avgPAero: chartData.reduce((sum, d) => sum + d.fullData.P_aero, 0) / chartData.length,
      avgPRolling: chartData.reduce((sum, d) => sum + d.fullData.P_rolling, 0) / chartData.length,
      avgPGravity: chartData.reduce((sum, d) => sum + d.fullData.P_gravity, 0) / chartData.length,
      avgAirDensity: chartData.reduce((sum, d) => sum + d.fullData.airDensity, 0) / chartData.length,
      elevationGain: calculateElevationGain(chartData),
    };
  };

  // Prepare chart data - combine CDA intervals with elevation/speed/power
  const chartData = cdaResults.intervals.map((interval, index) => {
    return {
      time: Math.round(interval.time), // Use whole seconds only
      intervalIndex: index, // Keep index for reference
      cda: parseFloat(interval.cda.toFixed(4)),
      speed: parseFloat(interval.speed.toFixed(1)),
      power: parseInt(interval.power),
      altitude: parseFloat(interval.altitude.toFixed(0)),
      grade: parseFloat(interval.grade.toFixed(1)),
      lat: interval.lat,
      lon: interval.lon,
      // Store full interval data for snapshot
      fullData: interval
    };
  });

  // Calculate the actual time range for the chart (in seconds)
  const maxTime = Math.ceil(summary.duration); // Duration is already in seconds

  // Get display averages (either for selected segment or entire ride)
  const displayAverages = calculateDisplayAverages(selectedSegment, chartData, summary);

  // Custom chart mouse move handler
  const handleChartMouseMove = (state) => {
    if (state && state.activeTooltipIndex !== undefined) {
      const index = state.activeTooltipIndex;
      if (chartData[index] && chartData[index].lat && chartData[index].lon) {
        const position = [chartData[index].lat, chartData[index].lon];
        setHoverPosition(position);

        // Set snapshot data with full interval information
        setSnapshotData({
          time: chartData[index].time, // Use actual time in seconds
          ...chartData[index],
          timestamp: chartData[index].fullData.timestamp,
          airDensity: chartData[index].fullData.airDensity,
          P_aero: chartData[index].fullData.P_aero,
          P_rolling: chartData[index].fullData.P_rolling,
          P_gravity: chartData[index].fullData.P_gravity,
          // Interval-specific environmental data (now available per interval)
          temperature: chartData[index].fullData.temperature || parameters.temperature,
          pressure: chartData[index].fullData.pressure || parameters.pressure,
          humidity: chartData[index].fullData.humidity || parameters.humidity,
          windSpeed: chartData[index].fullData.windSpeed || parameters.windSpeed,
          windDirection: chartData[index].fullData.windDirection || parameters.windDirection,
          heading: chartData[index].fullData.heading || 0
        });
      }
    }
  };

  // Custom chart mouse leave handler
  const handleChartMouseLeave = () => {
    setHoverPosition(null);
    setSnapshotData(null);
  };

  // Handle segment selection on chart
  const handleChartMouseDown = (e) => {
    if (e && e.activeTooltipIndex !== undefined) {
      setSegmentSelection({
        startIndex: e.activeTooltipIndex,
        endIndex: e.activeTooltipIndex,
        isSelecting: true
      });
    }
  };

  const handleChartMouseMove2 = (e) => {
    if (segmentSelection.isSelecting && e && e.activeTooltipIndex !== undefined) {
      setSegmentSelection({
        ...segmentSelection,
        endIndex: e.activeTooltipIndex
      });
    }
  };

  const handleChartMouseUp = () => {
    if (segmentSelection.isSelecting) {
      const start = Math.min(segmentSelection.startIndex, segmentSelection.endIndex);
      const end = Math.max(segmentSelection.startIndex, segmentSelection.endIndex);

      if (start !== end) {
        setSelectedSegment({ start, end });
        calculateSegmentAverages(start, end);
      }

      setSegmentSelection({
        startIndex: null,
        endIndex: null,
        isSelecting: false
      });
    }
  };

  // Calculate averages for selected segment
  const calculateSegmentAverages = (startIdx, endIdx) => {
    const segmentData = chartData.slice(startIdx, endIdx + 1);

    if (segmentData.length === 0) return;

    const avgCda = segmentData.reduce((sum, d) => sum + d.cda, 0) / segmentData.length;
    const avgSpeed = segmentData.reduce((sum, d) => sum + d.speed, 0) / segmentData.length;
    const avgPower = segmentData.reduce((sum, d) => sum + d.power, 0) / segmentData.length;
    const avgAltitude = segmentData.reduce((sum, d) => sum + d.altitude, 0) / segmentData.length;
    const avgGrade = segmentData.reduce((sum, d) => sum + d.grade, 0) / segmentData.length;
    const avgPAero = segmentData.reduce((sum, d) => sum + d.fullData.P_aero, 0) / segmentData.length;
    const avgPRolling = segmentData.reduce((sum, d) => sum + d.fullData.P_rolling, 0) / segmentData.length;
    const avgPGravity = segmentData.reduce((sum, d) => sum + d.fullData.P_gravity, 0) / segmentData.length;
    const avgAirDensity = segmentData.reduce((sum, d) => sum + d.fullData.airDensity, 0) / segmentData.length;

    // Calculate average heading for segment
    const avgHeading = segmentData.reduce((sum, d) => sum + (d.fullData.heading || 0), 0) / segmentData.length;

    // Calculate average environmental conditions for segment
    const avgTemperature = segmentData.reduce((sum, d) => sum + (d.fullData.temperature || parameters.temperature), 0) / segmentData.length;
    const avgPressure = segmentData.reduce((sum, d) => sum + (d.fullData.pressure || parameters.pressure), 0) / segmentData.length;
    const avgHumidity = segmentData.reduce((sum, d) => sum + (d.fullData.humidity || parameters.humidity), 0) / segmentData.length;
    const avgWindSpeed = segmentData.reduce((sum, d) => sum + (d.fullData.windSpeed || parameters.windSpeed), 0) / segmentData.length;
    const avgWindDirection = segmentData.reduce((sum, d) => sum + (d.fullData.windDirection || parameters.windDirection), 0) / segmentData.length;

    // Set snapshot data to segment averages
    const startTime = segmentData[0]?.time || startIdx;
    const endTime = segmentData[segmentData.length - 1]?.time || endIdx;

    setSnapshotData({
      time: `${formatTime(startTime)}-${formatTime(endTime)}`,
      cda: avgCda,
      speed: avgSpeed,
      power: avgPower,
      altitude: avgAltitude,
      grade: avgGrade,
      P_aero: avgPAero,
      P_rolling: avgPRolling,
      P_gravity: avgPGravity,
      airDensity: avgAirDensity,
      heading: avgHeading,
      temperature: avgTemperature,
      pressure: avgPressure,
      humidity: avgHumidity,
      windSpeed: avgWindSpeed,
      windDirection: avgWindDirection,
      isSegment: true
    });
  };

  // Reset segment selection
  const resetSegmentZoom = () => {
    setSelectedSegment(null);
    setSelectedLap('entire');
    setSnapshotData(null);
    setSegmentSelection({
      startIndex: null,
      endIndex: null,
      isSelecting: false
    });
  };

  // Handle lap selection
  const handleLapChange = (value) => {
    setSelectedLap(value);

    if (value === 'entire') {
      // Reset to entire ride
      setSelectedSegment(null);
      setSnapshotData(null);
    } else {
      // Find the lap and set segment to lap boundaries
      const lapNumber = parseInt(value);
      const lap = laps?.find(l => l.lapNumber === lapNumber);

      if (lap && lap.startIntervalIndex !== null && lap.endIntervalIndex !== null) {
        const start = lap.startIntervalIndex;
        const end = lap.endIntervalIndex;

        setSelectedSegment({ start, end });
        calculateSegmentAverages(start, end);
      }
    }
  };

  // Handle parameter changes
  const handleParamChange = (changedValues) => {
    const newParams = { ...editedParams, ...changedValues };
    setEditedParams(newParams);

    // Check if parameters have changed from original
    const changed =
      newParams.riderWeight !== parameters.riderWeight ||
      newParams.bikeWeight !== parameters.bikeWeight ||
      newParams.roadSurface !== parameters.roadSurface ||
      newParams.drivetrainLoss !== (parameters.drivetrainLoss || 3) ||
      newParams.ftp !== parameters.ftp ||
      newParams.temperature !== parameters.temperature ||
      newParams.windSpeed !== parameters.windSpeed ||
      newParams.windDirection !== parameters.windDirection ||
      newParams.humidity !== parameters.humidity ||
      newParams.pressure !== parameters.pressure;

    setHasChanges(changed);
  };

  // Handle recalculation
  const handleRecalculate = async () => {
    setIsRecalculating(true);
    try {
      // Send request to reanalyze with new parameters
      const response = await axios.post('http://localhost:8000/api/v1/reanalyze', {
        records: analysisResults.records,
        parameters: editedParams
      });

      if (response.data.status === 'success') {
        // Update analysis results with new data
        setAnalysisResults({
          ...analysisResults,
          cdaResults: response.data.data.cdaResults,
          summary: response.data.data.summary,
          parameters: response.data.data.parameters
        });

        setHasChanges(false);
        setIsEditing(false);
        message.success('Analysis recalculated successfully!');
      }
    } catch (error) {
      console.error('Recalculation error:', error);
      message.error('Failed to recalculate analysis: ' + (error.response?.data?.message || error.message));
    } finally {
      setIsRecalculating(false);
    }
  };

  // Start editing
  const startEditing = () => {
    setIsEditing(true);
  };

  // Cancel editing
  const cancelEditing = () => {
    setIsEditing(false);
    setHasChanges(false);
    // Reset form to original values
    form.setFieldsValue({
      riderWeight: parameters.riderWeight,
      bikeWeight: parameters.bikeWeight,
      roadSurface: parameters.roadSurface,
      drivetrainLoss: parameters.drivetrainLoss || 3,
      ftp: parameters.ftp,
      temperature: parameters.temperature,
      windSpeed: parameters.windSpeed,
      windDirection: parameters.windDirection,
      humidity: parameters.humidity,
      pressure: parameters.pressure
    });
    setEditedParams({
      riderWeight: parameters.riderWeight,
      bikeWeight: parameters.bikeWeight,
      roadSurface: parameters.roadSurface,
      drivetrainLoss: parameters.drivetrainLoss || 3,
      ftp: parameters.ftp,
      temperature: parameters.temperature,
      windSpeed: parameters.windSpeed,
      windDirection: parameters.windDirection,
      humidity: parameters.humidity,
      pressure: parameters.pressure
    });
  };

  return (
    <div className="results-container">
      <Button
        icon={<ArrowLeftOutlined />}
        onClick={() => navigate('/')}
        style={{ marginBottom: '20px' }}
      >
        Back to Upload
      </Button>

      <Title level={2}>CDA Analysis Results</Title>

      {/* Summary Statistics */}
      <Row gutter={16} className="summary-card">
        <Col span={6}>
          <Card>
            <Statistic
              title="Average CDA"
              value={summary.avgCDA}
              precision={4}
              suffix="m²"
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="Average Speed"
              value={summary.avgSpeed}
              precision={1}
              suffix="km/h"
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="Average Power"
              value={summary.avgPower}
              precision={0}
              suffix="W"
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="Distance"
              value={summary.totalDistance}
              precision={2}
              suffix="km"
            />
          </Card>
        </Col>
      </Row>

      {/* Training Metrics Row */}
      <Row gutter={16} style={{ marginBottom: '20px' }}>
        <Col span={6}>
          <Card>
            <Statistic
              title="Normalized Power"
              value={summary.normalizedPower}
              precision={0}
              suffix="W"
              valueStyle={{ fontSize: '20px' }}
            />
            {summary.variabilityIndex && (
              <div style={{ marginTop: '8px', fontSize: '12px', color: '#8c8c8c' }}>
                VI: {summary.variabilityIndex.toFixed(3)}
              </div>
            )}
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="Work"
              value={summary.work}
              precision={0}
              suffix="kJ"
              valueStyle={{ fontSize: '20px' }}
            />
            {summary.wattsPerKg && (
              <div style={{ marginTop: '8px', fontSize: '12px', color: '#8c8c8c' }}>
                {summary.wattsPerKg.toFixed(2)} W/kg
              </div>
            )}
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title={summary.intensityFactor ? "Intensity Factor" : "FTP Not Set"}
              value={summary.intensityFactor}
              precision={3}
              valueStyle={{ fontSize: '20px', color: summary.intensityFactor ? (summary.intensityFactor > 0.95 ? '#ff4d4f' : summary.intensityFactor > 0.75 ? '#faad14' : '#52c41a') : '#8c8c8c' }}
            />
            {!summary.intensityFactor && (
              <div style={{ marginTop: '8px', fontSize: '12px', color: '#8c8c8c' }}>
                Set FTP to calculate
              </div>
            )}
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title={summary.trainingStressScore ? "Training Stress Score" : "TSS"}
              value={summary.trainingStressScore}
              precision={0}
              valueStyle={{ fontSize: '20px', color: summary.trainingStressScore ? (summary.trainingStressScore > 150 ? '#ff4d4f' : summary.trainingStressScore > 75 ? '#faad14' : '#52c41a') : '#8c8c8c' }}
            />
            {!summary.trainingStressScore && (
              <div style={{ marginTop: '8px', fontSize: '12px', color: '#8c8c8c' }}>
                Set FTP to calculate
              </div>
            )}
          </Card>
        </Col>
      </Row>

      {/* Lap Selector - Only show if laps are available */}
      {laps && laps.length > 1 && (
        <Card title="Lap Selector" style={{ marginBottom: '20px' }}>
          <Space direction="vertical" style={{ width: '100%' }}>
            <Text type="secondary">
              This activity contains {laps.length} laps. Select a specific lap to view detailed analysis for that segment.
            </Text>
            <Select
              value={selectedLap}
              onChange={handleLapChange}
              style={{ width: '100%', maxWidth: '400px' }}
              size="large"
            >
              <Select.Option value="entire">Entire Ride</Select.Option>
              {laps.map(lap => (
                <Select.Option key={lap.lapNumber} value={lap.lapNumber.toString()}>
                  Lap {lap.lapNumber}
                  {lap.totalDistance && ` - ${lap.totalDistance.toFixed(2)} km`}
                  {lap.avgSpeed && ` - Avg Speed: ${lap.avgSpeed.toFixed(1)} km/h`}
                  {lap.avgPower && ` - Avg Power: ${Math.round(lap.avgPower)} W`}
                </Select.Option>
              ))}
            </Select>
          </Space>
        </Card>
      )}

      {/* Parameters Used - Editable with recalculate */}
      <Card
        title="Analysis Parameters"
        style={{ marginBottom: '20px' }}
        extra={
          <Space>
            {!isEditing ? (
              <Button
                icon={<EditOutlined />}
                onClick={startEditing}
                type="primary"
              >
                Edit Parameters
              </Button>
            ) : (
              <>
                <Button
                  icon={<CloseOutlined />}
                  onClick={cancelEditing}
                >
                  Cancel
                </Button>
                {hasChanges && (
                  <Button
                    icon={<SaveOutlined />}
                    onClick={handleRecalculate}
                    type="primary"
                    loading={isRecalculating}
                  >
                    Recalculate CDA
                  </Button>
                )}
              </>
            )}
          </Space>
        }
      >
        <Spin spinning={isRecalculating} tip="Recalculating analysis...">
          {isEditing ? (
            <Form
              form={form}
              layout="vertical"
              onValuesChange={handleParamChange}
            >
              <Row gutter={16}>
                <Col span={6}>
                  <Form.Item
                    label="Rider Weight (kg)"
                    name="riderWeight"
                    rules={[{ required: true, message: 'Required' }]}
                  >
                    <InputNumber min={30} max={150} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col span={6}>
                  <Form.Item
                    label="Bike Weight (kg)"
                    name="bikeWeight"
                    rules={[{ required: true, message: 'Required' }]}
                  >
                    <InputNumber min={3} max={30} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col span={6}>
                  <Form.Item
                    label="Road Surface"
                    name="roadSurface"
                    rules={[{ required: true, message: 'Required' }]}
                  >
                    <Select>
                      <Select.Option value="smooth_asphalt">Smooth Asphalt</Select.Option>
                      <Select.Option value="asphalt">Asphalt</Select.Option>
                      <Select.Option value="rough_asphalt">Rough Asphalt</Select.Option>
                      <Select.Option value="concrete">Concrete</Select.Option>
                      <Select.Option value="gravel">Gravel</Select.Option>
                      <Select.Option value="dirt">Dirt</Select.Option>
                    </Select>
                  </Form.Item>
                </Col>
                <Col span={6}>
                  <Form.Item
                    label="Drivetrain Loss (%)"
                    name="drivetrainLoss"
                    rules={[{ required: true, message: 'Required' }]}
                    tooltip="Typical: 2-3% chain, 1-2% belt, 3-5% worn"
                  >
                    <InputNumber
                      min={0}
                      max={10}
                      step={0.5}
                      style={{ width: '100%' }}
                      formatter={value => `${value}%`}
                      parser={value => value.replace('%', '')}
                    />
                  </Form.Item>
                </Col>
                <Col span={6}>
                  <Form.Item
                    label="FTP (Watts)"
                    name="ftp"
                    tooltip="Functional Threshold Power - optional"
                  >
                    <InputNumber
                      min={0}
                      max={600}
                      step={1}
                      placeholder="Optional"
                      style={{ width: '100%' }}
                    />
                  </Form.Item>
                </Col>
              </Row>
              <Row gutter={16}>
                <Col span={6}>
                  <Form.Item
                    label="Temperature (°C)"
                    name="temperature"
                    rules={[{ required: true, message: 'Required' }]}
                  >
                    <InputNumber min={-20} max={50} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col span={6}>
                  <Form.Item
                    label="Wind Speed (km/h)"
                    name="windSpeed"
                    rules={[{ required: true, message: 'Required' }]}
                  >
                    <InputNumber min={0} max={100} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col span={6}>
                  <Form.Item
                    label="Wind Direction (°)"
                    name="windDirection"
                    rules={[{ required: true, message: 'Required' }]}
                  >
                    <InputNumber min={0} max={359} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col span={6}>
                  <Form.Item
                    label="Humidity (%)"
                    name="humidity"
                    rules={[{ required: true, message: 'Required' }]}
                  >
                    <InputNumber min={0} max={100} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
              </Row>
              <Row gutter={16}>
                <Col span={6}>
                  <Form.Item
                    label="Pressure (hPa)"
                    name="pressure"
                    rules={[{ required: true, message: 'Required' }]}
                  >
                    <InputNumber min={900} max={1100} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
              </Row>
            </Form>
          ) : (
            <Descriptions column={3} size="small">
              <Descriptions.Item label="Rider Weight">{parameters.riderWeight} kg</Descriptions.Item>
              <Descriptions.Item label="Bike Weight">{parameters.bikeWeight} kg</Descriptions.Item>
              <Descriptions.Item label="Road Surface">
                {parameters.roadSurface.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase())}
              </Descriptions.Item>
              <Descriptions.Item label="Drivetrain Loss">{parameters.drivetrainLoss?.toFixed(1) || 3.0} %</Descriptions.Item>
              <Descriptions.Item label="FTP">{parameters.ftp ? `${parameters.ftp} W` : 'Not Set'}</Descriptions.Item>
              <Descriptions.Item label="Temperature">{parameters.temperature.toFixed(1)} °C</Descriptions.Item>
              <Descriptions.Item label="Wind Speed">{parameters.windSpeed.toFixed(1)} km/h</Descriptions.Item>
              <Descriptions.Item label="Wind Direction">{parameters.windDirection.toFixed(0)}°</Descriptions.Item>
              <Descriptions.Item label="Humidity">{parameters.humidity.toFixed(0)} %</Descriptions.Item>
              <Descriptions.Item label="Pressure">{parameters.pressure.toFixed(1)} hPa</Descriptions.Item>
              <Descriptions.Item label="Valid Intervals">{cdaResults.validIntervals}</Descriptions.Item>
              <Descriptions.Item label="Total Distance">{summary.totalDistance.toFixed(2)} km</Descriptions.Item>
              <Descriptions.Item label="Duration">{formatTime(summary.duration)}</Descriptions.Item>
              <Descriptions.Item label="Elevation Gain">{displayAverages.elevationGain.toFixed(0)} m</Descriptions.Item>
            </Descriptions>
          )}
        </Spin>
      </Card>

      {/* Combined Analysis View - Moved here */}
      <Card
        title="Combined Analysis View"
        className="chart-container"
        extra={
          selectedSegment && (
            <Button onClick={resetSegmentZoom} type="primary">
              Reset Zoom
            </Button>
          )
        }
      >
        <Text type="secondary" style={{ display: 'block', marginBottom: '16px' }}>
          {selectedSegment && selectedLap !== 'entire'
            ? `Lap ${selectedLap} selected (${formatTime(chartData[selectedSegment.start]?.time)} - ${formatTime(chartData[selectedSegment.end]?.time)}). Click "Reset Zoom" to view entire ride.`
            : selectedSegment
            ? `Segment selected: ${formatTime(chartData[selectedSegment.start]?.time)} - ${formatTime(chartData[selectedSegment.end]?.time)}. Click "Reset Zoom" to view entire ride.`
            : 'Hover over the chart to see the corresponding location on the map. Click and drag to select a segment for detailed analysis.'
          }
        </Text>
        <ResponsiveContainer width="100%" height={400}>
          <ComposedChart
            data={chartData}
            onMouseMove={(e) => {
              handleChartMouseMove(e);
              handleChartMouseMove2(e);
            }}
            onMouseLeave={handleChartMouseLeave}
            onMouseDown={handleChartMouseDown}
            onMouseUp={handleChartMouseUp}
          >
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis
              dataKey="time"
              type="number"
              label={{ value: 'Time (MM:SS)', position: 'insideBottom', offset: -5 }}
              domain={selectedSegment
                ? [
                    chartData[selectedSegment.start]?.time || 0,
                    chartData[selectedSegment.end]?.time || maxTime
                  ]
                : [0, maxTime]
              }
              allowDataOverflow={true}
              tickFormatter={formatTime}
            />
            <YAxis
              yAxisId="cda"
              domain={['auto', 'auto']}
              label={{ value: 'CDA (m²)', angle: -90, position: 'insideLeft' }}
            />
            <YAxis
              yAxisId="speed"
              orientation="right"
              label={{ value: 'Speed (km/h)', angle: 90, position: 'insideRight' }}
            />
            <YAxis
              yAxisId="altitude"
              orientation="right"
              label={{ value: 'Altitude (m)', angle: 90, position: 'insideRight' }}
              hide={true}
            />
            <Tooltip />
            <Legend />

            {/* Show selection area while dragging */}
            {segmentSelection.isSelecting && segmentSelection.startIndex !== null && (
              <ReferenceArea
                yAxisId="cda"
                x1={chartData[segmentSelection.startIndex]?.time || 0}
                x2={chartData[segmentSelection.endIndex]?.time || maxTime}
                strokeOpacity={0.3}
                fill="#8884d8"
                fillOpacity={0.3}
              />
            )}

            {/* Show selected segment area */}
            {selectedSegment && (
              <ReferenceArea
                yAxisId="cda"
                x1={chartData[selectedSegment.start]?.time || 0}
                x2={chartData[selectedSegment.end]?.time || maxTime}
                strokeOpacity={0.3}
                fill="#1890ff"
                fillOpacity={0.2}
              />
            )}

            <Area
              yAxisId="altitude"
              type="monotone"
              dataKey="altitude"
              fill="#e0e0e0"
              stroke="#999"
              name="Altitude (m)"
              opacity={0.3}
            />
            <Line
              yAxisId="cda"
              type="monotone"
              dataKey="cda"
              stroke="#8884d8"
              name="CDA (m²)"
              strokeWidth={2}
              dot={false}
            />
            <Line
              yAxisId="speed"
              type="monotone"
              dataKey="speed"
              stroke="#82ca9d"
              name="Speed (km/h)"
              strokeWidth={1.5}
              dot={false}
              opacity={0.7}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </Card>

      {/* Interval Snapshot Data - Shows specific values at hover point */}
      <Card
        title={
          snapshotData && snapshotData.isSegment && selectedLap !== 'entire'
            ? `Lap ${selectedLap} Data - Time ${snapshotData.time}`
            : snapshotData && snapshotData.isSegment
            ? `Segment Data - Time ${snapshotData.time}`
            : snapshotData
            ? `Interval Data - Time ${formatTime(snapshotData.time)}`
            : selectedLap !== 'entire'
            ? `Lap ${selectedLap} - Average Values`
            : "Interval Data - Average Values"
        }
        style={{ marginBottom: '20px' }}
        className={snapshotData || selectedLap !== 'entire' ? 'snapshot-card-active' : 'snapshot-card-inactive'}
      >
        <Text type="secondary" style={{ display: 'block', marginBottom: '16px' }}>
          {snapshotData && snapshotData.isSegment && selectedLap !== 'entire'
            ? `Showing average values for Lap ${selectedLap} (time ${snapshotData.time}). Select "Entire Ride" to view all data.`
            : snapshotData && snapshotData.isSegment
            ? `Showing average values for the selected segment (time ${snapshotData.time}). Click "Reset Zoom" to view entire ride.`
            : snapshotData
            ? `Showing interval-specific data at ${formatTime(snapshotData.time)}. Hover over the chart to see different intervals.`
            : selectedLap !== 'entire'
            ? `Showing average values for Lap ${selectedLap}. Select "Entire Ride" or hover over the chart to see different data.`
            : 'Showing average values across entire ride. Hover over the Combined Analysis chart to see specific 15-second intervals, or click and drag to select a segment.'
          }
        </Text>
        <Row gutter={[16, 16]}>
          {/* Performance Metrics */}
          <Col span={8}>
            <Card size="small" title="Performance" bordered={false} style={{ background: '#f0f2f5' }}>
              <Descriptions column={1} size="small" bordered>
                <Descriptions.Item label="CDA">
                  <strong style={{ fontSize: '16px', color: snapshotData ? '#1890ff' : '#8c8c8c' }}>
                    {snapshotData ? snapshotData.cda.toFixed(4) : displayAverages.avgCDA.toFixed(4)} m²
                  </strong>
                </Descriptions.Item>
                <Descriptions.Item label="Speed">
                  {snapshotData ? snapshotData.speed.toFixed(1) : displayAverages.avgSpeed.toFixed(1)} km/h
                </Descriptions.Item>
                <Descriptions.Item label="Power">
                  {snapshotData ? snapshotData.power : Math.round(displayAverages.avgPower)} W
                </Descriptions.Item>
                <Descriptions.Item label="Altitude">
                  {snapshotData ? snapshotData.altitude.toFixed(0) : displayAverages.avgAltitude.toFixed(0)} m
                </Descriptions.Item>
                <Descriptions.Item label="Grade">
                  {snapshotData ? snapshotData.grade.toFixed(2) : displayAverages.avgGrade.toFixed(2)}%
                </Descriptions.Item>
                <Descriptions.Item label="Elevation Gain">
                  {snapshotData ? 'N/A' : `${displayAverages.elevationGain.toFixed(0)} m`}
                </Descriptions.Item>
              </Descriptions>
            </Card>
          </Col>

          {/* Environmental Conditions */}
          <Col span={8}>
            <Card size="small" title="Environmental" bordered={false} style={{ background: '#f0f2f5' }}>
              <Descriptions column={1} size="small" bordered>
                <Descriptions.Item label="Rider Heading">
                  {snapshotData && snapshotData.heading !== undefined ? (
                    <>
                      <HeadingIcon direction={snapshotData.heading} size={20} />
                      <span style={{ marginLeft: '8px' }}>
                        {snapshotData.heading.toFixed(0)}° ({getDirectionLabel(snapshotData.heading)})
                      </span>
                    </>
                  ) : (
                    <span>N/A</span>
                  )}
                </Descriptions.Item>
                <Descriptions.Item label="Temperature">
                  {snapshotData ? snapshotData.temperature.toFixed(1) : parameters.temperature.toFixed(1)} °C
                </Descriptions.Item>
                <Descriptions.Item label="Pressure">
                  {snapshotData ? snapshotData.pressure.toFixed(1) : parameters.pressure.toFixed(1)} hPa
                </Descriptions.Item>
                <Descriptions.Item label="Humidity">
                  {snapshotData ? snapshotData.humidity.toFixed(0) : parameters.humidity.toFixed(0)} %
                </Descriptions.Item>
                <Descriptions.Item label="Wind Speed">
                  {snapshotData ? snapshotData.windSpeed.toFixed(1) : parameters.windSpeed.toFixed(1)} km/h
                </Descriptions.Item>
                <Descriptions.Item label="Wind Direction">
                  <WindIcon direction={snapshotData ? snapshotData.windDirection : parameters.windDirection} size={20} />
                  <span style={{ marginLeft: '8px' }}>
                    {snapshotData ? snapshotData.windDirection.toFixed(0) : parameters.windDirection.toFixed(0)}° ({getWindDirectionLabel(snapshotData ? snapshotData.windDirection : parameters.windDirection)})
                  </span>
                </Descriptions.Item>
              </Descriptions>
            </Card>
          </Col>

          {/* Power Components */}
          <Col span={8}>
            <Card size="small" title="Power Breakdown" bordered={false} style={{ background: '#f0f2f5' }}>
              <Descriptions column={1} size="small" bordered>
                <Descriptions.Item label="Aerodynamic">
                  {snapshotData ? snapshotData.P_aero.toFixed(1) : displayAverages.avgPAero.toFixed(1)} W
                </Descriptions.Item>
                <Descriptions.Item label="Rolling Resistance">
                  {snapshotData ? snapshotData.P_rolling.toFixed(1) : displayAverages.avgPRolling.toFixed(1)} W
                </Descriptions.Item>
                <Descriptions.Item label="Gravity">
                  {snapshotData ? snapshotData.P_gravity.toFixed(1) : displayAverages.avgPGravity.toFixed(1)} W
                </Descriptions.Item>
                <Descriptions.Item label="Air Density">
                  {snapshotData ? snapshotData.airDensity.toFixed(4) : displayAverages.avgAirDensity.toFixed(4)} kg/m³
                </Descriptions.Item>
              </Descriptions>
            </Card>
          </Col>
        </Row>
      </Card>

      {/* Route Map */}
      <Card title="Route Map" style={{ marginBottom: '20px' }}>
        <div className="map-container">
          <MapContainer
            center={[0, 0]}
            zoom={13}
            style={{ height: '100%', width: '100%' }}
            scrollWheelZoom={true}
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />

            {/* Full route - dimmed if segment selected */}
            <Polyline
              positions={routeCoordinates}
              color={selectedSegment ? "#d3d3d3" : "blue"}
              weight={3}
              opacity={selectedSegment ? 0.4 : 0.7}
            />

            {/* Highlighted segment route */}
            {selectedSegment && (() => {
              const segmentCoords = chartData
                .slice(selectedSegment.start, selectedSegment.end + 1)
                .map(d => [d.lat, d.lon])
                .filter(coord => coord[0] && coord[1]);

              return (
                <Polyline
                  positions={segmentCoords}
                  color="#ff4444"
                  weight={5}
                  opacity={0.9}
                />
              );
            })()}

            {routeCoordinates.length > 0 && (
              <>
                <Marker position={routeCoordinates[0]}>
                  <Popup>Start</Popup>
                </Marker>
                <Marker position={routeCoordinates[routeCoordinates.length - 1]}>
                  <Popup>Finish</Popup>
                </Marker>
              </>
            )}
            <HoverMarker position={hoverPosition} />
            <FitBounds
              coordinates={routeCoordinates}
              selectedSegment={selectedSegment}
              chartData={chartData}
            />
          </MapContainer>
        </div>
      </Card>

    </div>
  );
}

export default Results;
