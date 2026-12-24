import type { Order } from "./api";

type Ride = Pick<Order, "status" | "minutes_left" | "ride_minutes">;

/** How far along the road the rider is, from 0 to 1. Arrival times wobble, the rider never rolls back. */
export function rideProgress(order: Ride, before = 0, longest = order.minutes_left): number {
  if (order.status === "DELIVERED") return 1;
  if (order.status !== "OUT_FOR_DELIVERY") return 0;
  const ride = Math.max(1, order.ride_minutes ?? longest);
  // Not quite home until the server says so.
  return Math.max(before, Math.min(0.95, Math.max(0.05, 1 - order.minutes_left / ride)));
}
