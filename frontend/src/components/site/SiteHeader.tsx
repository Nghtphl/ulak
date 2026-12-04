"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ConnectButton } from "../ConnectButton";
import { useIsOperator } from "./useIsOperator";

/** Event the landing's PayLookup listens to (same-page "Pay an invoice" does not fire hashchange). */
export const OPEN_PAY_EVENT = "ulak:open-pay";

export function SiteHeader() {
  const path = usePathname();
  const { isOperator } = useIsOperator();
  // The landing asks for no wallet; /pay has its own connect button in the pay panel.
  const showConnect = path.startsWith("/seller") || path.startsWith("/ops");
  return (
    <header className="site">
      <div className="site-in">
        <Link className="logo" href="/">
          Ulak
        </Link>
        <nav aria-label="Main">
          <Link href="/seller" aria-current={path.startsWith("/seller") ? "page" : undefined}>
            Seller
          </Link>
          <Link
            href="/#pay"
            aria-current={path.startsWith("/pay") ? "page" : undefined}
            onClick={(e) => {
              if (path !== "/") return;
              e.preventDefault();
              window.dispatchEvent(new Event(OPEN_PAY_EVENT));
            }}
          >
            Pay an invoice
          </Link>
          <Link href="/#how">How it works</Link>
          {isOperator && (
            <Link href="/ops" aria-current={path.startsWith("/ops") ? "page" : undefined}>
              Refund queue
            </Link>
          )}
        </nav>
        {showConnect && <ConnectButton />}
      </div>
    </header>
  );
}

/** Same header without the route-dependent parts; shown while the pathname streams in. */
export function SiteHeaderFallback() {
  return (
    <header className="site">
      <div className="site-in">
        <Link className="logo" href="/">
          Ulak
        </Link>
        <nav aria-label="Main">
          <Link href="/seller">Seller</Link>
          <Link href="/#pay">Pay an invoice</Link>
          <Link href="/#how">How it works</Link>
        </nav>
      </div>
    </header>
  );
}
