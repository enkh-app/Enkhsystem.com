# Website V3 Git release

This branch publishes the owner-approved static company website via the existing enkhsystem-com Pages integration. No main push or merge is part of preparation.

Existing Pages configuration: root /, command npm run build:web, output dist, build system v3, cache disabled. Preview control: all non-production branches. No Pages configuration is changed.

The root build:web script now invokes a Node-only verified copy into a fresh dist directory. The old Expo command is retained as build:ai-web. Every other existing source file and package-lock.json is unchanged; no AI source is removed or replaced. Native app/start/web development scripts are unchanged.

website-v3 contains exactly 48 approved release files. website-v3.release.json binds their sizes and SHA-256 to production ZIP aae38e6eff2762bc50187bacff4a0999211be09e64ff30664369514c8f966594. The build fails on missing/changed/extra content, symlinks, unsafe paths, a missing CF_PAGES_BRANCH or an existing dist. It uses no provider credentials or AI/backend/database request.

On main, output is byte-identical to the approved production files. On any other branch, robots HTML, robots.txt and _headers are changed only to noindex for staging. No Functions or Worker are generated.

Rollback evidence: repository main d130c51226066c3351aab4bcb9aebc889457aaae (tree c4ceca4f20fca99f1a3d57cdc54cbac6cb55fea9). Current LIVE production is a different, retained successful deployment: 18c3e800-dc53-4bd7-851a-e606c83d9216, source 0ece9791cf0445fb9be343ff6e9cd758305bfb38. Do not confuse repository main with the live rollback target.

Review and preview acceptance must pass before any separately authorized merge. Keep the current successful Pages production deployment undeleted. A source revert is a separate Git change, not a substitute for Cloudflare's exact-deployment rollback. No OAuth/token, DNS, AI frontend deployment, Neon, DigitalOcean or RC2 change is included.
