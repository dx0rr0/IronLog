# IronLog

A workout tracker I built for myself and use every time I train. It's an offline-first PWA: it installs on your phone like an app, works without a connection, and keeps every workout on the device. The interface is in Spanish.

**Try it:** [ironlog-henna-ten.vercel.app](https://ironlog-henna-ten.vercel.app/). It works best on a phone, where you can install it to the home screen.

[![IronLog on a phone: home with the weekly goal, a workout with record markers and the set-by-set comparison, and the progress charts](docs/images/screenshots.png)](https://ironlog-henna-ten.vercel.app/)

<sub>Screenshots with sample data.</sub>

## What it does

- **Routines and free workouts.** Log every set with weight, reps and RIR. Starting a routine fills in the sets from your last session.
- **A suggestion for each set (Ghost).** Before a strength set it proposes the next step from your completed sets: a little more weight when you reached the top of the rep range at the planned RIR, otherwise one more rep or the same again. It's only a suggestion; what gets saved is what you actually did.
- **Records and comparison with last time.** When you complete a set, its number turns into ★ if it's a personal record (heaviest weight, more reps at the same weight or a better estimated 1RM) or ▲ if it beats the same set last session. Each exercise ends with a summary such as "★ 1 récord · ▲ 2 de 3 mejoradas", which opens the set-by-set comparison.
- **Plate math and estimated 1RM** while you type a set, using the plates you have.
- **Rest timer** that rings like a boxing bell and, with the app in the background, sends a notification when the rest ends (on Android, for rests up to about 5 minutes). Supersets get two separate rests: between exercises and between rounds.
- **Home screen** with a weekly goal (1 to 7 days), your streak and a calendar of the days you trained.
- **Progress:** weekly activity, sets per muscle group, any exercise over time, and body weight with its own chart.
- **165 exercises** to search by name, equipment, alias or muscle group, plus your own exercises.

## Your data stays on your phone

Workouts are stored in the browser's IndexedDB on your device. The deployed site only serves the code, and nothing is sent anywhere. The app asks the browser to keep the data persistent and reminds you to export a JSON backup every 14 days. The backup includes sessions, routines, your own exercises, body weight, plates and the weekly goal, and you can import it on another phone. I export mine and analyse my training with an LLM.

## How it's built

React 18, Vite and Tailwind CSS, with `vite-plugin-pwa` for the service worker and Recharts for the charts.

- `src/domain/`: training rules (Ghost suggestions, records, volume, weekly goal) and the exercise catalogue, with no React and no storage code.
- `src/infrastructure/`: IndexedDB persistence and backups.
- `src/presentation/`: screens grouped by feature, plus shared components.
- `src/app/`: state, navigation and wiring.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains the layers and the flow of a workout (in Spanish).

`npm test` runs 28 test scripts: domain and storage logic (with `fake-indexeddb`), backup round trips, and UI flows run with jsdom against the production build.

## Run it

You need Node.js.

```bash
npm ci             # install dependencies
npm run dev        # local server at http://localhost:5173
npm run build      # production build in dist/
npm test           # tests (run the build first: the UI tests use dist/)
```

With GNU Make, `make serve` installs what's missing and starts Vite; `make serve HOST=0.0.0.0` lets you open it from a phone on the same network.

The build is a static site, so any static host works. I deploy it to Vercel with `vercel --prod`.

## Install it on your phone

- **Android (Chrome):** open the link, then menu ⋮ → *Install app*.
- **iPhone (Safari):** open the link, then Share → *Add to Home Screen*.

Installing it as an app also makes the browser less likely to clear its storage.

## Changelog

Every version's changes are in [CHANGELOG.md](CHANGELOG.md) (in Spanish).
