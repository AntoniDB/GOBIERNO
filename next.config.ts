import type { NextConfig } from "next";

// Cabeceras de seguridad para todas las rutas. No se fija Content-Security-Policy: Next inyecta
// scripts en línea y una política estricta exige nonces (middleware dinámico) — queda como mejora.
// HSTS (Strict-Transport-Security) se pone en el proxy inverso que termina HTTPS, no aquí: si se
// enviara por HTTP plano o en desarrollo bloquearía el acceso.
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
