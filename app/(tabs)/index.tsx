// Warehouse Pro — главная: у каждой роли своя (src/components/home).
import React from "react";
import { useAuthStore } from "../../src/store/auth";
import { AgentHome } from "../../src/components/home/AgentHome";
import { CourierHome } from "../../src/components/home/CourierHome";
import { SupervisorHome } from "../../src/components/home/SupervisorHome";

export default function HomeScreen() {
  const role = useAuthStore(s => s.user?.role);
  const isLoading = useAuthStore(s => s.isLoading);
  if (isLoading || !role) return null;
  if (role === "courier") return <CourierHome />;
  return role === "supervisor" || role === "ceo" || role === "operator" ? <SupervisorHome /> : <AgentHome />;
}
