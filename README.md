# Alter - Browser-Based Video Editor

A modern, browser-based video editor built with vanilla JavaScript and FFmpeg.wasm. Edit videos, add audio, create captions, and export directly from your browser.

![Alter Video Editor](https://img.shields.io/badge/Status-Live-brightgreen)

## 🚀 Live Demo

[**Try Alter Now →**](https://magnetic-glenn-panvesh.vercel.app)

## ✨ Features

### Video Editing
- **Import Videos** - Drag & drop or click to import video clips
- **Multi-track Timeline** - Video, Audio, and Caption tracks
- **Trim & Split** - Trim clips from edges or split at playhead (press `S`)
- **Drag & Reorder** - Move clips along the timeline

### Audio
- **Add Audio Tracks** - Import MP3/WAV audio files
- **Waveform Visualization** - See audio waveforms on timeline
- **Audio Mixing** - Combine video audio with separate audio tracks

### Captions
- **Add Text Captions** - Create and position text overlays
- **Style Customization** - Font color, background, size
- **Drag to Position** - Click and drag captions on preview
- **Inline Editing** - Double-click captions to edit text

### Export
- **Multiple Resolutions** - 720p, 1080p, 1440p, 4K
- **Aspect Ratios** - 16:9, 9:16 (vertical), 1:1 (square), 4:3
- **Browser-based Rendering** - Uses FFmpeg.wasm (no server required)

### User Experience
- **Focus Mode** - Expand preview, hide timeline for immersive viewing
- **Keyboard Shortcuts** - Space (play/pause), S (split), Ctrl+Z/Y (undo/redo), Ctrl+C/V/D (copy/paste/duplicate)
- **Glassmorphism UI** - Modern, clean interface with Fira Code font
- **Real-time Preview** - See changes instantly

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Space` | Play/Pause |
| `S` | Split clip at playhead |
| `Delete` | Delete selected clip |
| `←` / `→` | Previous/Next frame |
| `Ctrl+Z` | Undo |
| `Ctrl+Y` | Redo |
| `Ctrl+C` | Copy clip |
| `Ctrl+V` | Paste clip at playhead |
| `Ctrl+D` | Duplicate clip |

## 🛠️ Technology Stack

- **Frontend**: Vanilla JavaScript, HTML5, CSS3
- **Video Processing**: [FFmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm)
- **Styling**: Custom CSS with CSS Variables, Glassmorphism design
- **Font**: [Fira Code](https://fonts.google.com/specimen/Fira+Code)

## 📦 Project Structure

```
alter/
├── index.html          # Main HTML file
├── vercel.json         # Vercel deployment config
├── css/
│   ├── variables.css   # CSS custom properties
│   ├── glass.css       # Glassmorphism styles
│   ├── main.css        # Core styles
│   └── timeline.css    # Timeline component styles
├── js/
│   ├── app.js          # Main application logic
│   ├── project.js      # Project state management
│   ├── timeline-v2.js  # Timeline component
│   ├── preview-renderer.js  # Canvas preview rendering
│   ├── exporter.js     # Video export logic
│   ├── ffmpeg-handler.js    # FFmpeg.wasm wrapper
│   ├── audio-engine.js # Web Audio API handling
│   ├── waveform.js     # Audio waveform generation
│   └── history.js      # Undo/Redo system
├── lib/
│   └── ffmpeg/         # FFmpeg.wasm library files
└── assets/
    └── Roboto-Regular.ttf  # Font for captions
```

## 🚀 Deployment

### Vercel (Recommended)

The project includes `vercel.json` with required security headers for SharedArrayBuffer:

```json
{
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "Cross-Origin-Embedder-Policy", "value": "require-corp" },
        { "key": "Cross-Origin-Opener-Policy", "value": "same-origin" }
      ]
    }
  ]
}
```

Deploy with:
```bash
npx vercel --prod
```

### Local Development

Simply serve the files with any static server that supports the COOP/COEP headers:

```bash
npx serve -s . --cors
```

## ⚠️ Browser Requirements

- **Chrome 92+** or **Edge 92+** recommended
- SharedArrayBuffer support required (enabled by COOP/COEP headers)
- Hardware acceleration recommended for smooth playback

## 📄 License

MIT License

---

Built with ❤️ using vanilla JavaScript
