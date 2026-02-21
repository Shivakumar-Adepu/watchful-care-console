# Vitals-Vision AI

## Overview
Healthcare monitoring dashboard application - "Vitals-Vision AI" from DRK College of Engineering. AI-powered non-invasive patient monitoring with privacy-first design. Features live camera feed with pose detection, vitals charting, alert logging, and status monitoring.

## Recent Changes
- 2026-02-21: Implemented real-time fall detection
  - Enhanced fall detection algorithm with multi-criteria scoring (torso angle, shoulder position, velocity tracking)
  - Added consecutive frame confirmation (3+ frames) to reduce false positives
  - Body position classification (standing/sitting/lying)
  - Audio alert (Web Audio API) and device vibration on fall detection
  - Removed fake/simulated alerts - only real camera-detected falls trigger alerts
  - Fall alerts now include confidence percentage and body position data
- 2026-02-21: Migrated from Lovable to Replit environment
  - Updated vite.config.ts to bind to 0.0.0.0:5000, allow all hosts
  - Removed lovable-tagger plugin from vite config
  - Cleaned up index.html (removed Lovable branding/OG images)
  - Configured static deployment (build with `npm run build`, serve `dist/`)

## Project Architecture
- **Framework**: React 18 + TypeScript + Vite 5
- **Styling**: Tailwind CSS 3 + shadcn/ui components
- **Routing**: react-router-dom v6
- **State**: @tanstack/react-query v5
- **Key Libraries**: recharts, mediapipe (pose detection), qrcode.react, sonner (toasts)
- **Structure**: Frontend-only SPA (no backend)
  - `src/pages/` - Page components (Index, Camera, AlertLog, NotFound)
  - `src/components/dashboard/` - Dashboard-specific components (Header, StatusCards, LiveCameraFeed, VitalsChart, AlertLog, etc.)
  - `src/components/ui/` - shadcn/ui component library
  - `src/components/NavLink.tsx` - Navigation link component

## User Preferences
- None recorded yet

## Running the Project
- `npm run dev` starts Vite dev server on port 5000
- `npm run build` builds to `dist/`
