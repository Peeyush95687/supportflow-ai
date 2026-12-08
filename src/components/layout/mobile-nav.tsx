"use client";

import { useState } from "react";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { LogoMark } from "@/components/brand/logo";
import { NotificationBell } from "@/components/live/notification-bell";
import { SidebarContent, type SidebarProps } from "./app-sidebar";

export function MobileNav(props: Omit<SidebarProps, "onNavigate">) {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur lg:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button variant="ghost" size="icon-lg" aria-label="Open navigation">
            <Menu />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-72 bg-sidebar p-0">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SheetDescription className="sr-only">Workspace, pages and account</SheetDescription>
          <SidebarContent {...props} showBell={false} onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      <LogoMark className="size-6" />
      <span className="flex-1 truncate text-sm font-semibold">{props.current.name}</span>
      <NotificationBell align="end" />
    </header>
  );
}
