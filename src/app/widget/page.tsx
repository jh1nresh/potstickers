import Link from "next/link";
import { CancelFlowWidget } from "@/components/CancelFlowWidget";
import { PotstickersLogo } from "@/components/Logo";
import { getDefaultProject } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function WidgetPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const project = getDefaultProject();

  const pick = (k: string, fallback: string) => {
    const val = params[k];
    return typeof val === "string" && val.trim() ? val.trim() : fallback;
  };

  const embedded = pick("embed", "0") === "1";
  const apiKey = pick("key", project.public_key);
  const customerId = pick("customerId", "cus_widget_demo");
  const customerEmail = pick("customerEmail", "alex@company.com");
  const subscriptionId = pick("subscriptionId", "sub_1QWidgetDemo");
  const planName = pick("planName", "Growth Plan");
  const rawMrr = Number(pick("mrrCents", "19900"));
  const mrrCents = Number.isFinite(rawMrr) && rawMrr >= 0 ? Math.round(rawMrr) : 19900;

  if (embedded) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-paper p-3">
        <CancelFlowWidget
          apiKey={apiKey}
          customerId={customerId}
          customerEmail={customerEmail}
          subscriptionId={subscriptionId}
          planName={planName}
          mrrCents={mrrCents}
          embedded
        />
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-paper editorial-grid flex flex-col">
      <header className="border-b border-border bg-paper/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-3.5">
          <Link href="/">
            <PotstickersLogo />
          </Link>
          <div className="flex items-center gap-3 text-xs font-semibold">
            <Link
              href="/dashboard"
              className="rounded-lg bg-ink px-3.5 py-2 text-paper hover:bg-ink/90"
            >
              Open Dashboard →
            </Link>
          </div>
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-5 py-10">
        <div className="mb-5 text-center">
          <span className="font-mono text-xs font-semibold uppercase tracking-wider text-terracotta">
            Drop-In Cancel Flow Sandbox
          </span>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">
            Test your live retention rules end-to-end
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            Every session persists to SQLite and shows up immediately in your Founder Dashboard.
          </p>
        </div>

        <CancelFlowWidget
          apiKey={apiKey}
          customerId={customerId}
          customerEmail={customerEmail}
          subscriptionId={subscriptionId}
          planName={planName}
          mrrCents={mrrCents}
        />
      </main>
    </div>
  );
}
