/**
 * Trim feature for Antigravity Video Editor
 */
import { ffmpegHandler } from './ffmpeg-handler.js';

export class TrimTool {
    constructor(elements) {
        this.elements = elements;
        this.initUI();
    }

    initUI() {
        this.settingsPanel = document.getElementById('trim-settings');
        this.startInput = document.getElementById('trim-start');
        this.endInput = document.getElementById('trim-end');
        this.applyBtn = this.settingsPanel.querySelector('button');

        this.applyBtn.addEventListener('click', () => this.applyTrim());
    }

    async applyTrim() {
        const file = window.app.currentVideo;
        if (!file) {
            window.app.showToast('Please load a video first.', 'error');
            return;
        }

        const start = this.timeToSeconds(this.startInput.value);
        const end = this.timeToSeconds(this.endInput.value);

        if (start >= end) {
            window.app.showToast('Start time must be before end time.', 'error');
            return;
        }

        try {
            document.getElementById('loading-overlay').style.display = 'flex';
            document.getElementById('loading-text').textContent = 'Trimming video...';

            const name = `input_${Date.now()}.mp4`;
            const outName = `trimmed_${Date.now()}.mp4`;

            // Write file to FS
            const data = new Uint8Array(await file.arrayBuffer());
            await ffmpegHandler.writeFile(name, data);

            // Execute trim
            await ffmpegHandler.exec([
                '-ss', start.toString(),
                '-i', name,
                '-to', (end - start).toString(),
                '-c', 'copy',
                outName
            ]);

            // Read result
            const result = await ffmpegHandler.readFile(outName);
            const blob = new Blob([result.buffer], { type: 'video/mp4' });
            const url = URL.createObjectURL(blob);
            
            // Offer for download
            const a = document.createElement('a');
            a.href = url;
            a.download = `trim_${file.name}`;
            a.click();

            // Cleanup
            await ffmpegHandler.ffmpeg.deleteFile(name);
            await ffmpegHandler.ffmpeg.deleteFile(outName);

            document.getElementById('loading-overlay').style.display = 'none';
            window.app.showToast('Trim complete! Video downloaded.', 'success');
        } catch (error) {
            console.error('Trim failed:', error);
            window.app.showToast('Error during trim operation.', 'error');
            document.getElementById('loading-overlay').style.display = 'none';
        }
    }

    timeToSeconds(timeStr) {
        const parts = timeStr.split(':').map(Number);
        if (parts.length === 3) {
            return parts[0] * 3600 + parts[1] * 60 + parts[2];
        } else if (parts.length === 2) {
            return parts[0] * 60 + parts[1];
        }
        return Number(timeStr);
    }

    formatTime(seconds) {
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.floor(seconds % 60);
        return [h, m, s].map(v => v.toString().padStart(2, '0')).join(':');
    }

    updateInputs(start, end) {
        this.startInput.value = this.formatTime(start);
        this.endInput.value = this.formatTime(end);
    }
}
