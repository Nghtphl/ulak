import Link from "next/link";
import { PayLookup } from "@/components/PayLookup";

export default function Home() {
  return (
    <>
      <h1>Ulak</h1>
      <p>The buyer signs once; Ulak delivers the payment.</p>
      <section>
        <h2>Sellers</h2>
        <Link href="/seller">Create an invoice</Link>
      </section>
      <section>
        <h2>Buyers</h2>
        <PayLookup />
      </section>
    </>
  );
}
