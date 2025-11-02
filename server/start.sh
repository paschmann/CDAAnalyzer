#!/bin/bash

# Backend Server Startup Script

echo "================================="
echo "CDA Analyzer - Backend Server"
echo "================================="
echo ""

# Check if we're in the server directory
if [ ! -f "server.js" ]; then
    echo "Error: Please run this script from the server directory"
    exit 1
fi

# Kill any process running on port 8000
echo "Checking for existing processes on port 8000..."
PID=$(lsof -ti:8000)
if [ ! -z "$PID" ]; then
    echo "Found process $PID on port 8000. Killing it..."
    kill -9 $PID 2>/dev/null
    sleep 1
    echo "Process killed."
fi

# Check if .env file exists
if [ ! -f ".env" ]; then
    echo "Warning: .env file not found. Creating from .env.example..."
    cp .env.example .env
    echo "Please edit .env file and add your OpenWeather API key"
fi

# Check if node_modules exists
if [ ! -d "node_modules" ]; then
    echo "node_modules not found. Installing dependencies..."
    npm install
fi

echo ""
echo "Starting backend server..."
echo "Port: 8000"
echo "Press Ctrl+C to stop the server"
echo ""

# Start the server
npm run dev
