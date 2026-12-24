import { useQuery } from "@tanstack/react-query";
import { getVisitors } from "../api";

/** Кому назначают визиты и нормы: агенты и мерчандайзеры. За смену не меняются. */
export const useVisitors = (enabled = true) => useQuery({ queryKey: ["visitors"], queryFn: getVisitors, staleTime: 5 * 60_000, retry: false, enabled });
