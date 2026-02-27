# Vitals-Vision AI

## Project info

**Local URL**: `http://localhost:5000`

## How can I edit this code?

There are several ways of editing your application.

**Use your preferred IDE**

If you want to work locally using your own IDE, you can clone this repo and push changes.

The only requirement is having Node.js & npm installed - [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating)

Follow these steps:

```sh
# Step 1: Clone the repository using the project's Git URL.
git clone <YOUR_GIT_URL>

# Step 2: Navigate to the project directory.
cd <YOUR_PROJECT_NAME>

# Step 3: Install the necessary dependencies.
npm i

# Step 4: Start the development server with auto-reloading and an instant preview.
npm run dev
```

**Edit a file directly in GitHub**

- Navigate to the desired file(s).
- Click the "Edit" button (pencil icon) at the top right of the file view.
- Make your changes and commit the changes.

**Use GitHub Codespaces**

- Navigate to the main page of your repository.
- Click on the "Code" button (green button) near the top right.
- Select the "Codespaces" tab.
- Click on "New codespace" to launch a new Codespace environment.
- Edit files directly within the Codespace and commit and push your changes once you're done.

## Band strap integration

The app can integrate with a **wearable band strap** worn by the patient. The band is linked to a patient so the system can **detect which patient** is wearing it.

- **Link a band to a patient**: `POST /api/band-straps` with `{ "bandDeviceId": "...", "patientId": "...", "displayName": "optional" }`.
- **Detect patient by band**: `GET /api/band-straps/detect/:bandDeviceId` returns the linked `patientId` (and optional `displayName`).
- **List bands for a patient**: `GET /api/band-straps/patient/:patientId`.
- **Unlink a band**: `DELETE /api/band-straps/:bandDeviceId`.

When the band sends data (e.g. from a device or gateway), call the detect endpoint with its device ID to get the patient and associate vitals or alerts with that patient.

## What technologies are used for this project?

This project is built with:

- Vite
- TypeScript
- React
- shadcn-ui
- Tailwind CSS

## How can I deploy this project?

Build the app and run the server in production.

## Can I connect a custom domain?

Yes, you can!

How you connect a custom domain depends on where you host the app (Vercel, Render, Fly.io, etc.).
