export function adminMfaRequired(env: Pick<CloudflareEnv, "ADMIN_MFA_REQUIRED">) {
  return env.ADMIN_MFA_REQUIRED === "true";
}

export function adminMfaSatisfied(auth: {
  user: { twoFactorEnabled?: boolean | null };
  session: { adminMfaVerified?: boolean | null };
}) {
  return auth.user.twoFactorEnabled === true && auth.session.adminMfaVerified === true;
}
