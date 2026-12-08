/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "lh3.googleusercontent.com", pathname: "/**" },
      { protocol: "https", hostname: "avatars.githubusercontent.com", pathname: "/**" },
      { protocol: "https", hostname: "i.ytimg.com", pathname: "/**" },
      { protocol: "https", hostname: "img.youtube.com", pathname: "/**" },
      // Fase 24 · bucket público de mídia de exercícios (docs/exercise-motion/09)
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/exercise-media/**" },
    ],
  },
  eslint: { ignoreDuringBuilds: true },
  typescript: { ignoreBuildErrors: true },
  experimental: {
    serverActions: { allowedOrigins: ["localhost:3000"] },
  },
  // APEX V14 · M-18: a árvore legada src/app/(app) foi removida; links antigos sem /app seguem funcionando
  async redirects() {
    const legacy = "dashboard|treinos|cardio|evolucao|perfil|ia|exercicios|calendario|ranking|feed|desafios|equipes|conquistas|historico";
    return [
      { source: "/treinos/records", destination: "/app/evolucao", permanent: true },
      { source: `/:section(${legacy})`, destination: "/app/:section", permanent: true },
      { source: `/:section(${legacy})/:rest*`, destination: "/app/:section/:rest*", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
