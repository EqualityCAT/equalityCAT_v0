# Fix: blank page at http://localhost:5173/

The HTML entry point loads `/src/main.jsx`. If that file is missing, Vite can still display the page URL while React never mounts, leaving a blank screen.

## Required files

Make sure your project contains:

```text
signbridge-cambodia/
├── index.html
├── package.json
├── vite.config.js
├── src/
│   ├── main.jsx
│   ├── App.jsx
│   ├── styles.css
│   ├── data/phrases.js
│   └── services/phraseService.js
└── tests/
    └── phraseService.test.js
```

## Run from the project root

```bash
npm install
npm run dev
```

Open the exact URL printed by Vite, usually `http://localhost:5173/`.

To check the phrase data and search helpers without opening the app:

```bash
npm test
```

If the page is still blank:

1. Stop Vite with `Ctrl+C`.
2. Confirm the terminal is in the folder containing `package.json`.
3. Confirm `src/main.jsx` exists.
4. Restart with `npm run dev`.
5. In the browser, use `Ctrl+Shift+R` to hard-refresh.
6. Open Developer Tools → Console and inspect the first red error.

The fixed `main.jsx` includes a React error boundary so a render error is shown on the page instead of silently leaving an empty screen.

## Important prototype status

The camera preview and phrase-selection UI are prototype functionality. The KSL recognition prediction remains simulated until a trained, community-validated model is connected. Do not present the simulated sample as a real AI result.
