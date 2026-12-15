/** @type {import('next').NextConfig} */
const nextConfig = {
    // Lets a local test build use its own folder (NEXT_DIST_DIR=.next-build) so it doesn't
    // overwrite a running dev server's files in .next. Vercel uses the default.
    distDir: process.env.NEXT_DIST_DIR || ".next",
    images: {
        remotePatterns: 
        [
            {
            protocol: 'https',
            hostname: 'lh3.googleusercontent.com',
            pathname: '**',
            },
            {
            protocol: 'https',
            hostname: 'utfs.io',
            pathname: '**',
            },
            {
            protocol: 'https',
            hostname: '*.ufs.sh',
            pathname: '**',
            }
        ],
    },
    reactStrictMode: false,
};

export default nextConfig;
