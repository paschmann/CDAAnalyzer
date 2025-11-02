import React from 'react';
import { Card, Select, Space, Typography } from 'antd';

const { Text } = Typography;

function LapSelector({ laps, selectedLap, onLapChange }) {
  if (!laps || laps.length <= 1) {
    return null;
  }

  return (
    <Card title="Lap Selector" style={{ marginBottom: '20px' }}>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Text type="secondary">
          This activity contains {laps.length} laps. Select a specific lap to view detailed analysis for that segment.
        </Text>
        <Select
          value={selectedLap}
          onChange={onLapChange}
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
  );
}

export default LapSelector;
