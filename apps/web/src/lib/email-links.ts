/** Helpers for the pages that emailed links open (sign-in and account deletion). */

/** Where the emailed link's page sends the browser to finish signing in. */
export function verifyLinkUrl(token: string) {
  const q = new URLSearchParams({ token, callbackURL: "/dashboard", newUserCallbackURL: "/welcome", errorCallbackURL: "/login?link=expired" });
  return `/api/auth/magic-link/verify?${q.toString()}`;
}

/** Where the emailed deletion link's page sends the browser to finish deleting the account. */
export function deleteAccountUrl(token: string) {
  const q = new URLSearchParams({ token, callbackURL: "/?deleted=1" });
  return `/api/auth/delete-user/callback?${q.toString()}`;
}

/** Reads the token from an emailed link (`#token=…`) and removes it from the address bar and history. */
export function takeTokenFromHash(): string | null {
  const token = new URLSearchParams(window.location.hash.slice(1)).get("token");
  if (token) window.history.replaceState(window.history.state, "", window.location.pathname);
  return token;
}
