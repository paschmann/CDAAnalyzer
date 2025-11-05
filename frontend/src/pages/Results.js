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
  Spin,
  Tabs
} from 'antd';
import {
  ArrowLeftOutlined,
  EditOutlined,
  SaveOutlined,
  CloseOutlined,
  DashboardOutlined,
  CloudOutlined,
  RiseOutlined,
  ThunderboltOutlined,
  FlagOutlined,
  CompassOutlined,
  InfoCircleOutlined
} from '@ant-design/icons';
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

  // Map enhancement states
  const [mapLayer, setMapLayer] = useState('road'); // 'road', 'satellite', 'terrain'
  const [routeOverlay, setRouteOverlay] = useState('gradient'); // 'gradient', 'cda', 'none'
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackIndex, setPlaybackIndex] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState(1); // 1x, 2x, 5x, 10x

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

  // Playback animation effect
  useEffect(() => {
    if (!isPlaying || !analysisResults) return;

    const chartData = analysisResults.cdaResults.intervals.map((interval) => ({
      time: Math.round(interval.time),
      cda: interval.cda,
      speed: interval.speed,
      power: interval.power,
      altitude: interval.altitude,
      grade: interval.grade,
      lat: interval.lat,
      lon: interval.lon,
      fullData: interval
    }));

    const params = analysisResults.parameters;

    const interval = setInterval(() => {
      setPlaybackIndex((prevIndex) => {
        const nextIndex = prevIndex + 1;
        if (nextIndex >= chartData.length) {
          setIsPlaying(false);
          return 0;
        }
        // Update snapshot data during playback
        if (chartData[nextIndex]) {
          setSnapshotData({
            time: chartData[nextIndex].time,
            ...chartData[nextIndex],
            timestamp: chartData[nextIndex].fullData.timestamp,
            airDensity: chartData[nextIndex].fullData.airDensity,
            P_aero: chartData[nextIndex].fullData.P_aero,
            P_rolling: chartData[nextIndex].fullData.P_rolling,
            P_gravity: chartData[nextIndex].fullData.P_gravity,
            temperature: chartData[nextIndex].fullData.temperature || params.temperature,
            pressure: chartData[nextIndex].fullData.pressure || params.pressure,
            humidity: chartData[nextIndex].fullData.humidity || params.humidity,
            windSpeed: chartData[nextIndex].fullData.windSpeed || params.windSpeed,
            windDirection: chartData[nextIndex].fullData.windDirection || params.windDirection,
            heading: chartData[nextIndex].fullData.heading || 0
          });
        }
        return nextIndex;
      });
    }, Math.max(50, 500 / playbackSpeed));

    return () => clearInterval(interval);
  }, [isPlaying, playbackSpeed, analysisResults]);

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

      // Calculate segment distance: average speed (km/h) * duration (seconds) / 3600
      const avgSpeed = segmentData.reduce((sum, d) => sum + d.speed, 0) / segmentData.length;
      const segmentDurationSeconds = segmentData.length * 15; // Each interval is 15 seconds
      const segmentDistance = (avgSpeed * segmentDurationSeconds) / 3600; // Convert to km

      return {
        avgCDA: segmentData.reduce((sum, d) => sum + d.cda, 0) / segmentData.length,
        avgSpeed: avgSpeed,
        avgPower: segmentData.reduce((sum, d) => sum + d.power, 0) / segmentData.length,
        avgAltitude: segmentData.reduce((sum, d) => sum + d.altitude, 0) / segmentData.length,
        avgGrade: segmentData.reduce((sum, d) => sum + d.grade, 0) / segmentData.length,
        avgPAero: segmentData.reduce((sum, d) => sum + d.fullData.P_aero, 0) / segmentData.length,
        avgPRolling: segmentData.reduce((sum, d) => sum + d.fullData.P_rolling, 0) / segmentData.length,
        avgPGravity: segmentData.reduce((sum, d) => sum + d.fullData.P_gravity, 0) / segmentData.length,
        avgAirDensity: segmentData.reduce((sum, d) => sum + d.fullData.airDensity, 0) / segmentData.length,
        elevationGain: calculateElevationGain(segmentData),
        totalDistance: segmentDistance,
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
      totalDistance: summary.totalDistance,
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

      {/* Split View Layout: Map/Chart Left (40%), Tabs Right (60%) */}
      <Row gutter={16}>
        {/* Left Column: Map and Chart (Sticky) */}
        <Col span={10}>
          {/* Route Map */}
          <Card
        title={
          <Row justify="space-between" align="middle">
            <Col>Route Map</Col>
            <Col>
              <Space>
                {/* Map Layer Toggle */}
                <Select
                  value={mapLayer}
                  onChange={setMapLayer}
                  style={{ width: 120 }}
                  size="small"
                >
                  <Select.Option value="road">Road</Select.Option>
                  <Select.Option value="satellite">Satellite</Select.Option>
                  <Select.Option value="terrain">Terrain</Select.Option>
                </Select>

                {/* Route Overlay Toggle */}
                <Select
                  value={routeOverlay}
                  onChange={setRouteOverlay}
                  style={{ width: 140 }}
                  size="small"
                >
                  <Select.Option value="none">Default Route</Select.Option>
                  <Select.Option value="gradient">Gradient Colors</Select.Option>
                  <Select.Option value="cda">CdA Heatmap</Select.Option>
                </Select>
              </Space>
            </Col>
          </Row>
        }
        style={{
          marginBottom: '16px',
          position: 'sticky',
          top: '0',
          zIndex: 50,
          boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
          backgroundColor: 'white'
        }}
      >
        {/* Playback Controls */}
        <div style={{ marginBottom: '12px', padding: '8px', background: '#f5f5f5', borderRadius: '4px' }}>
          <Row gutter={16} align="middle">
            <Col>
              <Button
                type="primary"
                icon={isPlaying ? <CloseOutlined /> : <ArrowLeftOutlined style={{ transform: 'rotate(-90deg)' }} />}
                onClick={() => {
                  if (isPlaying) {
                    setIsPlaying(false);
                  } else {
                    setIsPlaying(true);
                    setPlaybackIndex(0);
                  }
                }}
                size="small"
              >
                {isPlaying ? 'Stop' : 'Play'}
              </Button>
            </Col>
            <Col flex="auto">
              <Text style={{ fontSize: '12px', marginRight: '8px' }}>Speed:</Text>
              <Select
                value={playbackSpeed}
                onChange={setPlaybackSpeed}
                style={{ width: 80 }}
                size="small"
                disabled={isPlaying}
              >
                <Select.Option value={1}>1x</Select.Option>
                <Select.Option value={2}>2x</Select.Option>
                <Select.Option value={5}>5x</Select.Option>
                <Select.Option value={10}>10x</Select.Option>
              </Select>
            </Col>
            <Col>
              <Text style={{ fontSize: '12px' }}>
                {isPlaying && `${((playbackIndex / chartData.length) * 100).toFixed(0)}% - ${formatTime(chartData[playbackIndex]?.time || 0)}`}
              </Text>
            </Col>
          </Row>
        </div>

        <div className="map-container" style={{ height: '300px' }}>
          <MapContainer
            center={[0, 0]}
            zoom={13}
            style={{ height: '100%', width: '100%' }}
            scrollWheelZoom={true}
          >
            {/* Dynamic Tile Layer based on selection */}
            {mapLayer === 'road' && (
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
            )}
            {mapLayer === 'satellite' && (
              <TileLayer
                attribution='&copy; <a href="https://www.esri.com">Esri</a>'
                url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
              />
            )}
            {mapLayer === 'terrain' && (
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png"
              />
            )}

            {/* Route rendering based on overlay type */}
            {routeOverlay === 'none' && (
              <Polyline
                positions={routeCoordinates}
                color={selectedSegment ? "#d3d3d3" : "blue"}
                weight={4}
                opacity={selectedSegment ? 0.4 : 0.8}
              />
            )}

            {/* Gradient-colored route */}
            {routeOverlay === 'gradient' && chartData.map((point, idx) => {
              if (idx === 0 || !point.lat || !point.lon) return null;
              const prevPoint = chartData[idx - 1];
              if (!prevPoint.lat || !prevPoint.lon) return null;

              const grade = point.grade;
              let color;
              if (grade < -2) color = '#1890ff'; // Blue for descents
              else if (grade < 0) color = '#52c41a'; // Green for slight descents
              else if (grade < 2) color = '#95de64'; // Light green for flat
              else if (grade < 5) color = '#faad14'; // Orange for rolling
              else if (grade < 8) color = '#ff7a45'; // Orange-red for climbs
              else color = '#ff4d4f'; // Red for steep climbs

              return (
                <Polyline
                  key={`gradient-${idx}`}
                  positions={[[prevPoint.lat, prevPoint.lon], [point.lat, point.lon]]}
                  color={color}
                  weight={4}
                  opacity={0.8}
                />
              );
            })}

            {/* CdA heatmap route */}
            {routeOverlay === 'cda' && chartData.map((point, idx) => {
              if (idx === 0 || !point.lat || !point.lon) return null;
              const prevPoint = chartData[idx - 1];
              if (!prevPoint.lat || !prevPoint.lon) return null;

              // Color based on CdA relative to average
              const avgCdA = summary.avgCDA;
              const cdaDiff = ((point.cda - avgCdA) / avgCdA) * 100;

              let color;
              if (cdaDiff < -5) color = '#1890ff'; // Blue - very aero
              else if (cdaDiff < -2) color = '#52c41a'; // Green - good aero
              else if (cdaDiff < 2) color = '#faad14'; // Yellow - average
              else if (cdaDiff < 5) color = '#ff7a45'; // Orange - high drag
              else color = '#ff4d4f'; // Red - very high drag

              return (
                <Polyline
                  key={`cda-${idx}`}
                  positions={[[prevPoint.lat, prevPoint.lon], [point.lat, point.lon]]}
                  color={color}
                  weight={4}
                  opacity={0.8}
                />
              );
            })}

            {/* Highlighted segment route */}
            {selectedSegment && (() => {
              const segmentCoords = chartData
                .slice(selectedSegment.start, selectedSegment.end + 1)
                .map(d => [d.lat, d.lon])
                .filter(coord => coord[0] && coord[1]);

              return (
                <Polyline
                  positions={segmentCoords}
                  color="#ffffff"
                  weight={6}
                  opacity={0.9}
                />
              );
            })()}

            {/* Start/Finish markers */}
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

            {/* Playback marker */}
            {isPlaying && chartData[playbackIndex] && chartData[playbackIndex].lat && chartData[playbackIndex].lon && (
              <Marker
                position={[chartData[playbackIndex].lat, chartData[playbackIndex].lon]}
                icon={hoverIcon}
                zIndexOffset={2000}
              >
                <Popup>
                  <div>
                    <Text strong>Playback Position</Text><br />
                    Time: {formatTime(chartData[playbackIndex].time)}<br />
                    CdA: {chartData[playbackIndex].cda.toFixed(4)}<br />
                    Speed: {chartData[playbackIndex].speed.toFixed(1)} km/h<br />
                    Power: {chartData[playbackIndex].power} W
                  </div>
                </Popup>
              </Marker>
            )}

            <HoverMarker position={hoverPosition} />
            <FitBounds
              coordinates={routeCoordinates}
              selectedSegment={selectedSegment}
              chartData={chartData}
            />
          </MapContainer>
        </div>

        {/* Color Legend */}
        {routeOverlay !== 'none' && (
          <div style={{ marginTop: '8px', padding: '8px', background: '#f5f5f5', borderRadius: '4px', fontSize: '11px' }}>
            <Row gutter={8}>
              {routeOverlay === 'gradient' && (
                <>
                  <Col><span style={{ display: 'inline-block', width: '12px', height: '12px', background: '#1890ff', marginRight: '4px' }} /> &lt;-2% (Descent)</Col>
                  <Col><span style={{ display: 'inline-block', width: '12px', height: '12px', background: '#52c41a', marginRight: '4px' }} /> 0% (Flat)</Col>
                  <Col><span style={{ display: 'inline-block', width: '12px', height: '12px', background: '#faad14', marginRight: '4px' }} /> 2-5% (Rolling)</Col>
                  <Col><span style={{ display: 'inline-block', width: '12px', height: '12px', background: '#ff7a45', marginRight: '4px' }} /> 5-8% (Climb)</Col>
                  <Col><span style={{ display: 'inline-block', width: '12px', height: '12px', background: '#ff4d4f', marginRight: '4px' }} /> &gt;8% (Steep)</Col>
                </>
              )}
              {routeOverlay === 'cda' && (
                <>
                  <Col><span style={{ display: 'inline-block', width: '12px', height: '12px', background: '#1890ff', marginRight: '4px' }} /> Very Aero (&lt;-5%)</Col>
                  <Col><span style={{ display: 'inline-block', width: '12px', height: '12px', background: '#52c41a', marginRight: '4px' }} /> Good (-2%)</Col>
                  <Col><span style={{ display: 'inline-block', width: '12px', height: '12px', background: '#faad14', marginRight: '4px' }} /> Average (±2%)</Col>
                  <Col><span style={{ display: 'inline-block', width: '12px', height: '12px', background: '#ff7a45', marginRight: '4px' }} /> High Drag (+2-5%)</Col>
                  <Col><span style={{ display: 'inline-block', width: '12px', height: '12px', background: '#ff4d4f', marginRight: '4px' }} /> Very High (&gt;+5%)</Col>
                </>
              )}
            </Row>
          </div>
        )}

        {/* Combined Analysis View Chart */}
        <div style={{ marginTop: '16px', borderTop: '1px solid #f0f0f0', paddingTop: '16px' }}>
          <Row justify="space-between" align="middle" style={{ marginBottom: '12px' }}>
            <Col>
              <Text strong style={{ fontSize: '16px' }}>Combined Analysis View</Text>
            </Col>
            <Col>
              {selectedSegment && (
                <Button onClick={resetSegmentZoom} type="primary" size="small">
                  Reset Zoom
                </Button>
              )}
            </Col>
          </Row>
          <Text type="secondary" style={{ display: 'block', marginBottom: '16px' }}>
            {selectedSegment && selectedLap !== 'entire'
              ? `Lap ${selectedLap} selected (${formatTime(chartData[selectedSegment.start]?.time)} - ${formatTime(chartData[selectedSegment.end]?.time)}). Click "Reset Zoom" to view entire ride.`
              : selectedSegment
              ? `Segment selected: ${formatTime(chartData[selectedSegment.start]?.time)} - ${formatTime(chartData[selectedSegment.end]?.time)}. Click "Reset Zoom" to view entire ride.`
              : 'Hover over the chart to see the corresponding location on the map. Click and drag to select a segment for detailed analysis.'
            }
          </Text>
          <ResponsiveContainer width="100%" height={300}>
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
        </div>
      </Card>
        </Col>

        {/* Right Column: Tabbed Content */}
        <Col span={14}>
          <Tabs
            defaultActiveKey="overview"
            size="large"
            type="card"
            style={{
              marginBottom: '20px'
            }}
          >
        <Tabs.TabPane
          tab={
            <span>
              <DashboardOutlined style={{ marginRight: '8px' }} />
              Overview
            </span>
          }
          key="overview"
        >
          {/* Summary Statistics */}
          <Row gutter={16} className="summary-card" style={{ marginBottom: '20px' }}>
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
            </Form>
          ) : (
            <Descriptions column={3} size="small">
              <Descriptions.Item label="Date">
                {records && records.length > 0
                  ? new Date(records[0].timestamp).toLocaleDateString('en-US', {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric'
                    })
                  : 'N/A'}
              </Descriptions.Item>
              <Descriptions.Item label="Start Time">
                {records && records.length > 0
                  ? new Date(records[0].timestamp).toLocaleTimeString('en-US', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit'
                    })
                  : 'N/A'}
              </Descriptions.Item>
              <Descriptions.Item label="Total Distance">{summary.totalDistance.toFixed(2)} km</Descriptions.Item>
              <Descriptions.Item label="Duration">{formatTime(summary.duration)}</Descriptions.Item>
              <Descriptions.Item label="Elevation Gain">{displayAverages.elevationGain.toFixed(0)} m</Descriptions.Item>
              <Descriptions.Item label="Normalized Power">{summary.normalizedPower ? `${summary.normalizedPower.toFixed(0)} W` : 'N/A'}</Descriptions.Item>
              <Descriptions.Item label="Rider Weight">{parameters.riderWeight} kg</Descriptions.Item>
              <Descriptions.Item label="Bike Weight">{parameters.bikeWeight} kg</Descriptions.Item>
              <Descriptions.Item label="Road Surface">
                {parameters.roadSurface.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase())}
              </Descriptions.Item>
              <Descriptions.Item label="Drivetrain Loss">{parameters.drivetrainLoss?.toFixed(1) || 3.0} %</Descriptions.Item>
              <Descriptions.Item label="FTP">{parameters.ftp ? `${parameters.ftp} W` : 'Not Set'}</Descriptions.Item>
              <Descriptions.Item label="Valid Intervals">{cdaResults.validIntervals}</Descriptions.Item>
            </Descriptions>
          )}
        </Spin>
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
                <Descriptions.Item label="Distance">
                  {snapshotData ? 'N/A' : `${displayAverages.totalDistance.toFixed(2)} km`}
                </Descriptions.Item>
                <Descriptions.Item label="Speed">
                  {snapshotData ? snapshotData.speed.toFixed(1) : displayAverages.avgSpeed.toFixed(1)} km/h
                </Descriptions.Item>
                <Descriptions.Item label="Power">
                  {snapshotData ? snapshotData.power : Math.round(displayAverages.avgPower)} W
                </Descriptions.Item>
                <Descriptions.Item label="Normalized Power">
                  {snapshotData ? 'N/A' : (summary.normalizedPower ? `${summary.normalizedPower.toFixed(0)} W` : 'N/A')}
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

      {/* Ride Overview Summary */}
      <Card title="Ride Overview" style={{ marginBottom: '20px' }}>
        <Descriptions column={2} size="small" bordered>
          <Descriptions.Item label="Ride Date">
            {records && records.length > 0
              ? new Date(records[0].timestamp).toLocaleString('en-US', {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit'
                })
              : 'N/A'}
          </Descriptions.Item>
          <Descriptions.Item label="Distance">{summary.totalDistance.toFixed(2)} km</Descriptions.Item>
          <Descriptions.Item label="Duration">{formatTime(summary.duration)}</Descriptions.Item>
          <Descriptions.Item label="Avg. Speed">{summary.avgSpeed.toFixed(1)} km/h</Descriptions.Item>
          <Descriptions.Item label="Avg. Power">{summary.avgPower.toFixed(0)} W</Descriptions.Item>
          <Descriptions.Item label="Normalized Power">{summary.normalizedPower ? summary.normalizedPower.toFixed(0) : 'N/A'} W</Descriptions.Item>
          <Descriptions.Item label="Variability Index">{summary.variabilityIndex ? summary.variabilityIndex.toFixed(2) : 'N/A'}</Descriptions.Item>
          <Descriptions.Item label="Intensity Factor">{summary.intensityFactor ? summary.intensityFactor.toFixed(2) : 'N/A'}</Descriptions.Item>
          <Descriptions.Item label="Training Stress Score">{summary.trainingStressScore ? summary.trainingStressScore.toFixed(0) : 'N/A'}</Descriptions.Item>
          <Descriptions.Item label="Watts/kg">{summary.wattsPerKg ? summary.wattsPerKg.toFixed(2) : 'N/A'}</Descriptions.Item>
          <Descriptions.Item label="Work">{summary.work ? summary.work.toFixed(0) : 'N/A'} kJ</Descriptions.Item>
          <Descriptions.Item label="Avg. Grade">{displayAverages.avgGrade ? displayAverages.avgGrade.toFixed(2) : 'N/A'}%</Descriptions.Item>
          <Descriptions.Item label="Elevation Gain">{displayAverages.elevationGain ? displayAverages.elevationGain.toFixed(0) : 'N/A'} m</Descriptions.Item>
          <Descriptions.Item label="Avg. CdA">{summary.avgCDA.toFixed(4)} m²</Descriptions.Item>
        </Descriptions>
      </Card>
        </Tabs.TabPane>

        {/* Weather Tab */}
        <Tabs.TabPane
          tab={
            <span>
              <CloudOutlined style={{ marginRight: '8px' }} />
              Weather
            </span>
          }
          key="weather"
        >
          {/* Weather Summary Statistics */}
          <Card title="Weather Summary" style={{ marginBottom: '20px' }}>
            <Row gutter={16}>
              <Col span={6}>
                <Statistic
                  title="Temperature Range"
                  value={`${Math.min(...chartData.map(d => d.fullData.temperature || parameters.temperature)).toFixed(1)}°C - ${Math.max(...chartData.map(d => d.fullData.temperature || parameters.temperature)).toFixed(1)}°C`}
                  valueStyle={{ fontSize: '18px' }}
                />
              </Col>
              <Col span={6}>
                <Statistic
                  title="Avg Wind Speed"
                  value={(() => {
                    const winds = chartData.map(d => d.fullData.windSpeed || parameters.windSpeed);
                    const avgWind = winds.reduce((sum, w) => sum + w, 0) / winds.length;
                    return avgWind.toFixed(1);
                  })()}
                  suffix="km/h"
                  valueStyle={{ fontSize: '18px' }}
                />
                <div style={{ fontSize: '12px', color: '#8c8c8c', marginTop: '4px' }}>
                  Predominant: {(() => {
                    const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
                    const winds = chartData.map(d => d.fullData.windDirection || parameters.windDirection);
                    const avgDir = winds.reduce((sum, w) => sum + w, 0) / winds.length;
                    const index = Math.round(((avgDir % 360) / 22.5)) % 16;
                    return directions[index];
                  })()}
                </div>
              </Col>
              <Col span={6}>
                <Statistic
                  title="Humidity Range"
                  value={`${Math.min(...chartData.map(d => d.fullData.humidity || parameters.humidity)).toFixed(0)}% - ${Math.max(...chartData.map(d => d.fullData.humidity || parameters.humidity)).toFixed(0)}%`}
                  valueStyle={{ fontSize: '18px' }}
                />
              </Col>
              <Col span={6}>
                <Statistic
                  title="Pressure Trend"
                  value={(() => {
                    const pressures = chartData.map(d => d.fullData.pressure || parameters.pressure);
                    const firstHalf = pressures.slice(0, Math.floor(pressures.length / 2));
                    const secondHalf = pressures.slice(Math.floor(pressures.length / 2));
                    const avgFirst = firstHalf.reduce((sum, p) => sum + p, 0) / firstHalf.length;
                    const avgSecond = secondHalf.reduce((sum, p) => sum + p, 0) / secondHalf.length;
                    const diff = avgSecond - avgFirst;
                    if (Math.abs(diff) < 0.5) return 'Stable';
                    return diff > 0 ? 'Rising' : 'Falling';
                  })()}
                  valueStyle={{ fontSize: '18px', color: (() => {
                    const pressures = chartData.map(d => d.fullData.pressure || parameters.pressure);
                    const firstHalf = pressures.slice(0, Math.floor(pressures.length / 2));
                    const secondHalf = pressures.slice(Math.floor(pressures.length / 2));
                    const avgFirst = firstHalf.reduce((sum, p) => sum + p, 0) / firstHalf.length;
                    const avgSecond = secondHalf.reduce((sum, p) => sum + p, 0) / secondHalf.length;
                    const diff = avgSecond - avgFirst;
                    if (Math.abs(diff) < 0.5) return '#1890ff';
                    return diff > 0 ? '#52c41a' : '#ff4d4f';
                  })()} }
                />
              </Col>
            </Row>
          </Card>

          {/* Temperature, Wind, and Humidity Chart */}
          <Card title="Temperature, Wind Speed & Humidity" style={{ marginBottom: '20px' }}>
            <ResponsiveContainer width="100%" height={350}>
              <ComposedChart
                data={chartData.map((d, idx) => {
                  // Calculate cumulative distance in km for x-axis
                  const cumulativeDistance = chartData
                    .slice(0, idx + 1)
                    .reduce((sum, point) => sum + (point.speed * 15 / 3600), 0); // speed * 15sec / 3600 = km

                  return {
                    distance: cumulativeDistance,
                    temperature: d.fullData.temperature || parameters.temperature,
                    windSpeed: d.fullData.windSpeed || parameters.windSpeed,
                    humidity: d.fullData.humidity || parameters.humidity,
                    windDirection: d.fullData.windDirection || parameters.windDirection,
                    intervalIndex: idx
                  };
                })}
              >
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis
                  dataKey="distance"
                  label={{ value: 'Distance (km)', position: 'insideBottom', offset: -5 }}
                  tickFormatter={(value) => value.toFixed(1)}
                />
                <YAxis
                  yAxisId="left"
                  label={{ value: 'Temperature (°C)', angle: -90, position: 'insideLeft' }}
                  domain={['auto', 'auto']}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  label={{ value: 'Wind Speed / Humidity', angle: 90, position: 'insideRight' }}
                />
                <Tooltip
                  formatter={(value, name) => {
                    if (name === 'Temperature') return [value.toFixed(1) + '°C', name];
                    if (name === 'Wind Speed') return [value.toFixed(1) + ' km/h', name];
                    if (name === 'Humidity') return [value.toFixed(0) + '%', name];
                    return [value, name];
                  }}
                  labelFormatter={(value) => `Distance: ${value.toFixed(2)} km`}
                />
                <Legend />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="temperature"
                  stroke="#ff7f0e"
                  strokeWidth={2}
                  dot={false}
                  name="Temperature"
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="windSpeed"
                  stroke="#1f77b4"
                  strokeWidth={2}
                  dot={false}
                  name="Wind Speed"
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="humidity"
                  stroke="#2ca02c"
                  strokeWidth={1.5}
                  dot={false}
                  name="Humidity"
                  opacity={0.7}
                />
              </ComposedChart>
            </ResponsiveContainer>

            {/* Wind Direction Indicators */}
            <div style={{ marginTop: '16px', padding: '12px', background: '#f5f5f5', borderRadius: '4px' }}>
              <Text strong>Wind Direction Key Points:</Text>
              <Row gutter={8} style={{ marginTop: '8px' }}>
                {[0, Math.floor(chartData.length * 0.25), Math.floor(chartData.length * 0.5), Math.floor(chartData.length * 0.75), chartData.length - 1].map((idx) => {
                  const d = chartData[idx];
                  const windDir = d.fullData.windDirection || parameters.windDirection;
                  const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
                  const dirIndex = Math.round(((windDir % 360) / 22.5)) % 16;
                  const cumulativeDistance = chartData
                    .slice(0, idx + 1)
                    .reduce((sum, point) => sum + (point.speed * 15 / 3600), 0);

                  return (
                    <Col span={4} key={idx} style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: '24px', transform: `rotate(${windDir}deg)`, display: 'inline-block' }}>
                        ↓
                      </div>
                      <div style={{ fontSize: '12px' }}>{cumulativeDistance.toFixed(1)} km</div>
                      <div style={{ fontSize: '12px', fontWeight: 'bold' }}>{directions[dirIndex]} ({windDir.toFixed(0)}°)</div>
                    </Col>
                  );
                })}
              </Row>
            </div>
          </Card>

          {/* Pressure Chart */}
          <Card title="Atmospheric Pressure" style={{ marginBottom: '20px' }}>
            <ResponsiveContainer width="100%" height={200}>
              <ComposedChart
                data={chartData.map((d, idx) => {
                  const cumulativeDistance = chartData
                    .slice(0, idx + 1)
                    .reduce((sum, point) => sum + (point.speed * 15 / 3600), 0);

                  return {
                    distance: cumulativeDistance,
                    pressure: d.fullData.pressure || parameters.pressure
                  };
                })}
              >
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis
                  dataKey="distance"
                  label={{ value: 'Distance (km)', position: 'insideBottom', offset: -5 }}
                  tickFormatter={(value) => value.toFixed(1)}
                />
                <YAxis
                  label={{ value: 'Pressure (hPa)', angle: -90, position: 'insideLeft' }}
                  domain={['auto', 'auto']}
                />
                <Tooltip
                  formatter={(value) => [value.toFixed(1) + ' hPa', 'Pressure']}
                  labelFormatter={(value) => `Distance: ${value.toFixed(2)} km`}
                />
                <Area
                  type="monotone"
                  dataKey="pressure"
                  fill="#8884d8"
                  stroke="#8884d8"
                  fillOpacity={0.3}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </Card>
        </Tabs.TabPane>

        {/* Gradients Tab */}
        <Tabs.TabPane
          tab={
            <span>
              <RiseOutlined style={{ marginRight: '8px' }} />
              Gradients
            </span>
          }
          key="gradients"
        >
          {(() => {
            // Define gradient bins
            const gradientBins = [
              { label: '<-5%', min: -Infinity, max: -5, color: '#1890ff' },
              { label: '-5 to -2%', min: -5, max: -2, color: '#1890ff' },
              { label: '-2 to 0%', min: -2, max: 0, color: '#8c8c8c' },
              { label: '0-2%', min: 0, max: 2, color: '#8c8c8c' },
              { label: '2-5%', min: 2, max: 5, color: '#faad14' },
              { label: '5-8%', min: 5, max: 8, color: '#ff4d4f' },
              { label: '>8%', min: 8, max: Infinity, color: '#ff4d4f' }
            ];

            // Process gradient data into bins
            const gradientData = gradientBins.map(bin => {
              const intervalsInBin = chartData.filter(d => d.grade >= bin.min && d.grade < bin.max);
              const timeInBin = intervalsInBin.length * 15; // 15 seconds per interval
              const totalTime = chartData.length * 15;
              const timePercent = (timeInBin / totalTime) * 100;
              const avgPower = intervalsInBin.length > 0
                ? intervalsInBin.reduce((sum, d) => sum + d.power, 0) / intervalsInBin.length
                : 0;

              return {
                label: bin.label,
                timePercent: timePercent,
                avgPower: avgPower,
                color: bin.color,
                intervalCount: intervalsInBin.length,
                timeSeconds: timeInBin
              };
            });

            // Calculate summary metrics
            const descendIntervals = chartData.filter(d => d.grade < -2);
            const flatIntervals = chartData.filter(d => d.grade >= -2 && d.grade <= 2);
            const climbIntervals = chartData.filter(d => d.grade > 2);

            const avgClimbingPower = climbIntervals.length > 0
              ? climbIntervals.reduce((sum, d) => sum + d.power, 0) / climbIntervals.length
              : 0;
            const avgFlatPower = flatIntervals.length > 0
              ? flatIntervals.reduce((sum, d) => sum + d.power, 0) / flatIntervals.length
              : 0;

            const climbingTime = climbIntervals.length * 15; // seconds
            const descendingTime = descendIntervals.length * 15; // seconds

            const steepestClimb = Math.max(...chartData.map(d => d.grade));
            const steepestDescend = Math.min(...chartData.map(d => d.grade));

            const totalWeight = parameters.riderWeight + parameters.bikeWeight;
            const wkgClimbing = avgClimbingPower / totalWeight;
            const wkgFlat = avgFlatPower / totalWeight;

            return (
              <>
                {/* Summary Metrics */}
                <Card title="Gradient Summary" style={{ marginBottom: '20px' }}>
                  <Row gutter={16}>
                    <Col span={6}>
                      <Statistic
                        title="Avg Climbing Power"
                        value={avgClimbingPower.toFixed(0)}
                        suffix="W"
                        valueStyle={{ fontSize: '18px', color: '#ff4d4f' }}
                      />
                      <div style={{ fontSize: '12px', color: '#8c8c8c', marginTop: '4px' }}>
                        {wkgClimbing.toFixed(2)} W/kg
                      </div>
                    </Col>
                    <Col span={6}>
                      <Statistic
                        title="Avg Flat Power"
                        value={avgFlatPower.toFixed(0)}
                        suffix="W"
                        valueStyle={{ fontSize: '18px', color: '#8c8c8c' }}
                      />
                      <div style={{ fontSize: '12px', color: '#8c8c8c', marginTop: '4px' }}>
                        {wkgFlat.toFixed(2)} W/kg
                      </div>
                    </Col>
                    <Col span={6}>
                      <Statistic
                        title="Climbing Time"
                        value={formatTime(climbingTime)}
                        valueStyle={{ fontSize: '18px' }}
                      />
                      <div style={{ fontSize: '12px', color: '#8c8c8c', marginTop: '4px' }}>
                        Descending: {formatTime(descendingTime)}
                      </div>
                    </Col>
                    <Col span={6}>
                      <Statistic
                        title="Steepest Gradient"
                        value={`${steepestClimb > Math.abs(steepestDescend) ? '+' : ''}${steepestClimb > Math.abs(steepestDescend) ? steepestClimb.toFixed(1) : steepestDescend.toFixed(1)}%`}
                        valueStyle={{
                          fontSize: '18px',
                          color: steepestClimb > Math.abs(steepestDescend) ? '#ff4d4f' : '#1890ff'
                        }}
                      />
                      <div style={{ fontSize: '12px', color: '#8c8c8c', marginTop: '4px' }}>
                        {steepestClimb > Math.abs(steepestDescend) ? 'Climb' : 'Descent'}
                      </div>
                    </Col>
                  </Row>

                  <Row gutter={16} style={{ marginTop: '20px' }}>
                    <Col span={24}>
                      <div style={{ padding: '12px', background: '#f5f5f5', borderRadius: '4px' }}>
                        <Text strong>Power Comparison: </Text>
                        <Text>
                          Climbing power is{' '}
                          <span style={{ fontWeight: 'bold', color: avgClimbingPower > avgFlatPower ? '#52c41a' : '#ff4d4f' }}>
                            {((avgClimbingPower / avgFlatPower - 1) * 100).toFixed(1)}%{' '}
                            {avgClimbingPower > avgFlatPower ? 'higher' : 'lower'}
                          </span>
                          {' '}than flat power
                        </Text>
                      </div>
                    </Col>
                  </Row>
                </Card>

                {/* Gradient Distribution Chart */}
                <Card title="Gradient Distribution" style={{ marginBottom: '20px' }}>
                  <Text type="secondary" style={{ display: 'block', marginBottom: '16px' }}>
                    Time spent and average power across different gradient ranges. Background colors indicate terrain difficulty.
                  </Text>
                  <ResponsiveContainer width="100%" height={400}>
                    <ComposedChart
                      data={gradientData}
                      margin={{ top: 20, right: 60, bottom: 20, left: 60 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis
                        dataKey="label"
                        label={{ value: 'Gradient (%)', position: 'insideBottom', offset: -10 }}
                      />
                      <YAxis
                        yAxisId="left"
                        label={{ value: 'Time Spent (%)', angle: -90, position: 'insideLeft' }}
                        domain={[0, 'auto']}
                      />
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        label={{ value: 'Average Power (W)', angle: 90, position: 'insideRight' }}
                        domain={[0, 'auto']}
                      />
                      <Tooltip
                        formatter={(value, name, props) => {
                          if (name === 'Time %') {
                            return [
                              `${value.toFixed(1)}% (${formatTime(props.payload.timeSeconds)})`,
                              name
                            ];
                          }
                          if (name === 'Avg Power') {
                            return [value.toFixed(0) + ' W', name];
                          }
                          return [value, name];
                        }}
                      />
                      <Legend />

                      {/* Background colored bars for each gradient range */}
                      {gradientData.map((entry, index) => (
                        <Area
                          key={`bg-${index}`}
                          yAxisId="left"
                          type="monotone"
                          dataKey={() => 100}
                          fill={entry.color}
                          fillOpacity={0.1}
                          stroke="none"
                          stackId="background"
                        />
                      ))}

                      {/* Time percentage area chart (purple) */}
                      <Area
                        yAxisId="left"
                        type="monotone"
                        dataKey="timePercent"
                        fill="#9254de"
                        stroke="#722ed1"
                        fillOpacity={0.6}
                        strokeWidth={2}
                        name="Time %"
                      />

                      {/* Average power line (orange) */}
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="avgPower"
                        stroke="#fa8c16"
                        strokeWidth={3}
                        dot={{ fill: '#fa8c16', r: 5 }}
                        name="Avg Power"
                      />
                    </ComposedChart>
                  </ResponsiveContainer>

                  {/* Legend for gradient colors */}
                  <div style={{ marginTop: '16px', padding: '12px', background: '#f5f5f5', borderRadius: '4px' }}>
                    <Text strong>Terrain Classification:</Text>
                    <Row gutter={16} style={{ marginTop: '8px' }}>
                      <Col span={6}>
                        <div style={{ display: 'flex', alignItems: 'center' }}>
                          <div style={{ width: '20px', height: '20px', background: '#1890ff', marginRight: '8px', borderRadius: '2px' }} />
                          <Text>Descents (&lt;-2%)</Text>
                        </div>
                      </Col>
                      <Col span={6}>
                        <div style={{ display: 'flex', alignItems: 'center' }}>
                          <div style={{ width: '20px', height: '20px', background: '#8c8c8c', marginRight: '8px', borderRadius: '2px' }} />
                          <Text>Flat (-2% to 2%)</Text>
                        </div>
                      </Col>
                      <Col span={6}>
                        <div style={{ display: 'flex', alignItems: 'center' }}>
                          <div style={{ width: '20px', height: '20px', background: '#faad14', marginRight: '8px', borderRadius: '2px' }} />
                          <Text>Rolling (2-5%)</Text>
                        </div>
                      </Col>
                      <Col span={6}>
                        <div style={{ display: 'flex', alignItems: 'center' }}>
                          <div style={{ width: '20px', height: '20px', background: '#ff4d4f', marginRight: '8px', borderRadius: '2px' }} />
                          <Text>Climbs (&gt;5%)</Text>
                        </div>
                      </Col>
                    </Row>
                  </div>
                </Card>

                {/* Detailed Breakdown Table */}
                <Card title="Detailed Breakdown" style={{ marginBottom: '20px' }}>
                  <Row gutter={16}>
                    {gradientData.map((bin, index) => (
                      <Col span={6} key={index} style={{ marginBottom: '16px' }}>
                        <Card
                          size="small"
                          style={{
                            borderLeft: `4px solid ${bin.color}`,
                            background: bin.timePercent > 0 ? '#fafafa' : '#f0f0f0'
                          }}
                        >
                          <Text strong style={{ fontSize: '14px' }}>{bin.label}</Text>
                          <div style={{ marginTop: '8px' }}>
                            <Text style={{ fontSize: '12px', color: '#8c8c8c' }}>Time: </Text>
                            <Text style={{ fontSize: '12px', fontWeight: 'bold' }}>
                              {bin.timePercent.toFixed(1)}%
                            </Text>
                          </div>
                          <div>
                            <Text style={{ fontSize: '12px', color: '#8c8c8c' }}>Duration: </Text>
                            <Text style={{ fontSize: '12px' }}>{formatTime(bin.timeSeconds)}</Text>
                          </div>
                          <div>
                            <Text style={{ fontSize: '12px', color: '#8c8c8c' }}>Avg Power: </Text>
                            <Text style={{ fontSize: '12px', fontWeight: 'bold' }}>
                              {bin.avgPower > 0 ? `${bin.avgPower.toFixed(0)} W` : 'N/A'}
                            </Text>
                          </div>
                        </Card>
                      </Col>
                    ))}
                  </Row>
                </Card>
              </>
            );
          })()}
        </Tabs.TabPane>

        {/* Yaw Angle Analysis Tab */}
        <Tabs.TabPane
          tab={
            <span>
              <CompassOutlined style={{ marginRight: '8px' }} />
              Yaw Angles
            </span>
          }
          key="yaw"
        >
          {(() => {
            // Helper function to normalize angle to -180 to +180 range
            const normalizeAngle = (angle) => {
              let normalized = angle % 360;
              if (normalized > 180) normalized -= 360;
              if (normalized < -180) normalized += 360;
              return normalized;
            };

            // Calculate yaw angle for each interval
            const yawData = chartData.map(d => {
              const heading = d.fullData.heading || 0;
              const windDirection = d.fullData.windDirection || parameters.windDirection;
              // Yaw angle = difference between wind direction and heading
              const rawYaw = windDirection - heading;
              const yaw = normalizeAngle(rawYaw);

              return {
                yaw: yaw,
                cda: d.cda,
                power: d.power,
                speed: d.speed
              };
            });

            // Create yaw angle bins (10° increments from -180° to +180°)
            const yawBins = [];
            for (let angle = -180; angle < 180; angle += 10) {
              yawBins.push({
                label: `${angle}° to ${angle + 10}°`,
                midpoint: angle + 5,
                min: angle,
                max: angle + 10
              });
            }

            // Process yaw data into bins
            const yawDistribution = yawBins.map(bin => {
              const intervalsInBin = yawData.filter(d => d.yaw >= bin.min && d.yaw < bin.max);
              const timeInBin = intervalsInBin.length * 15; // 15 seconds per interval
              const totalTime = yawData.length * 15;
              const timePercent = (timeInBin / totalTime) * 100;
              const avgCdA = intervalsInBin.length > 0
                ? intervalsInBin.reduce((sum, d) => sum + d.cda, 0) / intervalsInBin.length
                : null;

              return {
                label: bin.label,
                midpoint: bin.midpoint,
                timePercent: timePercent,
                avgCdA: avgCdA,
                intervalCount: intervalsInBin.length,
                timeSeconds: timeInBin
              };
            });

            // Calculate summary metrics
            // Most common yaw angle range (bin with highest time %)
            const mostCommonBin = yawDistribution.reduce((max, bin) =>
              bin.timePercent > max.timePercent ? bin : max
            , { timePercent: 0 });

            // CdA at 0° (headwind/tailwind) - average of -5° to +5°
            const headwindTailwindIntervals = yawData.filter(d => Math.abs(d.yaw) <= 5);
            const cdaAt0 = headwindTailwindIntervals.length > 0
              ? headwindTailwindIntervals.reduce((sum, d) => sum + d.cda, 0) / headwindTailwindIntervals.length
              : null;

            // CdA at ±90° (crosswind) - average of 85° to 95° and -95° to -85°
            const crosswindIntervals = yawData.filter(d =>
              (Math.abs(d.yaw) >= 85 && Math.abs(d.yaw) <= 95)
            );
            const cdaAt90 = crosswindIntervals.length > 0
              ? crosswindIntervals.reduce((sum, d) => sum + d.cda, 0) / crosswindIntervals.length
              : null;

            // Crosswind sensitivity score: (CdA at 90° - CdA at 0°) / CdA at 0° * 100
            const crosswindSensitivity = (cdaAt0 && cdaAt90)
              ? ((cdaAt90 - cdaAt0) / cdaAt0) * 100
              : null;

            // Get overall average CdA for comparison
            const overallAvgCdA = yawData.reduce((sum, d) => sum + d.cda, 0) / yawData.length;

            return (
              <>
                {/* Explanation Card */}
                <Card
                  title={
                    <span>
                      <InfoCircleOutlined style={{ marginRight: '8px', color: '#1890ff' }} />
                      What is Yaw Angle?
                    </span>
                  }
                  style={{ marginBottom: '20px', background: '#f0f7ff', borderColor: '#91d5ff' }}
                >
                  <Text>
                    <strong>Yaw angle</strong> is the angle between the wind direction and your direction of travel (heading).
                    It helps understand how crosswinds affect your aerodynamic drag (CdA).
                  </Text>
                  <ul style={{ marginTop: '12px', marginBottom: '8px' }}>
                    <li><strong>0°</strong>: Pure headwind or tailwind</li>
                    <li><strong>±90°</strong>: Pure crosswind (wind from the side)</li>
                    <li><strong>Positive angles</strong>: Wind from the right</li>
                    <li><strong>Negative angles</strong>: Wind from the left</li>
                  </ul>
                  <Text type="secondary">
                    A bike with good aerodynamic stability will have consistent CdA across different yaw angles.
                  </Text>
                </Card>

                {/* Summary Metrics */}
                <Card title="Yaw Angle Summary" style={{ marginBottom: '20px' }}>
                  <Row gutter={16}>
                    <Col span={6}>
                      <Statistic
                        title="Most Common Yaw"
                        value={`${mostCommonBin.midpoint}°`}
                        valueStyle={{ fontSize: '18px', color: '#1890ff' }}
                      />
                      <div style={{ fontSize: '12px', color: '#8c8c8c', marginTop: '4px' }}>
                        {mostCommonBin.timePercent.toFixed(1)}% of ride
                      </div>
                    </Col>
                    <Col span={6}>
                      <Statistic
                        title="CdA at 0° (Head/Tail)"
                        value={cdaAt0 ? cdaAt0.toFixed(4) : 'N/A'}
                        suffix="m²"
                        valueStyle={{ fontSize: '18px' }}
                      />
                      <div style={{ fontSize: '12px', color: '#8c8c8c', marginTop: '4px' }}>
                        {cdaAt0 && ((cdaAt0 / overallAvgCdA - 1) * 100).toFixed(1)}% vs avg
                      </div>
                    </Col>
                    <Col span={6}>
                      <Statistic
                        title="CdA at ±90° (Cross)"
                        value={cdaAt90 ? cdaAt90.toFixed(4) : 'N/A'}
                        suffix="m²"
                        valueStyle={{ fontSize: '18px' }}
                      />
                      <div style={{ fontSize: '12px', color: '#8c8c8c', marginTop: '4px' }}>
                        {cdaAt90 && ((cdaAt90 / overallAvgCdA - 1) * 100).toFixed(1)}% vs avg
                      </div>
                    </Col>
                    <Col span={6}>
                      <Statistic
                        title="Crosswind Sensitivity"
                        value={crosswindSensitivity !== null ? `${crosswindSensitivity > 0 ? '+' : ''}${crosswindSensitivity.toFixed(1)}%` : 'N/A'}
                        valueStyle={{
                          fontSize: '18px',
                          color: crosswindSensitivity !== null
                            ? (Math.abs(crosswindSensitivity) < 5 ? '#52c41a' : Math.abs(crosswindSensitivity) < 10 ? '#faad14' : '#ff4d4f')
                            : '#8c8c8c'
                        }}
                      />
                      <div style={{ fontSize: '12px', color: '#8c8c8c', marginTop: '4px' }}>
                        {crosswindSensitivity !== null && Math.abs(crosswindSensitivity) < 5 && 'Excellent stability'}
                        {crosswindSensitivity !== null && Math.abs(crosswindSensitivity) >= 5 && Math.abs(crosswindSensitivity) < 10 && 'Good stability'}
                        {crosswindSensitivity !== null && Math.abs(crosswindSensitivity) >= 10 && 'Sensitive to crosswinds'}
                      </div>
                    </Col>
                  </Row>

                  <Row gutter={16} style={{ marginTop: '20px' }}>
                    <Col span={24}>
                      <div style={{ padding: '12px', background: '#f5f5f5', borderRadius: '4px' }}>
                        <Text strong>Analysis: </Text>
                        <Text>
                          {crosswindSensitivity !== null && crosswindSensitivity > 0 && (
                            <>Your CdA increases by {crosswindSensitivity.toFixed(1)}% in crosswinds compared to headwinds/tailwinds. </>
                          )}
                          {crosswindSensitivity !== null && crosswindSensitivity < 0 && (
                            <>Interestingly, your CdA is {Math.abs(crosswindSensitivity).toFixed(1)}% better in crosswinds. </>
                          )}
                          {crosswindSensitivity === null && (
                            <>Not enough data in headwind and crosswind conditions to calculate sensitivity. </>
                          )}
                          Overall average CdA: {overallAvgCdA.toFixed(4)} m²
                        </Text>
                      </div>
                    </Col>
                  </Row>
                </Card>

                {/* Yaw Angle Distribution Chart */}
                <Card title="Yaw Angle Distribution" style={{ marginBottom: '20px' }}>
                  <Text type="secondary" style={{ display: 'block', marginBottom: '16px' }}>
                    Time spent and average CdA across different yaw angles. Negative angles = wind from left, Positive = wind from right.
                  </Text>
                  <ResponsiveContainer width="100%" height={400}>
                    <ComposedChart
                      data={yawDistribution}
                      margin={{ top: 20, right: 60, bottom: 20, left: 60 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis
                        dataKey="midpoint"
                        label={{ value: 'Yaw Angle (°)', position: 'insideBottom', offset: -10 }}
                        domain={[-180, 180]}
                        ticks={[-180, -135, -90, -45, 0, 45, 90, 135, 180]}
                      />
                      <YAxis
                        yAxisId="left"
                        label={{ value: 'Time Spent (%)', angle: -90, position: 'insideLeft' }}
                        domain={[0, 'auto']}
                      />
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        label={{ value: 'Average CdA (m²)', angle: 90, position: 'insideRight' }}
                        domain={['auto', 'auto']}
                      />
                      <Tooltip
                        formatter={(value, name, props) => {
                          if (name === 'Time %') {
                            return [
                              `${value.toFixed(1)}% (${formatTime(props.payload.timeSeconds)})`,
                              name
                            ];
                          }
                          if (name === 'Avg CdA') {
                            return value !== null ? [value.toFixed(4) + ' m²', name] : ['No data', name];
                          }
                          return [value, name];
                        }}
                        labelFormatter={(value) => `Yaw Angle: ${value.toFixed(0)}°`}
                      />
                      <Legend />

                      {/* Reference lines for key yaw angles */}
                      <Line
                        yAxisId="left"
                        type="monotone"
                        dataKey={() => 0}
                        stroke="#d9d9d9"
                        strokeWidth={1}
                        strokeDasharray="5 5"
                        dot={false}
                        legendType="none"
                      />

                      {/* Time percentage area chart (purple) */}
                      <Area
                        yAxisId="left"
                        type="monotone"
                        dataKey="timePercent"
                        fill="#9254de"
                        stroke="#722ed1"
                        fillOpacity={0.6}
                        strokeWidth={2}
                        name="Time %"
                      />

                      {/* Average CdA line (orange/red) */}
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="avgCdA"
                        stroke="#ff4d4f"
                        strokeWidth={3}
                        dot={{ fill: '#ff4d4f', r: 4 }}
                        connectNulls={true}
                        name="Avg CdA"
                      />
                    </ComposedChart>
                  </ResponsiveContainer>

                  {/* Key Yaw Angles Reference */}
                  <div style={{ marginTop: '16px', padding: '12px', background: '#f5f5f5', borderRadius: '4px' }}>
                    <Text strong>Key Yaw Angles:</Text>
                    <Row gutter={16} style={{ marginTop: '8px' }}>
                      <Col span={6}>
                        <Text><strong>0°:</strong> Headwind/Tailwind</Text>
                      </Col>
                      <Col span={6}>
                        <Text><strong>±45°:</strong> Quartering wind</Text>
                      </Col>
                      <Col span={6}>
                        <Text><strong>±90°:</strong> Pure crosswind</Text>
                      </Col>
                      <Col span={6}>
                        <Text><strong>±180°:</strong> Reverse direction</Text>
                      </Col>
                    </Row>
                  </div>
                </Card>

                {/* Yaw Angle Bins Breakdown */}
                <Card title="Detailed Yaw Distribution" style={{ marginBottom: '20px' }}>
                  <Row gutter={[16, 16]}>
                    {yawDistribution.filter(bin => bin.timePercent > 0.5).map((bin, index) => (
                      <Col span={6} key={index}>
                        <Card
                          size="small"
                          style={{
                            borderLeft: `4px solid ${
                              Math.abs(bin.midpoint) < 30 ? '#52c41a' :
                              Math.abs(bin.midpoint) < 60 ? '#1890ff' :
                              Math.abs(bin.midpoint) < 120 ? '#faad14' :
                              '#ff4d4f'
                            }`,
                            background: '#fafafa'
                          }}
                        >
                          <Text strong style={{ fontSize: '14px' }}>{bin.midpoint}°</Text>
                          <div style={{ marginTop: '8px' }}>
                            <Text style={{ fontSize: '12px', color: '#8c8c8c' }}>Time: </Text>
                            <Text style={{ fontSize: '12px', fontWeight: 'bold' }}>
                              {bin.timePercent.toFixed(1)}%
                            </Text>
                          </div>
                          <div>
                            <Text style={{ fontSize: '12px', color: '#8c8c8c' }}>Duration: </Text>
                            <Text style={{ fontSize: '12px' }}>{formatTime(bin.timeSeconds)}</Text>
                          </div>
                          <div>
                            <Text style={{ fontSize: '12px', color: '#8c8c8c' }}>Avg CdA: </Text>
                            <Text style={{ fontSize: '12px', fontWeight: 'bold' }}>
                              {bin.avgCdA !== null ? bin.avgCdA.toFixed(4) : 'N/A'}
                            </Text>
                          </div>
                        </Card>
                      </Col>
                    ))}
                  </Row>
                  {yawDistribution.filter(bin => bin.timePercent > 0.5).length === 0 && (
                    <div style={{ textAlign: 'center', padding: '20px', color: '#8c8c8c' }}>
                      <Text>No significant yaw angle data to display (all bins &lt; 0.5% time)</Text>
                    </div>
                  )}
                </Card>
              </>
            );
          })()}
        </Tabs.TabPane>

        {/* Power Analysis Tab */}
        <Tabs.TabPane
          tab={
            <span>
              <ThunderboltOutlined style={{ marginRight: '8px' }} />
              Power Analysis
            </span>
          }
          key="power"
        >
          <Card title="Detailed Power Analysis" style={{ marginBottom: '20px' }}>
            <div style={{ padding: '40px', textAlign: 'center', color: '#8c8c8c' }}>
              <ThunderboltOutlined style={{ fontSize: '48px', marginBottom: '16px' }} />
              <Title level={4}>Power Analysis</Title>
              <Text>
                Detailed training metrics including power curves, zones distribution, and performance analysis will be displayed here.
              </Text>
            </div>
          </Card>
        </Tabs.TabPane>

        {/* Segments Tab */}
        <Tabs.TabPane
          tab={
            <span>
              <FlagOutlined style={{ marginRight: '8px' }} />
              Segments
            </span>
          }
          key="segments"
        >
          <Card title="Lap & Segment Comparison" style={{ marginBottom: '20px' }}>
            <div style={{ padding: '40px', textAlign: 'center', color: '#8c8c8c' }}>
              <FlagOutlined style={{ fontSize: '48px', marginBottom: '16px' }} />
              <Title level={4}>Segment Analysis</Title>
              <Text>
                Comparison table for laps and selected segments with detailed performance metrics will be displayed here.
              </Text>
            </div>
          </Card>
        </Tabs.TabPane>
          </Tabs>
        </Col>
      </Row>

    </div>
  );
}

export default Results;
