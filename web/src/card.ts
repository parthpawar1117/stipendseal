// The share card: a 1080×1350 PNG for WhatsApp or Instagram status. It
// shows the band and batch only, never a number.
export async function drawCard(o: { band: string; metric: string; group: string; joined: number }): Promise<Blob> {
  await document.fonts.ready;
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = 1350;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ff4d2e";
  g.fillRect(0, 0, 1080, 1350);
  // wax seal
  g.fillStyle = "#c2321b";
  g.beginPath();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r = i % 2 ? 200 : 220;
    g.lineTo(540 + Math.cos(a) * r, 430 + Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
  g.fillStyle = "#fff4ef";
  g.beginPath();
  g.arc(540, 430, 160, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#111111";
  g.textAlign = "center";
  g.font = "700 92px 'Space Grotesk', system-ui, sans-serif";
  g.fillText(o.band, 540, 460, 300);
  g.fillStyle = "#ffffff";
  g.font = "700 64px 'Space Grotesk', system-ui, sans-serif";
  g.fillText(`${o.metric}`, 540, 800, 960);
  g.font = "500 48px Inter, system-ui, sans-serif";
  g.fillText(`in ${o.group} · ${o.joined} students`, 540, 870, 960);
  g.font = "500 40px Inter, system-ui, sans-serif";
  g.fillText("My number stayed sealed. Only my band came out.", 540, 1040, 960);
  g.font = "700 52px 'Space Grotesk', system-ui, sans-serif";
  g.fillText("Check yours on StipendSeal", 540, 1180, 960);
  g.font = "500 32px Inter, system-ui, sans-serif";
  g.fillStyle = "#ffe1d9";
  g.fillText("Sealed in a Terminal 3 hardware enclave", 540, 1250, 960);
  return new Promise((r) => c.toBlob((b) => r(b!), "image/png"));
}
