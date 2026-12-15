import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { join } from "node:path";

const port = 3000;
const hosts = ["127.0.0.1", "::1", "0.0.0.0", "::"];

async function checkAddress(host) {
  await new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen({ host, port, exclusive: true }, () => {
      server.close((error) => error ? reject(error) : resolve());
    });
  });
}

for (const host of hosts) {
  try {
    await checkAddress(host);
  } catch (error) {
    if (error?.code === "EAFNOSUPPORT" || error?.code === "EADDRNOTAVAIL" || error?.code === "ENOTSUP") {
      continue;
    }
    if (error?.code === "EADDRINUSE") {
      console.error(`No se puede iniciar ARIA: el puerto ${port} ya está ocupado. Libéralo y vuelve a ejecutar npm run dev.`);
      process.exit(1);
    }
    console.error(`No se pudo comprobar si el puerto ${port} está disponible:`, error);
    process.exit(1);
  }
}

const nextCli = join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
const next = spawn(process.execPath, [nextCli, "dev", "--port", String(port)], {
  cwd: process.cwd(),
  env: process.env,
  stdio: "inherit",
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => next.kill(signal));
}

next.once("error", (error) => {
  console.error("No se pudo iniciar Next.js:", error);
  process.exitCode = 1;
});

next.once("exit", (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
});
