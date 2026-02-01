/**
 * Audio Waveform Generator for Antigravity Video Editor v2.0
 */

export class WaveformGenerator {
    constructor() {
        this.cache = new Map();
        this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }

    /**
     * Generate peak data for an audio file
     * @param {File|Blob} file 
     * @param {number} width Pixels per second for scale
     */
    async generate(file, pixelsPerSecond = 50) {
        const cacheKey = `${file.name}_${file.size}_${file.lastModified}_${pixelsPerSecond}`;
        if (this.cache.has(cacheKey)) {
            return this.cache.get(cacheKey);
        }

        try {
            const arrayBuffer = await file.arrayBuffer();
            const audioBuffer = await this.audioCtx.decodeAudioData(arrayBuffer);
            
            const rawData = audioBuffer.getChannelData(0); // Use first channel
            const duration = audioBuffer.duration;
            const totalSamples = rawData.length;
            
            // We want roughly 1 sample per pixel
            const samplesPerPixel = Math.floor(totalSamples / (duration * pixelsPerSecond));
            const peaks = [];

            for (let i = 0; i < totalSamples; i += samplesPerPixel) {
                let max = 0;
                for (let j = 0; j < samplesPerPixel && i + j < totalSamples; j++) {
                    const abs = Math.abs(rawData[i + j]);
                    if (abs > max) max = abs;
                }
                peaks.push(max);
            }

            this.cache.set(cacheKey, peaks); // BUG-031 FIX: Use cacheKey not file.name
            return peaks;
        } catch (error) {
            console.error('Error generating waveform:', error);
            return [];
        }
    }

    /**
     * Draw peaks to a canvas
     */
    draw(canvas, peaks, color = '#F39C12') {
        const ctx = canvas.getContext('2d');
        const width = canvas.width;
        const height = canvas.height;
        
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = color;
        
        const barWidth = width / peaks.length;
        
        peaks.forEach((peak, i) => {
            const h = peak * height;
            const x = i * barWidth;
            const y = (height - h) / 2;
            ctx.fillRect(x, y, Math.max(1, barWidth - 1), h);
        });
    }
}

export const waveformGenerator = new WaveformGenerator();
