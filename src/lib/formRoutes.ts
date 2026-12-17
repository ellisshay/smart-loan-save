/** Screens where a floating control would cover a field or a step button on a phone. */
export function isCrowdedFormRoute(pathname: string) {
  return ["/mortgage-check", "/intake", "/dashboard/payment", "/auth"].some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
}
