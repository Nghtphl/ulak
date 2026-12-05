import Link from "next/link";

export default function NotFound() {
  return (
    <div className="wrap-narrow">
      <h1>This page does not exist</h1>
      <p>
        The link may be mistyped. To pay an invoice, use the link your seller sent, or <Link href="/">enter the invoice number on the home page</Link>.
      </p>
    </div>
  );
}
