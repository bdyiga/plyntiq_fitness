/**
 * Where athletes write for help. Set at build time from the repository
 * variable SUPPORT_EMAIL (docs/deployment.md); empty in the demo and locally.
 */
export const supportEmail = () => (import.meta.env.VITE_SUPPORT_EMAIL ?? "").trim();
