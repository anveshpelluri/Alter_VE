/**
 * Real-time Audio Engine for Antigravity Video Editor v2.0
 * Manages playback of multiple audio tracks synchronized with the video preview.
 */

export class AudioEngine {
    constructor(project, videoElement) {
        this.project = project;
        this.video = videoElement;
        this.clips = new Map(); // id -> { audio, sourceUrl }
        
        this.init();
    }

    init() {
        // Sync with video events
        this.video.addEventListener('play', () => this.playAll());
        this.video.addEventListener('pause', () => this.pauseAll());
        this.video.addEventListener('seeking', () => this.syncAll());
        this.video.addEventListener('timeupdate', () => this.syncAll());
        
        // Watch project for track changes
        this.project.subscribe(({ type, data }) => {
            if (type === 'clip-added' && data.trackType === 'audio') {
                this.loadClip(data.clip);
            }
            if (type === 'clip-removed' && data.trackType === 'audio') {
                this.unloadClip(data.clip.id); // BUG-030 FIX: Use data.clip.id
            }
        });
    }

    async loadClip(clip) {
        if (this.clips.has(clip.id)) return;
        
        const audio = new Audio();
        const sourceUrl = URL.createObjectURL(clip.file);
        audio.src = sourceUrl;
        audio.volume = clip.volume !== undefined ? clip.volume : 1.0;
        
        this.clips.set(clip.id, { audio, sourceUrl });
    }

    unloadClip(id) {
        const item = this.clips.get(id);
        if (item) {
            item.audio.pause();
            URL.revokeObjectURL(item.sourceUrl);
            this.clips.delete(id);
        }
    }

    playAll() {
        // Use project playhead (timeline time), not video.currentTime (clip-local time)
        const currentTime = this.project.playhead || 0;
        this.clips.forEach((item, id) => {
            const clip = this.project.tracks.audio.find(c => c.id === id);
            if (!clip) return;

            if (currentTime >= clip.start && currentTime <= clip.end) {
                const offset = currentTime - clip.start;
                item.audio.currentTime = offset + (clip.trimIn || 0);
                item.audio.play().catch(e => console.warn('Audio play blocked:', e));
            }
        });
    }

    pauseAll() {
        this.clips.forEach(item => item.audio.pause());
    }

    syncAll() {
        // Use project playhead (timeline time), not video.currentTime (clip-local time)
        const currentTime = this.project.playhead || 0;
        const isPlaying = !this.video.paused;

        this.clips.forEach((item, id) => {
            const clip = this.project.tracks.audio.find(c => c.id === id);
            if (!clip) return;

            const isWithin = currentTime >= clip.start && currentTime <= clip.end;
            
            if (isWithin) {
                const targetTime = (currentTime - clip.start) + (clip.trimIn || 0);
                
                // Only seek if de-synced significantly
                if (Math.abs(item.audio.currentTime - targetTime) > 0.1) {
                    item.audio.currentTime = targetTime;
                }

                if (isPlaying && item.audio.paused) {
                    item.audio.play().catch(e => {});
                } else if (!isPlaying && !item.audio.paused) {
                    item.audio.pause();
                }
            } else {
                if (!item.audio.paused) item.audio.pause();
            }
        });
    }
}
