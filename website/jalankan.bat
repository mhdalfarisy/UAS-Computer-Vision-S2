@echo off
rem Menjalankan website Deteksi APD di http://localhost:8000
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe (
  echo Menyiapkan environment Python, hanya sekali...
  python -m venv .venv || goto gagal
  .venv\Scripts\python.exe -m pip install -r requirements.txt || goto gagal
)
start "" cmd /c "timeout /t 12 >nul & start http://localhost:8000"
.venv\Scripts\python.exe -m uvicorn backend.main:app --port 8000
goto :eof
:gagal
echo Penyiapan gagal. Pastikan Python 3.10 atau lebih baru sudah terpasang.
pause
