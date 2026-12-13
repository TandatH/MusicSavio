/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: ['192.168.0.144', '*.devtunnels.ms', '192.168.*.*', 'localhost', '127.0.0.1'],
  serverExternalPackages: ['pg', 'xlsx'],
};

export default nextConfig;
