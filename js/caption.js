/**
 * Caption feature for Antigravity Video Editor
 */
import { ffmpegHandler } from './ffmpeg-handler.js';

export class CaptionTool {
    constructor() {
        this.captions = [];
        this.initUI();
    }

    initUI() {
        this.list = document.getElementById('caption-list');
        this.addBtn = document.getElementById('add-caption');
        this.applyBtn = document.getElementById('apply-captions');

        this.addBtn.addEventListener('click', () => this.addCaption());
        this.applyBtn.addEventListener('click', () => this.applyCaptions());
    }

    addCaption() {
        const id = Date.now();
        const caption = { id, start: 0, end: 5, text: 'New Caption' };
        this.captions.push(caption);

        const row = document.createElement('div');
        row.className = 'glass-card';
        row.style.display = 'flex';
        row.style.flexDirection = 'column';
        row.style.gap = '8px';

        row.innerHTML = `
            <input type="text" class="glass-input" value="${caption.text}" placeholder="Text">
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
                <input type="number" class="glass-input" value="${caption.start}" placeholder="Start (sec)">
                <input type="number" class="glass-input" value="${caption.end}" placeholder="End (sec)">
            </div>
            <button class="glass-button" style="color: var(--accent-red); justify-content: center;">Remove</button>
        `;

        const inputs = row.querySelectorAll('input');
        inputs[0].oninput = (e) => caption.text = e.target.value;
        inputs[1].oninput = (e) => caption.start = parseFloat(e.target.value);
        inputs[2].oninput = (e) => caption.end = parseFloat(e.target.value);

        row.querySelector('button').onclick = () => {
            this.captions = this.captions.filter(c => c.id !== id);
            row.remove();
        };

        this.list.appendChild(row);
    }

    async applyCaptions() {
        const videoFile = window.app.currentVideo;
        if (!videoFile || this.captions.length === 0) {
            window.app.showToast('Load a video and add a caption first.', 'error');
            return;
        }

        try {
            document.getElementById('loading-overlay').style.display = 'flex';
            document.getElementById('loading-text').textContent = 'Burning captions...';

            const name = `input_${Date.now()}.mp4`;
            const outName = `captioned_${Date.now()}.mp4`;

            await ffmpegHandler.writeFile(name, new Uint8Array(await videoFile.arrayBuffer()));

            // Load font file into FFmpeg virtual filesystem
            const fontResponse = await fetch('/assets/Roboto-Regular.ttf');
            const fontData = new Uint8Array(await fontResponse.arrayBuffer());
            await ffmpegHandler.writeFile('Roboto.ttf', fontData);

            // Build drawtext filter chain with font file
            let filter = '';
            this.captions.forEach((cap, i) => {
                const escapedText = cap.text.replace(/'/g, "\\'").replace(/:/g, "\\:");
                filter += `drawtext=fontfile=Roboto.ttf:text='${escapedText}':fontcolor=white:fontsize=24:x=(w-text_w)/2:y=h-50:box=1:boxcolor=black@0.5:enable='between(t,${cap.start},${cap.end})'`;
                if (i < this.captions.length - 1) filter += ',';
            });

            await ffmpegHandler.exec([
                '-i', name,
                '-vf', filter,
                '-c:v', 'libx264',
                '-preset', 'ultrafast',
                '-c:a', 'copy',
                outName
            ]);

            const result = await ffmpegHandler.readFile(outName);
            const blob = new Blob([result.buffer], { type: 'video/mp4' });
            const url = URL.createObjectURL(blob);
            
            const a = document.createElement('a');
            a.href = url;
            a.download = `caption_${videoFile.name}`;
            a.click();

            // Cleanup
            await ffmpegHandler.ffmpeg.deleteFile(name);
            await ffmpegHandler.ffmpeg.deleteFile(outName);

            window.app.showToast('Captions burned successfully!', 'success');
            document.getElementById('loading-overlay').style.display = 'none';
        } catch (error) {
            console.error('Captioning failed:', error);
            window.app.showToast('Error burning captions. Check values.', 'error');
            document.getElementById('loading-overlay').style.display = 'none';
        }
    }
}
