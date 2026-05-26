from __future__ import annotations

import base64


def generate_cover_data_url(title: str) -> str:
    """Generate a lightweight SVG cover as a data URL."""
    safe_title = (title or "未命名文章").strip()[:28]
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="628" viewBox="0 0 1200 628">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#4f46e5"/>
      <stop offset="100%" stop-color="#7c3aed"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="628" fill="url(#bg)"/>
  <rect x="64" y="64" width="1072" height="500" rx="24" fill="rgba(255,255,255,0.08)"/>
  <text x="96" y="220" fill="#e0e7ff" font-size="36" font-family="Segoe UI, Arial, sans-serif">Moderation Platform</text>
  <text x="96" y="330" fill="#ffffff" font-size="64" font-weight="700" font-family="Segoe UI, Arial, sans-serif">{safe_title}</text>
  <text x="96" y="514" fill="#c4b5fd" font-size="28" font-family="Segoe UI, Arial, sans-serif">Auto-generated cover</text>
</svg>"""
    encoded = base64.b64encode(svg.encode("utf-8")).decode("ascii")
    return f"data:image/svg+xml;base64,{encoded}"
