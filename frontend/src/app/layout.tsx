import type { Metadata } from "next";
import { Fraunces, JetBrains_Mono, Source_Sans_3 } from "next/font/google";
import { Suspense, ViewTransition } from "react";
import { Providers } from "@/components/Providers";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader, SiteHeaderFallback } from "@/components/site/SiteHeader";
import "./globals.css";

// latin-ext for Turkish names (ı, ş, ğ) in references and seller names.
const fraunces = Fraunces({ subsets: ["latin", "latin-ext"], display: "swap", variable: "--font-fraunces" });
const sourceSans = Source_Sans_3({ subsets: ["latin", "latin-ext"], display: "swap", variable: "--font-source-sans" });
const jetbrains = JetBrains_Mono({ subsets: ["latin", "latin-ext"], display: "swap", variable: "--font-jetbrains" });

export const metadata: Metadata = {
  title: "Ulak · USDC invoices, one signature",
  description: "B2B invoice collection on Avalanche. The buyer signs once; Ulak delivers the payment.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${fraunces.variable} ${sourceSans.variable} ${jetbrains.variable}`}>
      <body>
        <Providers>
          <Suspense fallback={<SiteHeaderFallback />}>
            <SiteHeader />
          </Suspense>
          <ViewTransition>
            <main>{children}</main>
          </ViewTransition>
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}
