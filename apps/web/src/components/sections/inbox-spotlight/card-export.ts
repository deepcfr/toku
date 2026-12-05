import {
  DITHER_CORNER_CELLS,
  STAMP_CONFIG,
  type PixelStampKind,
} from "./card-art";

export type CardFormat = "9:16" | "4:5";
export type CardTemplate = "slip" | "receipt";

export type PiiWarning = {
  hasEmail: boolean;
  hasPhone: boolean;
};

const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const PHONE_RE = /(?:\+?\d[\d\s().-]{7,}\d)/;

/** Scans reply text locally for emails or phone numbers before PNG export. */
export function detectPii(text: string): PiiWarning {
  return {
    hasEmail: EMAIL_RE.test(text),
    hasPhone: PHONE_RE.test(text),
  };
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (!word) continue;
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [""];
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

function drawPixelStamp(
  ctx: CanvasRenderingContext2D,
  stamp: PixelStampKind,
  originX: number,
  originY: number,
  pixelSize: number
) {
  const { grid, palette } = STAMP_CONFIG[stamp];
  grid.forEach((row, y) => {
    Array.from(row).forEach((cell, x) => {
      if (cell === ".") return;
      ctx.fillStyle =
        cell === "+"
          ? palette.accent
          : cell === "o"
            ? palette.highlight
            : palette.primary;
      ctx.fillRect(
        originX + x * pixelSize,
        originY + y * pixelSize,
        pixelSize,
        pixelSize
      );
    });
  });
}

function drawDitherCorner(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  flipX: boolean,
  flipY: boolean,
  scale: number
) {
  const step = 3 * scale;
  const size = 2 * scale;
  for (const cell of DITHER_CORNER_CELLS) {
    const dx = flipX ? -(cell.col + 1) * step : cell.col * step;
    const dy = flipY ? -(cell.row + 1) * step : cell.row * step;
    ctx.save();
    ctx.globalAlpha = cell.opacity;
    ctx.fillStyle = cell.color;
    ctx.fillRect(x + dx, y + dy, size, size);
    ctx.restore();
  }
}

function buildReceiptPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  toothHeight: number
) {
  const teeth = 24;
  const step = w / teeth;

  ctx.beginPath();
  ctx.moveTo(x, y + toothHeight);
  for (let i = 1; i <= teeth; i++) {
    const tx = x + i * step;
    const ty = i % 2 === 0 ? y + toothHeight : y;
    ctx.lineTo(tx, ty);
  }
  ctx.lineTo(x + w, y + h - toothHeight);
  for (let i = teeth - 1; i >= 0; i--) {
    const tx = x + i * step;
    const ty = i % 2 === 0 ? y + h - toothHeight : y + h;
    ctx.lineTo(tx, ty);
  }
  ctx.closePath();
}

function drawDottedLeaderRow(
  ctx: CanvasRenderingContext2D,
  left: string,
  right: string,
  rightColor: string,
  x: number,
  y: number,
  w: number,
  fontSize: number
) {
  ctx.font = `600 ${fontSize}px "IBM Plex Mono", monospace`;
  ctx.fillStyle = "#71717a";
  ctx.fillText(left, x, y);
  const leftW = ctx.measureText(left).width;

  ctx.fillStyle = rightColor;
  ctx.textAlign = "right";
  ctx.fillText(right, x + w, y);
  const rightW = ctx.measureText(right).width;
  ctx.textAlign = "left";

  const lineStart = x + leftW + fontSize * 0.6;
  const lineEnd = x + w - rightW - fontSize * 0.6;
  if (lineEnd > lineStart) {
    ctx.save();
    ctx.strokeStyle = "#d4d4d8";
    ctx.lineWidth = Math.max(2, fontSize * 0.14);
    ctx.setLineDash([fontSize * 0.25, fontSize * 0.45]);
    ctx.beginPath();
    ctx.moveTo(lineStart, y - fontSize * 0.1);
    ctx.lineTo(lineEnd, y - fontSize * 0.1);
    ctx.stroke();
    ctx.restore();
  }
}

