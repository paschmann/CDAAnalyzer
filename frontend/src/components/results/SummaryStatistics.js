import React from 'react';
import { Card, Row, Col, Statistic } from 'antd';

function SummaryStatistics({ summary }) {
  return (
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
  );
}

export default SummaryStatistics;
