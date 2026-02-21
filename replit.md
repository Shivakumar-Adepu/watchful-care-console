# Vitals-Vision AI

## Overview
Vitals-Vision AI is a full-stack healthcare monitoring dashboard built by DRK College of Engineering. It provides AI-powered, non-invasive patient monitoring with a privacy-first design. The system uses a device camera combined with multiple AI models (MediaPipe Pose, COCO-SSD, CNN-LSTM pattern recognition) to perform real-time fall detection, seizure/stumble detection, respiratory rate estimation, and body position classification — all processed client-side in the browser with no video data sent to any server.

The core idea is "Golden Hour" emergency response: detect patient falls and medical events as quickly as possible so caregivers can respond within the critical window. The system renders only a skeleton overlay (no raw video is stored or transmitted), preserving patient privacy.

## Tech Stack (All Implemented)

| Component | Technology | Status |
|-----------|-----------|--------|
| **Frontend** | React 18 + TypeScript + Vite 5 with Tailwind CSS and shadcn/ui | Active |
| **Backend** | Express.js with WebSocket (ws) for real-time communication | Active |
| **Database** | PostgreSQL via Drizzle ORM | Active |
| **Real-time** | WebSocket server at `/ws` for camera-to-dashboard communication | Active |
| **AI Models** | MediaPipe (33 key-point pose detection), COCO-SSD (person detection), CNN-LSTM (seizure/stumble pattern recognition) | Active |

## Key Features

### User Authentication
- Replit Auth (OpenID Connect) with Google, GitHub, X, Apple, and email/password login
- Session management via PostgreSQL-backed session store
- Protected routes: Dashboard, Alerts, Analytics require login
- Landing page shown to unauthenticated users
- User profile display with avatar and logout in header

### Dark Mode
- Full light/dark theme support with CSS custom properties
- Toggle button in header with Sun/Moon icons
- Persisted to localStorage across sessions
- All components adapt to dark mode via Tailwind's `dark:` variant

### Historical Analytics
- Analytics page (`/analytics`) with comprehensive alert data visualization
- Pie chart showing alert type distribution
- Bar chart showing peak alert hours (24h)
- Line chart showing alert trends over time by type
- Summary stats: total alerts, critical count, average confidence, pending count
- Data sourced from real PostgreSQL database via API

### Real-Time Fall Detection
- Uses MediaPipe Pose to extract 33 body landmarks from a live camera feed
- Multi-criteria fall scoring algorithm evaluating torso angle, shoulder position, hip-shoulder distance, nose position, body height compression, and velocity tracking
- Consecutive frame confirmation (3+ frames) to reduce false positives
- Body position classification: Standing, Sitting, Lying Down

### YOLO-Equivalent Person Detection (COCO-SSD)
- TensorFlow.js COCO-SSD model for real-time person detection
- Runs alongside MediaPipe for redundant detection
- Counts detected persons with bounding box overlays
- Uses lite_mobilenet_v2 base for optimal browser performance

### CNN-LSTM Pattern Recognition
- Temporal analysis of pose landmark sequences for seizure/stumble detection
- Extracts features: torso angle, shoulder width, wrist movement, ankle spread, knee bend, body symmetry
- Computes temporal features: oscillation rate, velocity variance, symmetry variance, position jitter
- Weighted scoring for seizure (threshold 0.7) and stumble (threshold 0.65) detection
- 60-frame sliding window buffer for temporal analysis
- Cooldown periods: 10s for seizure, 8s for stumble

### Alert System
- Audio alerts via Web Audio API on fall/seizure detection
- Device vibration on supported mobile devices
- Real-time alerts persisted to PostgreSQL database via Express.js API
- WebSocket broadcast to all connected clients
- Emergency Alert Log page (`/alerts`) with real-time WebSocket updates
- Alert types: Fall (critical), Seizure, Stumble, Respiratory, Movement

### Real-Time Communication
- WebSocket server at `/ws` for live alert broadcasting
- Auto-reconnect with 3-second retry on disconnect
- REST API for alert CRUD operations
- Alerts stored in PostgreSQL with full metadata

### Vitals Monitoring
- AI-derived respiratory rate estimation from micro-movement analysis
- Real-time line chart (Recharts) showing breaths/min over time
- Normal range reference lines (12-20 breaths/min)

## Pages & Routes

| Route | Page | Auth Required | Description |
|-------|------|--------------|-------------|
| `/` | Landing/Dashboard | No/Yes | Landing page for logged-out users, Dashboard for logged-in users |
| `/camera` | Camera | No | Mobile-optimized camera page for remote fall detection monitoring |
| `/alerts` | Alert Log | Yes | Dedicated emergency alert monitoring with camera feed and alert table |
| `/analytics` | Analytics | Yes | Historical analytics with charts for alert trends, peak hours, distribution |
| `*` | NotFound | No | 404 page |

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/health` | System health check with service statuses |
| GET | `/api/alerts` | List alerts (supports `?limit=N` query param) |
| POST | `/api/alerts` | Create new alert (validated with Zod schema) |
| PATCH | `/api/alerts/:id/resolve` | Resolve an alert by ID |
| WS | `/ws` | WebSocket for real-time alert streaming |

## Project Architecture

### Directory Structure
```
server/
├── index.ts              # Express server entry point, DB init, Vite middleware
├── db.ts                 # Drizzle ORM + pg Pool connection
├── storage.ts            # IStorage interface + DatabaseStorage implementation
├── routes.ts             # Express API routes (/api/alerts, /api/health)
├── websocket.ts          # WebSocket server (noServer mode, /ws path)
└── vite.ts               # Vite dev middleware + static file serving

