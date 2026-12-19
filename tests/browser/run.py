"""Compatibility entry point. Uses the portable Node/Playwright runner.
Usage: python3 tests/browser/run.py steps.json [--url URL] [--mobile] [--out DIR]
Install development tools with npm ci and npx playwright install chromium.
"""
import pathlib
import subprocess
import sys

runner = pathlib.Path(__file__).with_suffix('.mjs')
sys.exit(subprocess.call(['node', str(runner), *sys.argv[1:]]))