/** Exports ONLY the styled shareable card as a proportional 1080px PNG. */
export function exportQuestionCardPng({
  handle,
  question,
  reply,
  format,
  template,
  stamp,
}: {
  handle: string;
  question: string;
  reply: string;
  format: CardFormat;
  template: CardTemplate;
  stamp: PixelStampKind;
}): boolean {
  const width = 1080;
  const height = format === "9:16" ? 1920 : 1350;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) return false;

  ctx.clearRect(0, 0, width, height);

  const s = format === "9:16" ? width / 244 : width / 276;
  const pad = Math.round(16 * s);
  const isReceipt = template === "receipt";
  const toothH = isReceipt ? Math.round(7 * s) : 0;

  // Card boundary fills the full canvas with transparent outer corners/teeth
  if (isReceipt) {
    ctx.save();
    buildReceiptPath(ctx, 2, 2, width - 4, height - 4, toothH);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "#d4d4d8";
    ctx.lineWidth = Math.max(3, Math.round(1 * s));
    ctx.stroke();
    ctx.restore();
  } else {
    const radius = Math.round(8 * s);
    ctx.save();
    drawRoundedRect(ctx, 2, 2, width - 4, height - 4, radius);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.clip();

    drawDitherCorner(ctx, width - 2, 2, true, false, s);
    drawDitherCorner(ctx, 2, height - 2, false, true, s);
    ctx.restore();

    ctx.strokeStyle = "#e4e4e7";
    ctx.lineWidth = Math.max(3, Math.round(1 * s));
    drawRoundedRect(ctx, 2, 2, width - 4, height - 4, radius);
    ctx.stroke();
  }

  const innerX = pad;
  const innerW = width - pad * 2;
  const topY = pad + toothH;
  const bottomY = height - pad - toothH;

  // Header
  if (isReceipt) {
    ctx.fillStyle = "#a1a1aa";
    ctx.font = `600 ${Math.round(8 * s)}px "IBM Plex Mono", monospace`;
    ctx.fillText("TOKU // DROP #042", innerX, topY + Math.round(8 * s));

    ctx.fillStyle = "#09090b";
    ctx.font = `600 ${Math.round(11.5 * s)}px "Inter", sans-serif`;
    ctx.fillText(
      `trytoku.xyz/ask/${handle}`,
      innerX,
      topY + Math.round(23 * s)
    );

    drawPixelStamp(
      ctx,
      stamp,
      width - pad - Math.round(22 * s),
      topY + Math.round(2 * s),
      Math.round(2.2 * s)
    );

    const divY = topY + Math.round(35 * s);
    ctx.save();
    ctx.strokeStyle = "#d4d4d8";
    ctx.lineWidth = Math.max(2, Math.round(1 * s));
    ctx.setLineDash([Math.round(4 * s), Math.round(4 * s)]);
    ctx.beginPath();
    ctx.moveTo(innerX, divY);
    ctx.lineTo(width - pad, divY);
    ctx.stroke();
    ctx.restore();

    // Ledger block
    const ledFont = Math.round(8 * s);
    const ledStart = divY + Math.round(14 * s);
    const ledStep = Math.round(12 * s);
    drawDottedLeaderRow(
      ctx,
      "CHANNEL",
      "/ASK",
      "#18181b",
      innerX,
      ledStart,
      innerW,
      ledFont
    );
    drawDottedLeaderRow(
      ctx,
      "SENDER",
      "UNTRACKED",
      "#18181b",
      innerX,
      ledStart + ledStep,
      innerW,
      ledFont
    );
    drawDottedLeaderRow(
      ctx,
      "SHIELD",
      "PASSED",
      "#059669",
      innerX,
      ledStart + ledStep * 2,
      innerW,
      ledFont
    );

    const div2Y = ledStart + ledStep * 2 + Math.round(10 * s);
    ctx.save();
    ctx.strokeStyle = "#e4e4e7";
    ctx.lineWidth = Math.max(2, Math.round(1 * s));
    ctx.setLineDash([Math.round(3 * s), Math.round(3 * s)]);
    ctx.beginPath();
    ctx.moveTo(innerX, div2Y);
    ctx.lineTo(width - pad, div2Y);
    ctx.stroke();
    ctx.restore();
  } else {
    // Slip header: MiniIdenticon sigil + /handle + 2D geometric shapes + pixel stamp
    const iconSize = Math.round(14 * s);
    const iconY = topY + Math.round(2 * s);
    ctx.strokeStyle = "#d4d4d8";
    ctx.lineWidth = Math.max(2, Math.round(1 * s));
    ctx.fillStyle = "#fafafa";
    drawRoundedRect(ctx, innerX, iconY, iconSize, iconSize, Math.round(3 * s));
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(
      innerX + iconSize / 2,
      iconY + iconSize / 2,
      Math.round(3.5 * s),
      0,
      Math.PI * 2
    );
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "#3f3f46";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(
      innerX + iconSize / 2,
      iconY + iconSize / 2,
      Math.round(1.4 * s),
      0,
      Math.PI * 2
    );
    ctx.fillStyle = "#f59e0b";
    ctx.fill();

    ctx.fillStyle = "#27272a";
    ctx.font = `500 ${Math.round(11 * s)}px "Inter", sans-serif`;
    ctx.fillText(
      `/${handle}`,
      innerX + iconSize + Math.round(6 * s),
      topY + Math.round(12.5 * s)
    );

    drawPixelStamp(
      ctx,
      stamp,
      width - pad - Math.round(22 * s),
      topY,
      Math.round(2.2 * s)
    );

    // 2D geometric shapes beside stamp
    const gx = width - pad - Math.round(58 * s);
    const gy = topY + Math.round(9 * s);
    const r = Math.round(4 * s);
    ctx.lineWidth = Math.max(2, Math.round(1.2 * s));
    ctx.strokeStyle = "#2563eb";
    ctx.beginPath();
    ctx.moveTo(gx, gy - r);
    ctx.lineTo(gx + r, gy);
    ctx.lineTo(gx, gy + r);
    ctx.lineTo(gx - r, gy);
    ctx.closePath();
    ctx.stroke();

    ctx.strokeStyle = "#f59e0b";
    ctx.beginPath();
    ctx.arc(gx + Math.round(13 * s), gy, r * 0.85, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "#10b981";
    ctx.beginPath();
    ctx.moveTo(gx + Math.round(25 * s), gy - r);
    ctx.lineTo(gx + Math.round(25 * s), gy + r);
    ctx.moveTo(gx + Math.round(25 * s) - r, gy);
    ctx.lineTo(gx + Math.round(25 * s) + r, gy);
    ctx.stroke();

    const divY = topY + Math.round(27 * s);
    ctx.strokeStyle = "#e4e4e7";
    ctx.lineWidth = Math.max(2, Math.round(1 * s));
    ctx.beginPath();
    ctx.moveTo(innerX, divY);
    ctx.lineTo(width - pad, divY);
    ctx.stroke();
  }

  // Center Question + Reply block (vertically centered between header and footer)
  const contentTop = isReceipt
    ? topY + Math.round(82 * s)
    : topY + Math.round(27 * s);
  const footerLineY = bottomY - Math.round(26 * s);

  const qFontSize = Math.round((isReceipt ? 12.5 : 13) * s);
  const qLineH = Math.round(qFontSize * 1.38);
  const boxPad = Math.round((isReceipt ? 10 : 12) * s);
  ctx.font = `600 ${qFontSize}px "Inter", sans-serif`;
  const qLines = wrapLines(ctx, `"${question}"`, innerW - boxPad * 2);
  const qBoxH = boxPad * 2 + Math.round(16 * s) + qLines.length * qLineH;

  const rFontSize = Math.round(13 * s);
  const rLineH = Math.round(rFontSize * 1.4);
  ctx.font = `500 ${rFontSize}px "Inter", sans-serif`;
  const replyText = reply.trim() || "Write your reply...";
  const rLines = wrapLines(
    ctx,
    replyText,
    innerW - (isReceipt ? 0 : boxPad * 1.6)
  ).slice(0, 6);
  const rBoxH =
    (isReceipt ? 0 : Math.round(16 * s)) +
    Math.round(16 * s) +
    rLines.length * rLineH;

  const gap = Math.round((isReceipt ? 12 : 14) * s);
  const totalBlockH = qBoxH + gap + rBoxH;
  const startY =
    contentTop +
    Math.max(Math.round(10 * s), (footerLineY - contentTop - totalBlockH) / 2);

  // Question box
  ctx.fillStyle = isReceipt ? "#fafafa" : "#ffffff";
  drawRoundedRect(
    ctx,
    innerX,
    startY,
    innerW,
    qBoxH,
    Math.round((isReceipt ? 2 : 6) * s)
  );
  ctx.fill();
  ctx.save();
  ctx.strokeStyle = isReceipt ? "#d4d4d8" : "#e4e4e7";
  ctx.lineWidth = Math.max(2, Math.round(1 * s));
  if (isReceipt) ctx.setLineDash([Math.round(3 * s), Math.round(3 * s)]);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = isReceipt ? "#d97706" : "#2563eb";
  ctx.font = `600 ${Math.round(8.5 * s)}px "IBM Plex Mono", monospace`;
  ctx.fillText(
    isReceipt ? "Q01 // ANON DROP" : "ANONYMOUS NOTE",
    innerX + boxPad,
    startY + boxPad + Math.round(7 * s)
  );

  if (!isReceipt) {
    ctx.fillStyle = "#d4d4d8";
    ctx.font = `500 ${Math.round(8 * s)}px "IBM Plex Mono", monospace`;
    ctx.textAlign = "right";
    ctx.fillText(
      "+ · ::",
      innerX + innerW - boxPad,
      startY + boxPad + Math.round(7 * s)
    );
    ctx.textAlign = "left";
  }

  ctx.fillStyle = "#09090b";
  ctx.font = `600 ${qFontSize}px "Inter", sans-serif`;
  qLines.forEach((line, idx) => {
    ctx.fillText(
      line,
      innerX + boxPad,
      startY + boxPad + Math.round(24 * s) + idx * qLineH
    );
  });

  // Reply block
  const rStartY = startY + qBoxH + gap;
  if (!isReceipt) {
    ctx.fillStyle = "#ffffff";
    drawRoundedRect(ctx, innerX, rStartY, innerW, rBoxH, Math.round(6 * s));
    ctx.fill();
    ctx.save();
    ctx.strokeStyle = "#e4e4e7";
    ctx.lineWidth = Math.max(2, Math.round(1 * s));
    ctx.setLineDash([Math.round(3 * s), Math.round(3 * s)]);
    ctx.stroke();
    ctx.restore();
  }

  const rPadX = isReceipt ? 0 : Math.round(10 * s);
  const rPadY = isReceipt ? 0 : Math.round(8 * s);
  ctx.fillStyle = "#a1a1aa";
  ctx.font = `600 ${Math.round(8.5 * s)}px "IBM Plex Mono", monospace`;
  ctx.fillText(
    isReceipt ? "REPLY //" : "REPLY",
    innerX + rPadX,
    rStartY + rPadY + Math.round(8 * s)
  );

  ctx.fillStyle = "#18181b";
  ctx.font = `500 ${rFontSize}px "Inter", sans-serif`;
  rLines.forEach((line, idx) => {
    ctx.fillText(
      line,
      innerX + rPadX,
      rStartY + rPadY + Math.round(24 * s) + idx * rLineH
    );
  });

  // Footer
  ctx.save();
  ctx.strokeStyle = isReceipt ? "#d4d4d8" : "#e4e4e7";
  ctx.lineWidth = Math.max(2, Math.round(1 * s));
  if (isReceipt) ctx.setLineDash([Math.round(4 * s), Math.round(4 * s)]);
  ctx.beginPath();
  ctx.moveTo(innerX, footerLineY);
  ctx.lineTo(width - pad, footerLineY);
  ctx.stroke();
  ctx.restore();

  if (isReceipt) {
    const barWidths = [2, 4, 1, 3, 1, 5, 2, 1, 4, 3, 1, 3, 2, 4, 1];
    let bx = innerX;
    ctx.fillStyle = "#27272a";
    const barH = Math.round(14 * s);
    for (const bw of barWidths) {
      const scaledW = Math.max(3, Math.round(bw * s));
      ctx.fillRect(bx, bottomY - barH, scaledW, barH);
      bx += scaledW + Math.round(2 * s);
    }

    ctx.fillStyle = "#71717a";
    ctx.font = `600 ${Math.round(8 * s)}px "IBM Plex Mono", monospace`;
    ctx.textAlign = "right";
    ctx.fillText("TK-9F2A · SWEPT", width - pad, bottomY - Math.round(3 * s));
    ctx.textAlign = "left";
  } else {
    ctx.fillStyle = "#10b981";
    ctx.beginPath();
    ctx.arc(
      innerX + Math.round(3 * s),
      bottomY - Math.round(5 * s),
      Math.round(2.5 * s),
      0,
      Math.PI * 2
    );
    ctx.fill();

    ctx.fillStyle = "#71717a";
    ctx.font = `500 ${Math.round(10 * s)}px "Inter", sans-serif`;
    ctx.fillText(
      "Swept after read",
      innerX + Math.round(10 * s),
      bottomY - Math.round(2 * s)
    );

    ctx.fillStyle = "#09090b";
    ctx.font = `600 ${Math.round(11 * s)}px "Inter", sans-serif`;
    ctx.textAlign = "right";
    ctx.fillText("toku.", width - pad, bottomY - Math.round(2 * s));
    ctx.textAlign = "left";
  }

  const link = document.createElement("a");
  link.download = `toku-${handle}-${template}-${format.replace(":", "x")}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
  return true;
}
