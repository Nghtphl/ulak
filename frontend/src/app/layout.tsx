import type { Metadata } from "next";
import Link from "next/link";
import { Providers } from "@/components/Providers";
import { ConnectButton } from "@/components/ConnectButton";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ulak",
  description: "B2B invoice collection on Avalanche. The buyer signs once; Ulak delivers the payment.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <header>
            <nav>
              <Link href="/">Ulak</Link> · <Link href="/seller">Seller</Link> · <Link href="/ops">Ops</Link>
            </nav>
            <ConnectButton />
          </header>
          <main>{children}</main>
        </Providers>
      </body>
    </html>
  );
}
