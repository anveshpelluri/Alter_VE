/**
 * Timeline component for Antigravity Video Editor
 */

export class Timeline {
    constructor(containerId, onSeek) {
        this.container = document.getElementById(containerId);
        this.onSeek = onSeek;
        this.duration = 0;
        this.currentTime = 0;
        this.selectionStart = 0;
        this.selectionEnd = 0;

        this.initUI();
    }

    initUI() {
        this.container.style.position = 'relative';
        this.container.innerHTML = `
            <div id="timeline-track" style="position: absolute; inset: 0; background: rgba(255,255,255,0.05); border-radius: 4px; cursor: pointer;">
                <div id="selection-overlay" style="position: absolute; top: 0; bottom: 0; background: rgba(10, 132, 255, 0.2); border-left: 2px solid var(--accent-blue); border-right: 2px solid var(--accent-blue); display: none;"></div>
                <div id="playhead" style="position: absolute; top: 0; bottom: 0; width: 2px; background: #fff; box-shadow: 0 0 10px rgba(255,255,255,0.5); pointer-events: none;">
                    <div style="position: absolute; top: -4px; left: -4px; width: 10px; height: 10px; background: #fff; border-radius: 50%;"></div>
                </div>
            </div>
        `;

        this.track = this.container.querySelector('#timeline-track');
        this.playhead = this.container.querySelector('#playhead');
        this.selection = this.container.querySelector('#selection-overlay');

        this.track.addEventListener('mousedown', (e) => this.handleTrackClick(e));
    }

    setDuration(duration) {
        this.duration = duration;
        this.selectionEnd = duration;
        this.updateUI();
    }

    updateCurrentTime(time) {
        if (this.duration === 0) return;
        this.currentTime = time;
        const percent = (time / this.duration) * 100;
        this.playhead.style.left = `${percent}%`;
    }

    setSelection(start, end) {
        this.selectionStart = start;
        this.selectionEnd = end;
        this.updateSelectionUI();
    }

    updateSelectionUI() {
        if (this.duration === 0) return;
        const startPercent = (this.selectionStart / this.duration) * 100;
        const endPercent = (this.selectionEnd / this.duration) * 100;
        this.selection.style.left = `${startPercent}%`;
        this.selection.style.width = `${endPercent - startPercent}%`;
        this.selection.style.display = 'block';
    }

    handleTrackClick(e) {
        if (this.duration === 0) return;
        const rect = this.track.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const percent = Math.max(0, Math.min(1, x / rect.width));
        const time = percent * this.duration;
        this.onSeek(time);
    }

    updateUI() {
        if (this.duration > 0) {
            this.updateCurrentTime(this.currentTime);
            this.updateSelectionUI();
        }
    }
}
