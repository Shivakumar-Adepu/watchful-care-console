# Vitals-Vision AI

## Overview
Vitals-Vision AI is a healthcare monitoring dashboard built by DRK College of Engineering. It provides AI-powered, non-invasive patient monitoring with a privacy-first design. The system uses a device camera combined with Google MediaPipe Pose Detection to perform real-time fall detection, respiratory rate estimation, and body position classification — all processed client-side in the browser with no video data sent to any server.

The core idea is "Golden Hour" emergency response: detect patient falls as quickly as possible so caregivers can respond within the critical window. The system renders only a skeleton overlay (no raw video is stored or transmitted), preserving patient privacy.

## Key Features

### Real-Time Fall Detection
- Uses MediaPipe Pose to extract 33 body landmarks from a live camera feed
- Multi-criteria fall scoring algorithm evaluating torso angle, shoulder position, hip-shoulder distance, nose position, body height compression, and velocity tracking (shoulder Y-drop over time)
- Consecutive frame confirmation (3+ frames) to reduce false positives
- Body position classification: Standing, Sitting, Lying Down
- Configurable fall threshold angle (default: 45 degrees)
- 5-second cooldown between fall alerts to prevent alert spam

### Alert System
- Audio alerts via Web Audio API (square-wave tone pattern) on fall detection
- Device vibration (on supported mobile devices) on fall detection
- Real-time alert log on the dashboard with severity, confidence, room/patient info
- Emergency Alert Log page (`/alerts`) with WebSocket support and simulated fallback
- Alert types: Fall (critical), Movement, Normal

### Vitals Monitoring
- AI-derived respiratory rate estimation from micro-movement analysis
- Real-time line chart (Recharts) showing breaths/min over time
- Normal range reference lines (12-20 breaths/min)
- Rate elevates automatically during fall events for realistic simulation

### Mobile Camera Support
- Dedicated mobile camera page (`/camera`) optimized for phone use
- QR code on dashboard for quick mobile connection
- Camera flip support (front/rear)
- Privacy mode: raw video shown at 30% opacity, skeleton overlay on top

### Dashboard Status Cards
- Patients Monitored count
- Active Alerts count (with pulsing indicator)
- System Health percentage
- Privacy Shield status

## Pages & Routes

| Route | Page | Description |
|-------|------|-------------|
| `/` | Index (Dashboard) | Main monitoring dashboard with camera feed, vitals chart, alert log, QR code, status cards |
| `/camera` | Camera | Mobile-optimized camera page for remote fall detection monitoring |
| `/alerts` | Alert Log | Dedicated emergency alert monitoring with camera feed and alert table |
| `*` | NotFound | 404 page |

## Project Architecture

### Tech Stack
- **Framework**: React 18 + TypeScript + Vite 5
- **Styling**: Tailwind CSS 3 + shadcn/ui component library
- **Routing**: react-router-dom v6 (BrowserRouter)
- **State Management**: @tanstack/react-query v5, React useState/useCallback/useRef hooks
- **Charting**: Recharts (LineChart with reference lines)
- **AI/ML**: Google MediaPipe Pose (client-side WASM, loaded from `/mediapipe/pose/`)
- **QR Code**: qrcode.react
- **Notifications**: sonner (toasts), custom Web Audio API alerts
- **Type**: Frontend-only SPA (no backend server)

