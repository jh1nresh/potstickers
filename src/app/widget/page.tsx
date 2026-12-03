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
      <main className="flex min-h-screen items-center justify-center bg-app-page p-3">
        <CancelFlowWidget
          apiKey={apiKey}
          customerId={customerId}
          customerEmail={customerEmail}
          subscriptionId={subscriptionId}
          planName={planName}
          mrrCents={mrrCents}
          embedded
          surface="app"
        />
      </main>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-app-page text-app-ink">
      <header className="border-b border-app-hairline bg-app-card/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[1160px] items-center justify-between px-6 sm:px-8">
          <Link
            href="/"
            className="rounded-[6px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/35"
          >
            <PotstickersLogo size={22} tone="app" />
          </Link>
          <div className="flex items-center gap-5">
            <Link
              href="/"
              className="text-[13px] text-app-secondary transition-colors duration-150 ease-unslop hover:text-app-ink"
            >
              Home
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex h-[34px] items-center rounded-[8px] bg-app-ink px-4 text-[13px] font-medium text-white transition-[background-color,transform] duration-150 ease-unslop hover:bg-app-ink/90 active:scale-[0.98]"
            >
              Dashboard
            </Link>
          </div>
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-6 py-12">
        <div className="mb-6 max-w-[520px] w-full">
          <div className="text-[12px] leading-4 tracking-[0.01em] text-app-muted">
            Cancel flow sandbox
          </div>
          <h1 className="mt-1.5 font-sans text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-app-ink">
            Test your live retention rules end-to-end
          </h1>
          <p className="mt-1.5 text-[14px] leading-5 text-app-secondary">
            Every completed session persists to SQLite and updates your dashboard
          </p>
        </div>

        <CancelFlowWidget
          apiKey={apiKey}
          customerId={customerId}
          customerEmail={customerEmail}
          subscriptionId={subscriptionId}
          planName={planName}
          mrrCents={mrrCents}
          surface="app"
        />
      </main>
    </div>
  );
}
