import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { config } from "./config";
import { HttpError } from "./errors";

// Verifying an ID token only needs the project ID, so there is no service account key to protect
const auth = config.firebaseProjectId
  ? getAuth(initializeApp({ projectId: config.firebaseProjectId }))
  : null;

export async function verifyGoogleToken(idToken: string) {
  if (!auth) throw new HttpError(503, "Google login is not set up on this server");

  let token;
  try {
    token = await auth.verifyIdToken(idToken);
  } catch (error) {
    // "auth/..." means the token was rejected; anything else is our own fault
    if ((error as { code?: string }).code?.startsWith("auth/")) {
      throw new HttpError(401, "Google login failed, please try again");
    }
    throw error;
  }

  const googleId: string | undefined = token.firebase.identities["google.com"]?.[0];
  const email = token.email?.toLowerCase();

  // The project may allow other providers, and only Google is accepted here
  if (token.firebase.sign_in_provider !== "google.com" || !token.email_verified || !googleId || !email) {
    throw new HttpError(401, "Google login failed, please try again");
  }

  return { googleId, email, name: String(token.name || email.split("@")[0]).slice(0, 100) };
}
