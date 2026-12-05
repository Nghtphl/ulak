// Share card for every page (link previews). Brand only: no invoice data, so nothing here can be
// stale or invented. Colours are the Postmark tokens (styles/tokens.css).
import { ImageResponse } from "next/og";

export const alt = "Ulak: USDC invoices on Avalanche. The buyer signs once; Ulak delivers the payment.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: "100%", height: "100%", padding: 72, background: "#fbf8f1", color: "#231c16", border: "14px solid #8e2a1e" }}>
        <div style={{ display: "flex", fontSize: 44, fontWeight: 700, color: "#8e2a1e", letterSpacing: 2 }}>ULAK</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ display: "flex", fontSize: 76, fontWeight: 700, lineHeight: 1.1 }}>The buyer signs once.</div>
          <div style={{ display: "flex", fontSize: 76, fontWeight: 700, lineHeight: 1.1, color: "#8e2a1e" }}>Ulak delivers the payment.</div>
        </div>
        <div style={{ display: "flex", fontSize: 30, color: "#5c5247" }}>USDC invoices on Avalanche · Fuji C-Chain → Ulak L1 · testnet</div>
      </div>
    ),
    size,
  );
}
