"use client";

import useSWR from "swr";
import { fetcher } from "./api";
import type { Category, UserLite } from "@/lib/types";

/** People a ticket can be assigned to. Requesters never assign, so they skip the request. */
export function useAssignable(enabled = true): UserLite[] {
  const { data } = useSWR<{ users: UserLite[] }>(enabled ? "/api/users" : null, fetcher, { revalidateOnFocus: false });
  return data?.users ?? [];
}

export function useCategories(): Category[] {
  const { data } = useSWR<{ categories: Category[] }>("/api/categories", fetcher, { revalidateOnFocus: false });
  return data?.categories ?? [];
}
