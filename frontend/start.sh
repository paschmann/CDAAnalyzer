#!/bin/bash

# Frontend Startup Script

echo "================================="
echo "CDA Analyzer - Frontend"
echo "================================="
echo ""

# Check if we're in the frontend directory
if [ ! -f "package.json" ] || [ ! -d "src" ]; then
    echo "Error: Please run this script from the frontend directory"
    exit 1
fi

# Kill any process running on port 3000
echo "Checking for existing processes on port 3000..."
PID=$(lsof -ti:3000)
if [ ! -z "$PID" ]; then
    echo "Found process $PID on port 3000. Killing it..."
    kill -9 $PID 2>/dev/null
    sleep 1
    echo "Process killed."
fi

# Check if node_modules exists
if [ ! -d "node_modules" ]; then
    echo "node_modules not found. Installing dependencies..."
    npm install
fi

echo ""
echo "Starting frontend development server..."
echo "Port: 3000"
echo "The browser will open automatically"
echo "Press Ctrl+C to stop the server"
echo ""

# Start the development server
npm start
