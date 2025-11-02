import React, { useState } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { Layout } from 'antd';
import 'antd/dist/reset.css';
import './App.css';

import Upload from './pages/Upload';
import Results from './pages/Results';

const { Header, Content, Footer } = Layout;

function App() {
  const [analysisResults, setAnalysisResults] = useState(null);

  return (
    <Router>
      <Layout style={{ minHeight: '100vh' }}>
        <Header style={{
          background: '#001529',
          padding: '0 50px',
          display: 'flex',
          alignItems: 'center'
        }}>
          <div style={{ color: 'white', fontSize: '24px', fontWeight: 'bold' }}>
            CDA Analyzer
          </div>
        </Header>
        <Content style={{ padding: '50px' }}>
          <Routes>
            <Route
              path="/"
              element={<Upload setAnalysisResults={setAnalysisResults} />}
            />
            <Route
              path="/results"
              element={<Results analysisResults={analysisResults} setAnalysisResults={setAnalysisResults} />}
            />
          </Routes>
        </Content>
        <Footer style={{ textAlign: 'center' }}>
          CDA Analyzer © 2024 - Analyze your cycling aerodynamics
        </Footer>
      </Layout>
    </Router>
  );
}

export default App;
