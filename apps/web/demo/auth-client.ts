// Demo only: replaces src/lib/auth-client.ts at build time (see demo.vite.config.ts).
import { demoAuth } from "./mock-server";

export const authClient = demoAuth;
