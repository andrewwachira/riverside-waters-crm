// The site's own address for links in emails and calendar events. Vercel doesn't need AUTH_URL for sign-in,
// so it may not be set there; Vercel then provides the production domain. Never taken from the request: a
// forged Host header would put someone else's address in the link.
export const siteUrl = () => process.env.AUTH_URL || process.env.NEXTAUTH_URL
    || (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
