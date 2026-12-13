/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: ['192.168.0.144', '*.devtunnels.ms', '192.168.*.*', 'localhost', '127.0.0.1'],
  serverExternalPackages: ['node:sqlite', 'xlsx'],
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals = config.externals || [];
      config.externals.push('node:sqlite');
    }
    return config;
  },
};

export default nextConfig;
