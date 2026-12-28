import { emailOTPClient, inferAdditionalFields, magicLinkClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

/** Sign-in is by emailed link or code; there are no passwords (docs/adr/0005). */
export const authClient = createAuthClient({
  basePath: "/api/auth",
  plugins: [
    magicLinkClient(),
    emailOTPClient(),
    inferAdditionalFields({
      user: {
        adultConfirmed: { type: "boolean", required: false, input: false },
        privacyPolicyVersion: { type: "string", required: false, input: false },
      },
    }),
  ],
});
