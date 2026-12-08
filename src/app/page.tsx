import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LogoMark } from "@/components/brand/logo";
import { SESSION_EXPIRED_PATH, homePathFor, resolveTenant } from "@/lib/tenant/context";

/** Sends each visitor to the right place for who they are. */
export default function Home() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <LogoMark className="size-10 animate-pulse motion-reduce:animate-none" />
      <Suspense>
        <RouteByRole />
      </Suspense>
    </div>
  );
}

async function RouteByRole(): Promise<null> {
  const tenant = await resolveTenant();
  if (tenant.status === "signed-out") redirect(SESSION_EXPIRED_PATH);
  if (tenant.status === "no-workspace") redirect("/onboarding");
  redirect(homePathFor(tenant.context.role));
}
