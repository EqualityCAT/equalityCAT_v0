signbridge-cambodia
│
├── public
│   ├── models
│   │   └── signbridge_v1
│   │       ├── model.json
│   │       └── group1-shard1of1.bin
│   │
│   ├── mediapipe
│   │   ├── wasm
│   │   └── hand_landmarker.task
│   │
│   ├── phrases
│   │   └── phrases.json
│   │
│   ├── audio
│   │   ├── help_001.mp3
│   │   └── thank_you_001.mp3
│   │
│   ├── videos
│   │   ├── help_001.mp4
│   │   └── thank_you_001.mp4
│   │
│   ├── documents
│   │   ├── user_guide.pdf
│   │   └── phrasebook.pdf
│   │
│   ├── manifest.webmanifest
│   └── service-worker.js
│
├── src
│   ├── components
│   │   ├── Camera.jsx
│   │   ├── RecognitionResult.jsx
│   │   ├── PhraseSelector.jsx
│   │   ├── SignVideo.jsx
│   │   └── OfflineStatus.jsx
│   │
│   ├── services
│   │   ├── mediapipe.js
│   │   ├── recognition.js
│   │   ├── audio.js
│   │   └── phraseService.js
│   │
│   ├── pages
│   │   ├── Home.jsx
│   │   ├── SignToKhmer.jsx
│   │   ├── KhmerToSign.jsx
│   │   └── Documents.jsx
│   │
│   └── App.jsx
│
├── docs
│   ├── architecture.md
│   ├── dataset_documentation.md
│   ├── model_card.md
│   └── testing_report.md
│
└── package.json