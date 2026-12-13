import os from 'node:os';
import { spawn } from 'node:child_process';

const PORT = process.env.PORT || '3000';

console.log('======================================================');
console.log('  TRUNG TAM AM NHAC HAPPY DAYS (NEXT.JS 16)');
console.log('======================================================');
console.log(`  May tinh (Local) : http://localhost:${PORT}`);
for (const [name, list] of Object.entries(os.networkInterfaces())) {
  if (/vmware|virtualbox|vethernet|wsl|hyper-v/i.test(name)) continue;
  for (const iface of list || []) {
    if (iface.family === 'IPv4' && !iface.internal) {
      console.log(`  Mang LAN (${name}) : http://${iface.address}:${PORT}`);
      console.log(`  Trang quan ly    : http://${iface.address}:${PORT}/quan-ly`);
    }
  }
}
console.log('  VS Code Port Fwd : Tab PORTS -> Forward port 3000 -> Public (HTTPS)');
console.log('  Tai khoan mac dinh: admin / admin123');
console.log('======================================================');

const child = spawn('npx.cmd', ['next', 'start', '-H', '0.0.0.0', '-p', PORT], {
  stdio: 'inherit',
  shell: true,
});
child.on('exit', (code) => process.exit(code ?? 0));