shared/
└── schema.ts             # Drizzle table definitions + Zod insert schemas + types

src/
├── main.tsx              # App entry point
├── App.tsx               # Router setup, providers
├── index.css             # Global styles, Tailwind config
├── pages/
│   ├── Index.tsx          # Main dashboard page
│   ├── Camera.tsx         # Mobile camera page
│   ├── AlertLog.tsx       # Emergency alert log page
│   └── NotFound.tsx       # 404 page
├── components/
│   ├── NavLink.tsx
│   ├── dashboard/
│   │   ├── Header.tsx
│   │   ├── StatusCards.tsx
│   │   ├── LiveCameraFeed.tsx    # Main camera with all AI models integrated
│   │   ├── CameraFeed.tsx
│   │   ├── MobileCameraStreamer.tsx
│   │   ├── VitalsChart.tsx
│   │   ├── AlertLog.tsx
│   │   └── EmergencyAlertLog.tsx
│   └── ui/               # shadcn/ui components
├── hooks/
│   ├── usePoseDetection.ts       # MediaPipe Pose (33 keypoints, fall detection)
│   ├── usePersonDetection.ts     # COCO-SSD (YOLO-equivalent person detection)
│   ├── useSeizureDetection.ts    # CNN-LSTM pattern recognition (seizure/stumble)
│   ├── useFallAlert.ts           # Audio + vibration alerts
│   ├── useMockAI.ts              # Dashboard state + API integration
│   ├── useAlertWebSocket.ts      # Real WebSocket connection to /ws
│   ├── useWebRTCStream.ts
│   ├── use-mobile.tsx
│   └── use-toast.ts
├── lib/
│   └── utils.ts
└── test/
    ├── setup.ts
    └── example.test.ts

drizzle.config.ts          # Drizzle Kit configuration
```

### Database Schema (PostgreSQL)
```sql
CREATE TABLE alerts (
  id SERIAL PRIMARY KEY,
  alert_type TEXT NOT NULL,
  timestamp TIMESTAMP DEFAULT NOW() NOT NULL,
  confidence_score DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending',
  is_high_priority BOOLEAN NOT NULL DEFAULT FALSE,
  patient_id TEXT,
  room_number TEXT,
  body_position TEXT,
  detection_source TEXT
);
```

## Recent Changes
- 2026-02-21: QR code pairing & remote skeleton overlay
  - QRCodePairing component with QR code linking to /camera page for mobile pairing
  - useRemotePoseDetection hook: processes remote camera frames through MediaPipe Pose
  - EmergencyAlertLog renders 33-keypoint skeleton overlay on canvas from remote mobile feed
  - Body position classification (standing/sitting/lying), torso angle, confidence display
  - Fall detection on remote frames with visual alert overlay
  - QR code shown on dashboard and alerts page when no mobile feed is active
- 2026-02-21: Mobile camera streaming & notification system
  - WebSocket-based video frame streaming from mobile camera to alerts page
  - MobileCameraStreamer sends JPEG frames at 5fps via WebSocket relay
  - EmergencyAlertLog receives and displays remote mobile feed with device identification
  - Notification preferences system: email + phone number, severity filter, channel toggles
  - Backend notification service: SendGrid for email, Twilio for SMS
  - Notifications triggered automatically on alert creation based on user preferences
  - Input validation on notification preferences (email format, phone format, severity levels)
  - WebSocket frame validation (type, size limit 500KB, image prefix check)
- 2026-02-21: Expanded AI detection & enhanced alert monitoring
  - Added useAdvancedDetection hook for respiratory distress, patient agitation, elopement risk, and staff absence
  - Enhanced EmergencyAlertLog with category-based color coding (Mobility, Neurological, Respiratory, Safety)
  - Severity badges (Critical/High/Medium/Low) with confidence progress bars
  - AlertLog page redesigned with AI Detection Capabilities grid and expandable live feed
  - LiveCameraFeed integrated with advanced detection overlays (respiratory, agitation, elopement indicators)
  - Advanced events routed through useMockAI.addAlert for consistent data flow
  - Periodic staff absence check via interval when camera is active
  - Extended AlertType to include respiratory-distress, agitation, elopement, staff-absence
- 2026-02-21: Implemented full-stack architecture
  - Added Express.js backend server with Vite middleware integration
  - Set up PostgreSQL database with Drizzle ORM for alert persistence
  - Created WebSocket server at /ws for real-time alert broadcasting (noServer mode)
  - Integrated COCO-SSD (TensorFlow.js) for YOLO-equivalent person detection
  - Implemented CNN-LSTM pattern recognition for seizure/stumble detection
  - Updated frontend hooks to use real API and WebSocket instead of mock data
  - Added REST API endpoints for alert CRUD operations
  - Alerts now persisted to database and broadcast via WebSocket
- 2026-02-21: Implemented real-time fall detection
  - Enhanced fall detection algorithm with multi-criteria scoring
  - Added consecutive frame confirmation (3+ frames) to reduce false positives
  - Body position classification (standing/sitting/lying)
  - Audio alert (Web Audio API) and device vibration on fall detection

## Running the Project
- `npm run dev` starts Express server with Vite middleware on port 5000
- `npm run build` builds production bundle to `dist/`
- Server entry: `server/index.ts` (runs with tsx)

## Deployment
- Deployment target: Autoscale
- Build command: `npm run build`
- Run command: `node --import tsx server/index.ts`
