/**
 * Merge feature for Antigravity Video Editor
 */
import { ffmpegHandler } from './ffmpeg-handler.js';

export class MergeTool {
    constructor() {
        this.videos = [];
        this.initUI();
    }

    initUI() {
        this.mergeList = document.getElementById('merge-list');
        this.fileInput = document.getElementById('merge-file-input');
        this.applyBtn = document.getElementById('apply-merge');

        this.fileInput.addEventListener('change', (e) => this.handleFiles(e));
        this.applyBtn.addEventListener('click', () => this.applyMerge());
    }

    handleFiles(e) {
        const files = Array.from(e.target.files);
        files.forEach(file => {
            this.videos.push(file);
            this.addToListUI(file);
        });
    }

    addToListUI(file) {
        if (this.videos.length === 1) this.mergeList.innerHTML = '';
        
        const item = document.createElement('div');
        item.className = 'glass-card';
        item.style.display = 'flex';
        item.style.justifyContent = 'space-between';
        item.style.alignItems = 'center';
        item.style.padding = '8px';
        
        item.innerHTML = `
            <span style="font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${file.name}</span>
            <button class="tool-btn" style="width: 24px; height: 24px; font-size: 12px; color: var(--accent-red)">×</button>
        `;

        item.querySelector('button').onclick = () => {
            this.videos = this.videos.filter(v => v !== file);
            item.remove();
            if (this.videos.length === 0) {
                this.mergeList.innerHTML = '<p style="font-size: 12px; color: var(--text-tertiary)">Add more videos to merge...</p>';
            }
        };

        this.mergeList.appendChild(item);
    }

    async applyMerge() {
        if (this.videos.length < 2) {
            window.app.showToast('Add at least 2 videos to merge.', 'error');
            return;
        }

        try {
            document.getElementById('loading-overlay').style.display = 'flex';
            document.getElementById('loading-text').textContent = 'Merging videos...';

            // Create concat list file
            let concatContent = '';
            const inputNames = [];
            for (let i = 0; i < this.videos.length; i++) {
                const name = `input${i}_${Date.now()}.mp4`;
                const data = new Uint8Array(await this.videos[i].arrayBuffer());
                await ffmpegHandler.writeFile(name, data);
                concatContent += `file ${name}\n`;
                inputNames.push(name);
            }

            const encoder = new TextEncoder();
            await ffmpegHandler.writeFile('list.txt', encoder.encode(concatContent));

            // Execute concat
            await ffmpegHandler.exec([
                '-f', 'concat',
                '-safe', '0',
                '-i', 'list.txt',
                '-c', 'copy',
                'merged.mp4'
            ]);

            // Read result
            const result = await ffmpegHandler.readFile('merged.mp4');
            const blob = new Blob([result.buffer], { type: 'video/mp4' });
            const url = URL.createObjectURL(blob);
            
            const a = document.createElement('a');
            a.href = url;
            a.download = `merged_video.mp4`;
            a.click();

            // Cleanup
            for (const name of inputNames) {
                await ffmpegHandler.ffmpeg.deleteFile(name);
            }
            await ffmpegHandler.ffmpeg.deleteFile('list.txt');
            await ffmpegHandler.ffmpeg.deleteFile('merged.mp4');

            document.getElementById('loading-overlay').style.display = 'none';
            window.app.showToast('Merge complete! Video downloaded.', 'success');
        } catch (error) {
            console.error('Merge failed:', error);
            window.app.showToast('Error during merge. Check formats.', 'error');
            document.getElementById('loading-overlay').style.display = 'none';
        }
    }
}
