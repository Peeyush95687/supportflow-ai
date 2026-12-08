import type { Metadata } from "next";
import { Suspense } from "react";
import { FormSkeleton } from "@/components/layout/skeletons";
import { WorkspaceSettingsForm } from "@/components/settings/workspace-settings-form";
import { requireTenantPage } from "@/lib/tenant/context";
import { getOrganizationSettings } from "@/services/organization.service";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-[clamp(1.9rem,3vw,2.6rem)] leading-tight font-semibold">Workspace settings</h1>
      <Suspense fallback={<FormSkeleton fields={4} />}>
        <SettingsContent />
      </Suspense>
    </div>
  );
}

async function SettingsContent() {
  const ctx = await requireTenantPage({ permission: "org:update" });
  const settings = await getOrganizationSettings(ctx);

  return (
    <>
      <p className="mt-2 mb-10 max-w-prose text-muted-foreground">
        These apply to everyone in {settings.name}. Workspace address:{" "}
        <code className="font-mono text-foreground">{settings.slug}</code>
      </p>
      <WorkspaceSettingsForm settings={settings} />
    </>
  );
}
