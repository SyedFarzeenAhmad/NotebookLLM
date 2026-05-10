/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // Keep pdf-parse as an external Node module so its dynamic file loading
    // does not get rewritten by the Next.js server bundler.
    serverComponentsExternalPackages: ["pdf-parse"],
  },
};

module.exports = nextConfig;
