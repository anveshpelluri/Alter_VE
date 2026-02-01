/**
 * Audio feature for Antigravity Video Editor
 */
import { ffmpegHandler } from './ffmpeg-handler.js';

export class AudioTool {
    constructor() {
        this.audioFile = null;
        this.initUI();
    }

    initUI() {
        this.fileInput = document.getElementById('audio-file-input');
        this.applyBtn = document.getElementById('apply-audio');
        this.modeRadios = document.getElementsByName('audio-mode');

        this.fileInput.addEventListener('change', (e) => {
            this.audioFile = e.target.files[0];
            if (this.audioFile) {
                window.app.showToast(`Selected: ${this.audioFile.name}`, 'info');
            }
        });

        this.applyBtn.addEventListener('click', () => this.applyAudio());
    }

    async applyAudio() {
        const videoFile = window.app.currentVideo;
        if (!videoFile || !this.audioFile) {
            window.app.showToast('Load a video and audio file first.', 'error');
            return;
        }

        const mode = Array.from(this.modeRadios).find(r => r.checked).value;

        try {
            document.getElementById('loading-overlay').style.display = 'flex';
            document.getElementById('loading-text').textContent = 'Processing audio...';

            const vidName = `video_${Date.now()}.mp4`;
            const audName = `audio_${Date.now()}.mp3`;
            const outName = `output_${Date.now()}.mp4`;

            await ffmpegHandler.writeFile(vidName, new Uint8Array(await videoFile.arrayBuffer()));
            await ffmpegHandler.writeFile(audName, new Uint8Array(await this.audioFile.arrayBuffer()));

            let args = [];
            if (mode === 'replace') {
                args = [
                    '-i', vidName,
                    '-i', audName,
                    '-map', '0:v',
                    '-map', '1:a',
                    '-c:v', 'copy',
                    '-shortest',
                    outName
                ];
            } else {
                // Mix audio
                args = [
                    '-i', vidName,
                    '-i', audName,
                    '-filter_complex', '[0:a][1:a]amix=inputs=2:duration=first[a]',
                    '-map', '0:v',
                    '-map', '[a]',
                    '-c:v', 'copy',
                    outName
                ];
            }

            await ffmpegHandler.exec(args);

            const result = await ffmpegHandler.readFile(outName);
            const blob = new Blob([result.buffer], { type: 'video/mp4' });
            const url = URL.createObjectURL(blob);
            
            const a = document.createElement('a');
            a.href = url;
            a.download = `audio_${videoFile.name}`;
            a.click();

            // Cleanup
            await ffmpegHandler.ffmpeg.deleteFile(vidName);
            await ffmpegHandler.ffmpeg.deleteFile(audName);
            await ffmpegHandler.ffmpeg.deleteFile(outName);

            window.app.showToast('Audio processed! Video downloaded.', 'success');
            document.getElementById('loading-overlay').style.display = 'none';
        } catch (error) {
            console.error('Audio processing failed:', error);
            window.app.showToast('Error processing audio.', 'error');
            document.getElementById('loading-overlay').style.display = 'none';
        }
    }
}
