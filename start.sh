#!/bin/bash

# CDA Analyzer Startup Script (Both Services)

echo "================================="
echo "CDA Analyzer - Full Stack Startup"
echo "================================="
echo ""

# Check if we're in the right directory
if [ ! -d "server" ] || [ ! -d "frontend" ]; then
    echo "Error: Please run this script from the BBSClone directory"
    exit 1
fi

# Kill any existing processes on ports 8000 and 3000
echo "Checking for existing processes..."
BACKEND_PID=$(lsof -ti:8000)
if [ ! -z "$BACKEND_PID" ]; then
    echo "Killing process on port 8000..."
    kill -9 $BACKEND_PID 2>/dev/null
fi

FRONTEND_PID=$(lsof -ti:3000)
if [ ! -z "$FRONTEND_PID" ]; then
    echo "Killing process on port 3000..."
    kill -9 $FRONTEND_PID 2>/dev/null
fi

sleep 1

# Function to cleanup on exit
cleanup() {
    echo ""
    echo "Shutting down services..."
    kill $BACKEND_PID 2>/dev/null
    kill $FRONTEND_PID 2>/dev/null
    exit 0
}

trap cleanup INT TERM

# Start backend
echo ""
echo "Starting backend server on port 8000..."
cd server
node server.js &
BACKEND_PID=$!
cd ..

# Wait for backend to start
sleep 2

# Start frontend
echo "Starting frontend on port 3000..."
cd frontend
npm start &
FRONTEND_PID=$!
cd ..

echo ""
echo "================================="
echo "CDA Analyzer is running!"
echo "================================="
echo "Backend:  http://localhost:8000"
echo "Frontend: http://localhost:3000"
echo ""
echo "TIP: You can also start services separately:"
echo "  Backend:  cd server && ./start.sh"
echo "  Frontend: cd frontend && ./start.sh"
echo ""
echo "Press Ctrl+C to stop all services"
echo ""

# Wait for user interrupt
wait
