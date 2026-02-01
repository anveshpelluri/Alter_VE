/**
 * Real-time Preview Renderer for Antigravity Video Editor v2.0
 * Composites video frames with caption overlays.
 */

export class PreviewRenderer {
    constructor(canvasId, videoElement, project) {
        this.canvas = document.getElementById(canvasId);
        this.ctx = this.canvas.getContext('2d');
        this.video = videoElement;
        this.project = project;
        
        this.isActive = false;
        this.frameId = null;
        
        this.init();
    }

    init() {
        // Match canvas size to video resolution when loaded
        this.video.addEventListener('loadedmetadata', () => {
            // Only set if we haven't explicitly set an aspect ratio yet
            if (!this.currentAspectRatio) {
                this.canvas.width = this.video.videoWidth;
                this.canvas.height = this.video.videoHeight;
                console.log('Canvas sized to:', this.canvas.width, 'x', this.canvas.height);
            }
        });

        // Draw first frame when data is ready
        this.video.addEventListener('loadeddata', () => {
            console.log('Video data loaded, drawing first frame');
            this.draw();
        });

        // EFF-005: Optimize loop
        this.video.addEventListener('play', () => this.start());
        this.video.addEventListener('pause', () => this.stop());
        this.video.addEventListener('seeked', () => this.draw());
        this.video.addEventListener('timeupdate', () => {
            // Redraw on time update when paused to show captions
            if (this.video.paused) this.draw();
        });

        // If video already has data, draw now
        this.canvas.width = this.canvas.width || 1920;
        this.canvas.height = this.canvas.height || 1080;
        this.draw();

    }

    setAspectRatio(ratioStr) {
        this.currentAspectRatio = ratioStr;
        const [w, h] = ratioStr.split(':').map(Number);
        
        // Use a base dimension to calculate canvas size
        const baseHeight = 1080;
        const ratio = w / h;
        
        // Calculate dimensions based on aspect ratio
        if (ratio >= 1) {
            // Landscape or square
            this.canvas.height = baseHeight;
            this.canvas.width = Math.round(baseHeight * ratio);
        } else {
            // Portrait (9:16)
            this.canvas.width = Math.round(baseHeight * ratio);
            this.canvas.height = baseHeight;
        }
        
        console.log(`Aspect ratio set to ${ratioStr}: ${this.canvas.width}x${this.canvas.height}`);
        this.draw();
    }

    start() {
        if (this.isActive) return;
        this.isActive = true;
        this.loop();
    }

    stop() {
        this.isActive = false;
        if (this.frameId) cancelAnimationFrame(this.frameId);
        this.frameId = null;
    }

    loop() {
        if (!this.isActive) return;
        this.draw();
        this.frameId = requestAnimationFrame(() => this.loop());
    }

    draw() {
        const { width, height } = this.canvas;
        if (width === 0 || height === 0) return;

        // 1. Determine if we are over a video clip
        const playhead = this.project.playhead;
        const activeClip = this.project.tracks.video.find(c => playhead >= c.start && playhead <= c.end);

        if (activeClip) {
            // Draw Video Frame
            this.ctx.drawImage(this.video, 0, 0, width, height);
        } else {
            // Gap or audio-only: Draw Black Background
            this.ctx.fillStyle = 'black';
            this.ctx.fillRect(0, 0, width, height);
        }

        // 2. Draw Active Captions based on PROJECT playhead
        const activeCaptions = this.project.tracks.caption.filter(c => 
            playhead >= c.start && playhead <= c.end
        );

        activeCaptions.forEach(cap => {
            this.drawCaption(cap);
        });
    }

    drawCaption(cap) {
        const { width, height } = this.canvas;
        const style = cap.style || { color: 'white', fontSize: 24, position: 'bottom' };
        
        this.ctx.save();
        
        const fontSize = (style.fontSize / 720) * height; // Scale relative to 720p
        this.ctx.font = `${fontSize}px Arial`;
        this.ctx.fillStyle = style.color || 'white';
        this.ctx.textAlign = 'center';
        this.ctx.textBaseline = 'middle';

        // Add shadow for readability
        this.ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
        this.ctx.shadowBlur = 4;
        this.ctx.shadowOffsetX = 2;
        this.ctx.shadowOffsetY = 2;

        let x, y;
        
        // Support custom x,y positioning
        if (style.position === 'custom' && style.x !== undefined && style.y !== undefined) {
            x = (style.x / 100) * width;
            y = (style.y / 100) * height;
        } else {
            // Default positions
            x = width / 2;
            y = height - (height * 0.15); // Default bottom

            if (style.position === 'top') y = height * 0.15;
            if (style.position === 'center') y = height / 2;
        }

        // Background box (optional, inspired by your caption implementation)
        const textMetrics = this.ctx.measureText(cap.text);
        const padding = fontSize * 0.5;
        this.ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
        this.ctx.fillRect(
            x - textMetrics.width / 2 - padding,
            y - fontSize / 2 - padding / 2,
            textMetrics.width + padding * 2,
            fontSize + padding
        );

        this.ctx.fillStyle = style.color || 'white';
        this.ctx.fillText(cap.text, x, y);
        
        this.ctx.restore();
    }
}
