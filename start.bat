@echo off
rem Property Party local host (Windows). Double-click me, then open the
rem TV / LAN address printed below on your TV or laptop. Phones scan the QR.
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 server.py
  goto done
)
where python >nul 2>nul
if %errorlevel%==0 (
  python server.py
  goto done
)
where python3 >nul 2>nul
if %errorlevel%==0 (
  python3 server.py
  goto done
)
echo Python 3 was not found. Install it from python.org, then run this again.
:done
pause
