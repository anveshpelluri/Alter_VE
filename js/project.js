/**
 * Project State Management for Antigravity Video Editor v2.0
 */

export class Project {
    constructor() {
        this.tracks = {
            video: [],    // [{id, file, start, end, trimIn, trimOut}]
            caption: [],  // [{id, text, start, end, style}]
            audio: []     // [{id, file, start, end, trimIn, trimOut, volume}]
        };
        this.duration = 0;
        this.playhead = 0;
        this.zoom = 1; // 1 second = X pixels (dynamic)
        this.listeners = new Set();
        this.fileStore = new Map(); // Store File objects by clip ID
    }

    // --- State Methods ---

    addClip(trackType, clipData) {
        const id = clipData.id || Date.now() + Math.random();
        const newClip = { ...clipData, id };
        
        // Save file reference if it exists
        if (newClip.file) {
            this.fileStore.set(id, newClip.file);
            delete newClip.file; // Don't store in tracks object to keep it lean
        }

        this.tracks[trackType].push(newClip);
        this.updateDuration();
        this.emitChange('clip-added', { trackType, clip: this.getClipWithFile(newClip) });
        return id;
    }

    removeClip(trackType, clipId) {
        const index = this.tracks[trackType].findIndex(c => c.id === clipId);
        if (index !== -1) {
            const removedClip = this.tracks[trackType].splice(index, 1)[0];
            this.fileStore.delete(clipId);
            this.updateDuration();
            this.emitChange('clip-removed', { trackType, clip: removedClip });
            return true;
        }
        return false;
    }

    updateClip(trackType, clipId, changes) {
        const clip = this.tracks[trackType].find(c => c.id === clipId);
        if (clip) {
            // Handle file update if passed in changes
            if (changes.file) {
                this.fileStore.set(clipId, changes.file);
                delete changes.file;
            }

            Object.assign(clip, changes);
            this.updateDuration();
            this.emitChange('clip-updated', { trackType, clip: this.getClipWithFile(clip) });
            return true;
        }
        return false;
    }

    getClipWithFile(clip) {
        if (!clip) return null;
        return { ...clip, file: this.fileStore.get(clip.id) };
    }

    getClipAt(trackType, time) {
        const clip = this.tracks[trackType].find(clip => time >= clip.start && time <= clip.end);
        return this.getClipWithFile(clip);
    }

    setPlayhead(time) {
        this.playhead = Math.max(0, Math.min(time, this.duration));
        this.emitChange('playhead-moved', { time: this.playhead });
    }

    updateDuration() {
        let maxEnd = 0;
        Object.values(this.tracks).forEach(track => {
            track.forEach(clip => {
                if (clip.end > maxEnd) maxEnd = clip.end;
            });
        });
        this.duration = maxEnd;
    }

    // --- Event Emitter ---

    subscribe(callback) {
        this.listeners.add(callback);
        return () => this.listeners.delete(callback);
    }

    emitChange(type, data) {
        this.listeners.forEach(callback => callback({ type, data, project: this.toJSON() }));
    }

    toJSON() {
        // We include the files in a separate map that the History manager can handle
        return {
            tracks: JSON.parse(JSON.stringify(this.tracks)),
            files: Array.from(this.fileStore.entries()),
            duration: this.duration,
            playhead: this.playhead,
            zoom: this.zoom
        };
    }

    loadJSON(data) {
        this.tracks = JSON.parse(JSON.stringify(data.tracks)); // Deep clone
        this.duration = data.duration;
        this.playhead = data.playhead;
        this.zoom = data.zoom;
        
        // Restore FileStore
        this.fileStore.clear();
        if (data.files) {
            data.files.forEach(([id, file]) => {
                this.fileStore.set(id, file);
            });
        }

        this.emitChange('project-loaded', null);
    }
}
