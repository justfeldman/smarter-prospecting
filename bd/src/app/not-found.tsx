import Link from "next/link";
import { Page, quietButton } from "@/components/ui";

export default function NotFound() {
  return (
    <Page
      title="Page not found"
      intro="This page, company or list does not exist."
    >
      <Link href="/" className={quietButton}>
        Back to the start
      </Link>
    </Page>
  );
}
