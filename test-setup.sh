#!/bin/bash

# Setup Test Script - Verify CDA Analyzer installation

echo "================================="
echo "CDA Analyzer - Setup Test"
echo "================================="
echo ""

ERRORS=0

# Check Node.js
echo "Checking Node.js..."
if command -v node &> /dev/null; then
    NODE_VERSION=$(node -v)
    echo "✓ Node.js installed: $NODE_VERSION"
else
    echo "✗ Node.js not found! Please install Node.js v14 or higher"
    ERRORS=$((ERRORS + 1))
fi

# Check npm
echo ""
echo "Checking npm..."
if command -v npm &> /dev/null; then
    NPM_VERSION=$(npm -v)
    echo "✓ npm installed: $NPM_VERSION"
else
    echo "✗ npm not found! Please install npm"
    ERRORS=$((ERRORS + 1))
fi

# Check backend dependencies
echo ""
echo "Checking backend setup..."
if [ -d "server/node_modules" ]; then
    echo "✓ Backend dependencies installed"
else
    echo "⚠ Backend dependencies not installed"
    echo "  Run: cd server && npm install"
    ERRORS=$((ERRORS + 1))
fi

# Check backend .env
if [ -f "server/.env" ]; then
    echo "✓ Backend .env file exists"

    # Check for API key
    if grep -q "OPENWEATHER_API_KEY=your_api_key_here" server/.env; then
        echo "⚠ OpenWeather API key not configured (will use defaults)"
        echo "  Edit server/.env and add your API key for weather data"
    else
        echo "✓ OpenWeather API key configured"
    fi
else
    echo "⚠ Backend .env file missing"
    echo "  Run: cp server/.env.example server/.env"
fi

# Check frontend dependencies
echo ""
echo "Checking frontend setup..."
if [ -d "frontend/node_modules" ]; then
    echo "✓ Frontend dependencies installed"
else
    echo "⚠ Frontend dependencies not installed"
    echo "  Run: cd frontend && npm install"
    ERRORS=$((ERRORS + 1))
fi

# Check startup scripts
echo ""
echo "Checking startup scripts..."
if [ -x "start.sh" ]; then
    echo "✓ Main startup script is executable"
else
    echo "⚠ Main startup script not executable"
    echo "  Run: chmod +x start.sh"
fi

if [ -x "server/start.sh" ]; then
    echo "✓ Backend startup script is executable"
else
    echo "⚠ Backend startup script not executable"
    echo "  Run: chmod +x server/start.sh"
fi

if [ -x "frontend/start.sh" ]; then
    echo "✓ Frontend startup script is executable"
else
    echo "⚠ Frontend startup script not executable"
    echo "  Run: chmod +x frontend/start.sh"
fi

# Check ports
echo ""
echo "Checking ports..."
PORT_8000=$(lsof -ti:8000)
PORT_3000=$(lsof -ti:3000)

if [ -z "$PORT_8000" ]; then
    echo "✓ Port 8000 is available (backend)"
else
    echo "⚠ Port 8000 is in use (will be killed by startup script)"
fi

if [ -z "$PORT_3000" ]; then
    echo "✓ Port 3000 is available (frontend)"
else
    echo "⚠ Port 3000 is in use (will be killed by startup script)"
fi

# Summary
echo ""
echo "================================="
if [ $ERRORS -eq 0 ]; then
    echo "✓ Setup looks good!"
    echo "================================="
    echo ""
    echo "Ready to start! Run one of:"
    echo "  ./start.sh              (start both services)"
    echo "  cd server && ./start.sh (backend only)"
    echo "  cd frontend && ./start.sh (frontend only)"
else
    echo "⚠ Found $ERRORS issue(s)"
    echo "================================="
    echo ""
    echo "Please fix the issues above before starting."
    echo "See README.md for setup instructions."
fi
echo ""
