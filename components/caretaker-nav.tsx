"use client";
import { usePathname } from "next/navigation";
import { Gauge, Wrench } from "lucide-react";
import { PillNav } from "@/components/public/pill-nav";

export function CaretakerNav() {
  const pathname = usePathname();
  const onOrders = pathname.startsWith("/caretaker/work-orders");
  return (
    <PillNav
      label="Caretaker"
      items={[
        { key: "meters", label: "Meter readings", icon: Gauge, href: "/caretaker", active: !onOrders },
        { key: "orders", label: "Work orders", icon: Wrench, href: "/caretaker/work-orders", active: onOrders },
      ]}
    />
  );
}
