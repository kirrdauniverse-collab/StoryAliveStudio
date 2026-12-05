@echo off
setlocal
cd /d "%~dp0"

rem Bind only to this PC. AI providers are optional for ordinary editor use.
set "HOST=127.0.0.1"
set "PORT=3002"

if not exist "node_modules\tsx\dist\cli.mjs" (
  echo StoryAlive dependencies are missing.
  echo Run npm install in this folder, then start this file again.
  pause
  exit /b 1
)

if not exist "dist\index.html" (
  echo Building StoryAlive for local use...
  call npm run build
  if errorlevel 1 (
    echo Build failed. See the messages above.
    pause
    exit /b 1
  )
)

echo.
echo StoryAlive local runtime is starting.
echo Address: http://127.0.0.1:%PORT%
echo AI functions remain unavailable until a provider is configured.
echo Press Ctrl+C in this window to stop the server.
echo.
call ".\node_modules\.bin\tsx.cmd" server.ts
endlocal
