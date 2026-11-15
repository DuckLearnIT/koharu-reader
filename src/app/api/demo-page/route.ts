import { NextRequest } from "next/server";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const comic = searchParams.get("comic") ?? "1";
  const ch = searchParams.get("ch") ?? "1";
  const page = searchParams.get("page") ?? "1";

  const isComic2 = comic === "2";
  const bgTop = isComic2 ? "#181826" : "#1B121B";
  const bgBot = isComic2 ? "#0D0E14" : "#100B11";
  const accent = isComic2 ? "#38BDF8" : "#FB7185";
  const title = isComic2 ? `CHUYẾN TÀU CUỐI • CHAP ${ch}` : "ĐÊM MƯA Ở ĐỀN THẦN";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="828" height="1200" viewBox="0 0 828 1200">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${bgTop}"/>
      <stop offset="100%" stop-color="${bgBot}"/>
    </linearGradient>
    <pattern id="tone" width="12" height="12" patternUnits="userSpaceOnUse">
      <circle cx="3" cy="3" r="1.2" fill="#ffffff" fill-opacity="0.06"/>
    </pattern>
  </defs>
  <rect width="828" height="1200" fill="url(#bg)"/>
  <rect width="828" height="1200" fill="url(#tone)"/>
  <rect x="34" y="34" width="760" height="440" rx="16" fill="#23232F" stroke="#3F3F4E" stroke-width="4"/>
  <rect x="34" y="502" width="760" height="660" rx="16" fill="#1D1D28" stroke="#3F3F4E" stroke-width="4"/>
  <ellipse cx="595" cy="180" rx="145" ry="90" fill="#FFFFFF"/>
  <text x="595" y="172" text-anchor="middle" font-family="system-ui, sans-serif" font-size="28" font-weight="800" fill="#111116">Trang ${page}</text>
  <text x="595" y="210" text-anchor="middle" font-family="system-ui, sans-serif" font-size="20" font-weight="600" fill="#52525B">Lướt dọc mượt mà</text>
  <ellipse cx="265" cy="690" rx="190" ry="110" fill="#FFFFFF"/>
  <text x="265" y="680" text-anchor="middle" font-family="system-ui, sans-serif" font-size="26" font-weight="800" fill="#111116">${title}</text>
  <text x="265" y="718" text-anchor="middle" font-family="system-ui, sans-serif" font-size="20" font-weight="600" fill="#3F3F46">Tối ưu cho iPhone 11 (828px)</text>
  <rect x="234" y="1060" width="360" height="54" rx="27" fill="${accent}" fill-opacity="0.16" stroke="${accent}" stroke-opacity="0.5"/>
  <text x="414" y="1095" text-anchor="middle" font-family="system-ui, sans-serif" font-size="22" font-weight="700" fill="${accent}">DEMO MODE • PAGE ${page}</text>
</svg>`;

  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