### Directory Structure
```
src/
├── main.tsx                          # App entry point
├── App.tsx                           # Router setup, providers (QueryClient, Tooltip, Toaster)
├── index.css                         # Global styles, Tailwind config, custom animations
├── vite-env.d.ts                     # Vite type declarations
│
├── pages/
│   ├── Index.tsx                     # Main dashboard page
│   ├── Camera.tsx                    # Mobile camera page (wraps MobileCameraStreamer)
│   ├── AlertLog.tsx                  # Emergency alert log page (wraps EmergencyAlertLog)
│   └── NotFound.tsx                  # 404 page
│
├── components/
│   ├── NavLink.tsx                   # Navigation link component
│   ├── dashboard/
│   │   ├── Header.tsx                # App header with branding, institution name, clock, privacy badge
│   │   ├── StatusCards.tsx           # Grid of 4 status cards (patients, alerts, health, privacy)
│   │   ├── LiveCameraFeed.tsx        # Main camera component with pose detection, fall detection overlay
│   │   ├── CameraFeed.tsx            # Static skeleton animation component (SVG-based, no real camera)
│   │   ├── MobileCameraStreamer.tsx   # Mobile-optimized camera with pose detection
│   │   ├── VitalsChart.tsx           # Respiratory rate line chart with stats
│   │   ├── AlertLog.tsx              # Sidebar alert log with scrollable list
│   │   └── EmergencyAlertLog.tsx     # Full-page alert log with camera feed and table
│   └── ui/                           # shadcn/ui component library (40+ components)
│
├── hooks/
│   ├── usePoseDetection.ts           # Core hook: MediaPipe Pose initialization, fall detection algorithm,
│   │                                 #   skeleton drawing, camera management, body metrics calculation
│   ├── useFallAlert.ts               # Audio alert (Web Audio API) and device vibration on fall
│   ├── useMockAI.ts                  # Simulated vitals data, alert management, system state
│   ├── useAlertWebSocket.ts          # WebSocket connection for emergency alerts (with simulation fallback)
│   ├── useWebRTCStream.ts            # WebRTC/BroadcastChannel for cross-tab camera streaming
│   ├── use-mobile.tsx                # Mobile device detection hook
│   └── use-toast.ts                  # Toast notification hook
│
├── lib/
│   └── utils.ts                      # Utility functions (cn for classnames)
│
└── test/
    ├── setup.ts                      # Vitest test setup
    └── example.test.ts               # Example test
```

### Core Hooks in Detail

**`usePoseDetection`** — The heart of the application:
- Initializes Google MediaPipe Pose with WASM backend
- Processes each video frame through the pose model
- Calculates body metrics: torso angle, shoulder/hip/nose Y positions, body height, hip-shoulder distance
- Runs fall detection scoring (6+ points across 8 criteria = fall frame)
- Tracks consecutive fall frames (3+ = confirmed fall)
- Tracks shoulder Y-drop velocity for sudden falls
- Draws skeleton overlay on canvas (green = normal, red = fall)
- 5-second cooldown between fall alert callbacks

**`useFallAlert`** — Handles alert feedback:
- Creates square-wave audio tones via Web Audio API (880Hz/660Hz alternating pattern)
- Triggers device vibration pattern on supported devices

**`useMockAI`** — Manages simulated dashboard state:
- Generates respiratory rate vitals data every 2 seconds
- Tracks patient count, active alerts, system health
- Provides addAlert/clearFallStatus callbacks for real fall detection integration

**`useAlertWebSocket`** — Emergency alert data source:
- Attempts real WebSocket connection first
- Falls back to simulated alerts (every 5 seconds, 60% chance) if WebSocket unavailable
- Supports alert resolution

### Fall Detection Algorithm
The fall detection uses a weighted scoring system across multiple body metrics:

| Criterion | Score | Description |
|-----------|-------|-------------|
| Torso angle > 45° | +3 | Torso tilted beyond threshold |
| Torso angle > 60° | +2 | Significantly tilted |
| Torso angle > 75° | +2 | Nearly horizontal |
| Shoulders Y > 0.5 | +2 | Shoulders in lower half of frame |
| Nose Y > 0.55 | +1 | Head low in frame |
| Hip-shoulder Y gap < 0.12 | +2 | Body compressed vertically |
| Body height < 0.25 | +1 | Person appears small (lying down) |
| Hip-shoulder dist < 0.08 | +1 | Torso compressed |
| Shoulder Y-drop > 0.15 | +3 | Rapid downward movement |
| Shoulder Y-drop > 0.08 | +1 | Moderate downward movement |

A frame scores as a "fall frame" at 6+ points. Three consecutive fall frames confirm a fall detection.

## Recent Changes
- 2026-02-21: Updated security dependencies
  - Updated glob from 10.x to 11.1.0 (npm override for transitive dependency via tailwindcss/sucrase)
  - @remix-run/router already at 1.23.2 via react-router-dom
  - Fixed root tsconfig.json to include proper lib/target/module settings for LSP type resolution
- 2026-02-21: Implemented real-time fall detection
  - Enhanced fall detection algorithm with multi-criteria scoring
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

## User Preferences
- None recorded yet

## Running the Project
- `npm run dev` starts Vite dev server on port 5000
- `npm run build` builds production bundle to `dist/`
- `npm run preview` serves the production build locally
- `npm run test` runs Vitest test suite
- `npm run lint` runs ESLint

## Deployment
- Deployment target: Static site
- Build command: `npm run build`
- Public directory: `dist/`
