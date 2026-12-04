import { notFound } from "next/navigation";
import { PreviewStates } from "./PreviewStates";

// Development-only gallery of view states with EXAMPLE data (all-zero placeholder hashes and
// addresses). Production builds return 404, so none of it can be mistaken for real activity.
export default function PreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <PreviewStates />;
}
