import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Load Scryfall art directly in the browser instead of through Next's
    // server-side optimizer. Scryfall 400s the optimizer's default `node`
    // User-Agent (error subcode `generic_user_agent`), so optimized card
    // images fail to render. Scryfall already serves fixed-size renditions
    // (small/normal/large/art_crop), so we lose no meaningful optimization.
    unoptimized: true,
  },
};

export default nextConfig;
