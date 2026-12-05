@echo off
title Admin du planning
cd /d "%~dp0"
python serve.py
if errorlevel 1 (
  echo.
  echo Python est introuvable. Installe-le depuis https://www.python.org puis relance ce fichier.
  pause
)
