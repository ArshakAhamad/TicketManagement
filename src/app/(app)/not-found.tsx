import Link from "next/link";

export default function NotFound() {
  return <div className="empty">That page does not exist. <Link href="/">Back to tickets</Link></div>;
}
