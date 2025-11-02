import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Upload as AntUpload,
  Button,
  Form,
  InputNumber,
  Select,
  Card,
  message,
  Spin,
  Row,
  Col,
  Divider,
  Collapse,
  Checkbox,
  Alert
} from 'antd';
import { InboxOutlined, UploadOutlined } from '@ant-design/icons';
import axios from 'axios';

const { Dragger } = AntUpload;
const { Option } = Select;
const { Panel } = Collapse;

function Upload({ setAnalysisResults }) {
  const [form] = Form.useForm();
  const [fileList, setFileList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [useWeatherAPI, setUseWeatherAPI] = useState(false);
  const navigate = useNavigate();

  const onFinish = async (values) => {
    if (fileList.length === 0) {
      message.error('Please upload a FIT file');
      return;
    }

    setLoading(true);

    try {
      const formData = new FormData();
      formData.append('fitFile', fileList[0]);

      // Add all form values to formData
      Object.keys(values).forEach(key => {
        if (values[key] !== undefined && values[key] !== null) {
          formData.append(key, values[key]);
        }
      });

      const response = await axios.post('/api/v1/analyze', formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });

      if (response.data.status === 'success') {
        message.success('Analysis complete!');
        setAnalysisResults(response.data.data);
        navigate('/results');
      } else {
        message.error('Analysis failed: ' + response.data.message);
      }
    } catch (error) {
      console.error('Upload error:', error);
      message.error('Error analyzing file: ' + (error.response?.data?.message || error.message));
    } finally {
      setLoading(false);
    }
  };

  const uploadProps = {
    onRemove: (file) => {
      const index = fileList.indexOf(file);
      const newFileList = fileList.slice();
      newFileList.splice(index, 1);
      setFileList(newFileList);
    },
    beforeUpload: (file) => {
      const isFit = file.name.toLowerCase().endsWith('.fit');
      if (!isFit) {
        message.error('You can only upload FIT files!');
        return false;
      }
      setFileList([file]);
      return false;
    },
    fileList,
    maxCount: 1,
  };

  return (
    <div className="upload-container">
      <Card title="Upload FIT File for CDA Analysis" bordered={false}>
        <Spin spinning={loading} tip="Analyzing your ride...">
          <Form
            form={form}
            layout="vertical"
            onFinish={onFinish}
            initialValues={{
              riderWeight: 75,
              bikeWeight: 8,
              roadSurface: 'asphalt',
              drivetrainLoss: 3,
            }}
          >
            <Dragger {...uploadProps} className="upload-dragger">
              <p className="ant-upload-drag-icon">
                <InboxOutlined />
              </p>
              <p className="ant-upload-text">Click or drag FIT file to this area to upload</p>
              <p className="ant-upload-hint">
                Upload your cycling activity FIT file for aerodynamic analysis
              </p>
            </Dragger>

            <Divider>Required Parameters</Divider>

            <Row gutter={16}>
              <Col span={12}>
                <Form.Item
                  label="Rider Weight (kg)"
                  name="riderWeight"
                  rules={[{ required: true, message: 'Please input rider weight' }]}
                >
                  <InputNumber
                    min={40}
                    max={150}
                    step={0.1}
                    style={{ width: '100%' }}
                  />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item
                  label="Bike Weight (kg)"
                  name="bikeWeight"
                  rules={[{ required: true, message: 'Please input bike weight' }]}
                >
                  <InputNumber
                    min={3}
                    max={20}
                    step={0.1}
                    style={{ width: '100%' }}
                  />
                </Form.Item>
              </Col>
            </Row>

            <Form.Item
              label="Road Surface Type"
              name="roadSurface"
              rules={[{ required: true, message: 'Please select road surface' }]}
            >
              <Select>
                <Option value="smooth_asphalt">Smooth Asphalt (CRR: 0.003)</Option>
                <Option value="asphalt">Regular Asphalt (CRR: 0.004)</Option>
                <Option value="rough_asphalt">Rough Asphalt (CRR: 0.006)</Option>
                <Option value="concrete">Concrete (CRR: 0.005)</Option>
                <Option value="gravel">Gravel (CRR: 0.008)</Option>
                <Option value="dirt">Dirt (CRR: 0.010)</Option>
              </Select>
            </Form.Item>

            <Row gutter={16}>
              <Col span={12}>
                <Form.Item
                  label="Drivetrain Loss (%)"
                  name="drivetrainLoss"
                  rules={[{ required: true, message: 'Please input drivetrain loss' }]}
                  tooltip="Typical values: 2-3% for well-maintained chain drive, 1-2% for belt drive, 3-5% for dirty/worn chain"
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
              <Col span={12}>
                <Form.Item
                  label="FTP (Watts)"
                  name="ftp"
                  tooltip="Functional Threshold Power - optional, enables TSS and IF calculations"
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

            <Collapse ghost>
              <Panel header="Advanced Parameters (Optional)" key="1">
                <Form.Item
                  name="useWeatherAPI"
                  valuePropName="checked"
                >
                  <Checkbox onChange={(e) => setUseWeatherAPI(e.target.checked)}>
                    Query Weather API for historical conditions
                  </Checkbox>
                </Form.Item>

                {useWeatherAPI && (
                  <Alert
                    message="Weather API Enabled"
                    description="The system will query weather data every 15 minutes throughout your ride using the actual timestamps. This provides accurate wind, temperature, pressure, and humidity data for each segment of your ride."
                    type="info"
                    showIcon
                    style={{ marginBottom: 16 }}
                  />
                )}

                <Row gutter={16}>
                  <Col span={12}>
                    <Form.Item
                      label="Custom CRR (Coefficient of Rolling Resistance)"
                      name="crr"
                      tooltip="Leave empty to use default based on road surface"
                    >
                      <InputNumber
                        min={0.001}
                        max={0.02}
                        step={0.0001}
                        style={{ width: '100%' }}
                      />
                    </Form.Item>
                  </Col>
                  <Col span={12}>
                    <Form.Item
                      label="Temperature (°C)"
                      name="temperature"
                      tooltip={useWeatherAPI ? "Disabled - using Weather API" : "Leave empty to fetch from weather API"}
                    >
                      <InputNumber
                        min={-20}
                        max={50}
                        step={0.1}
                        style={{ width: '100%' }}
                        disabled={useWeatherAPI}
                      />
                    </Form.Item>
                  </Col>
                </Row>

                <Row gutter={16}>
                  <Col span={12}>
                    <Form.Item
                      label="Wind Speed (km/h)"
                      name="windSpeed"
                      tooltip={useWeatherAPI ? "Disabled - using Weather API" : "Leave empty to fetch from weather API"}
                    >
                      <InputNumber
                        min={0}
                        max={100}
                        step={0.1}
                        style={{ width: '100%' }}
                        disabled={useWeatherAPI}
                      />
                    </Form.Item>
                  </Col>
                  <Col span={12}>
                    <Form.Item
                      label="Wind Direction (degrees)"
                      name="windDirection"
                      tooltip={useWeatherAPI ? "Disabled - using Weather API" : "0 = headwind, 180 = tailwind. Leave empty to fetch from weather API"}
                    >
                      <InputNumber
                        min={0}
                        max={360}
                        step={1}
                        style={{ width: '100%' }}
                        disabled={useWeatherAPI}
                      />
                    </Form.Item>
                  </Col>
                </Row>

                <Row gutter={16}>
                  <Col span={12}>
                    <Form.Item
                      label="Humidity (%)"
                      name="humidity"
                      tooltip={useWeatherAPI ? "Disabled - using Weather API" : "Leave empty to fetch from weather API"}
                    >
                      <InputNumber
                        min={0}
                        max={100}
                        step={1}
                        style={{ width: '100%' }}
                        disabled={useWeatherAPI}
                      />
                    </Form.Item>
                  </Col>
                  <Col span={12}>
                    <Form.Item
                      label="Pressure (hPa)"
                      name="pressure"
                      tooltip={useWeatherAPI ? "Disabled - using Weather API" : "Leave empty to fetch from weather API"}
                    >
                      <InputNumber
                        min={900}
                        max={1100}
                        step={0.1}
                        style={{ width: '100%' }}
                        disabled={useWeatherAPI}
                      />
                    </Form.Item>
                  </Col>
                </Row>
              </Panel>
            </Collapse>

            <Form.Item style={{ marginTop: '24px' }}>
              <Button
                type="primary"
                htmlType="submit"
                icon={<UploadOutlined />}
                size="large"
                block
                disabled={fileList.length === 0}
              >
                Analyze FIT File
              </Button>
            </Form.Item>
          </Form>
        </Spin>
      </Card>
    </div>
  );
}

export default Upload;
