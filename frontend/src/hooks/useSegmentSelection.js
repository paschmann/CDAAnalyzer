import { useState } from 'react';

/**
 * Custom hook to manage segment selection on charts
 */
function useSegmentSelection(chartData, parameters) {
  const [segmentSelection, setSegmentSelection] = useState({
    startIndex: null,
    endIndex: null,
    isSelecting: false
  });
  const [selectedSegment, setSelectedSegment] = useState(null);
  const [snapshotData, setSnapshotData] = useState(null);

  const handleChartMouseDown = (e) => {
    if (e && e.activeTooltipIndex !== undefined) {
      setSegmentSelection({
        startIndex: e.activeTooltipIndex,
        endIndex: e.activeTooltipIndex,
        isSelecting: true
      });
    }
  };

  const handleChartMouseMove = (e) => {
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

    const startTime = segmentData[0]?.time || startIdx;
    const endTime = segmentData[segmentData.length - 1]?.time || endIdx;

    setSnapshotData({
      time: `${startTime}-${endTime}`,
      cda: avgCda,
      speed: avgSpeed,
      power: avgPower,
      altitude: avgAltitude,
      grade: avgGrade,
      P_aero: avgPAero,
      P_rolling: avgPRolling,
      P_gravity: avgPGravity,
      airDensity: avgAirDensity,
      temperature: parameters.temperature,
      pressure: parameters.pressure,
      humidity: parameters.humidity,
      windSpeed: parameters.windSpeed,
      windDirection: parameters.windDirection,
      isSegment: true
    });
  };

  const resetSelection = () => {
    setSelectedSegment(null);
    setSnapshotData(null);
    setSegmentSelection({
      startIndex: null,
      endIndex: null,
      isSelecting: false
    });
  };

  return {
    segmentSelection,
    selectedSegment,
    snapshotData,
    setSnapshotData,
    setSelectedSegment,
    handleChartMouseDown,
    handleChartMouseMove,
    handleChartMouseUp,
    calculateSegmentAverages,
    resetSelection
  };
}

export default useSegmentSelection;
