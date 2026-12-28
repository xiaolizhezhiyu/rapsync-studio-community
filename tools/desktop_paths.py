"""Keep a running installation intact when preparing and testing an update."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VERSION = "6.1.4"
BINARY_DIR = ROOT / "desktop" / "build" / VERSION
BINARY = BINARY_DIR / "合拍.exe"
