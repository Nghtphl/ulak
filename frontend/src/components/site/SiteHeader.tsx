"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ConnectButton } from "../ConnectButton";
import { useIsOperator } from "./useIsOperator";

/** Event the landing's PayLookup listens to (same-page "Pay an invoice" does not fire hashchange). */
export const OPEN_PAY_EVENT = "ulak:open-pay";

/**
 * A link to /#pay that the user clicked (not a typed URL or a reload): the landing then puts focus
 * in the invoice field (UM-4). Client navigation fires no hashchange, so the intent rides along in
 * sessionStorage for the landing's first effect.
 */
export const FOCUS_PAY_KEY = "ulak:focus-pay";
export function requestPayFocus(e?: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; button: number }) {
  // A modified click opens another tab or window; this tab does not navigate.
  if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)) return;
  try {
    sessionStorage.setItem(FOCUS_PAY_KEY, "1");
  } catch {
    // storage blocked: the field still opens, without focus
  }
}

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
              if (path !== "/") return requestPayFocus(e);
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
