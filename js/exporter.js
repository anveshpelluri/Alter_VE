/**
 * Export Manager for Antigravity Video Editor v2.0
 * Translates project state into FFmpeg commands.
 * Handles multi-video resolution normalization, gaps, and audio mixing.
 */

import { ffmpegHandler } from './ffmpeg-handler.js';

export class Exporter {
    constructor(project, options = {}) {
        this.project = project;
        this.options = options;
        
        // Resolution Map
        this.resolutions = {
            '720p': { w: 1280, h: 720 },
            '1080p': { w: 1920, h: 1080 },
            '1440p': { w: 2560, h: 1440 },
            '4K': { w: 3840, h: 2160 }
        };
    }

    async hasAudioTrack(file) {
        return new Promise((resolve) => {
            const video = document.createElement('video');
            video.src = URL.createObjectURL(file);
            video.muted = true;
            
            video.onloadedmetadata = () => {
                const hasAudio = 
                    (video.webkitAudioDecodedByteCount > 0) ||
                    (video.audioTracks && video.audioTracks.length > 0) ||
                    (typeof video.mozHasAudio !== 'undefined' && video.mozHasAudio);
                
                URL.revokeObjectURL(video.src);
                resolve(!!hasAudio);
            };
            
            video.onerror = () => {
                URL.revokeObjectURL(video.src);
                resolve(false);
            };
            
            setTimeout(() => {
                URL.revokeObjectURL(video.src);
                resolve(false); 
            }, 2000);
        });
    }

    getDimensions() {
        const res = this.options.resolution || '1080p';
        const aspectRatio = this.options.aspectRatio || '16:9';
        
        // Get base height from resolution
        const baseResolution = this.resolutions[res] || this.resolutions['1080p'];
        const baseHeight = baseResolution.h;
        
        // Parse aspect ratio and calculate dimensions
        const [aw, ah] = aspectRatio.split(':').map(Number);
        const ratio = aw / ah;
        
        // Calculate width from height and aspect ratio
        const width = Math.round(baseHeight * ratio);
        // Ensure even dimensions for video encoding
        const finalWidth = width % 2 === 0 ? width : width + 1;
        
        return { w: finalWidth, h: baseHeight };
    }

    async export() {
        const cleanupFiles = [];
        try {
            const { video, caption, audio } = this.project.tracks;
            
            const { w: targetW, h: targetH } = this.getDimensions();
            console.log(`Exporting at ${targetW}x${targetH}`);

            // 1. Prepare Inputs & Analyze Audio
            const videoSort = [...video].sort((a, b) => a.start - b.start);
            const videoInputs = []; // Strings: v_input_0.mp4
            const videoMeta = [];   // { hasAudio: bool, duration: number }

            for (let i = 0; i < videoSort.length; i++) {
                const clip = this.project.getClipWithFile(videoSort[i]);
                const inputName = `v_input_${i}.mp4`;
                const data = await clip.file.arrayBuffer();
                await ffmpegHandler.writeFile(inputName, new Uint8Array(data));
                
                videoInputs.push(inputName);
                cleanupFiles.push(inputName);
                
                videoMeta.push({
                    hasAudio: await this.hasAudioTrack(clip.file),
                    duration: clip.end - clip.start, // Clip duration on timeline
                    sourceDur: clip.file.duration // We rely on ffmpeg trim logic
                });
            }

            const audioInputs = [];
            for (let i = 0; i < audio.length; i++) {
                const clip = this.project.getClipWithFile(audio[i]);
                const inputName = `a_input_${i}.mp3`;
                const data = await clip.file.arrayBuffer();
                await ffmpegHandler.writeFile(inputName, new Uint8Array(data));
                audioInputs.push(inputName);
                cleanupFiles.push(inputName);
            }

            // Load font
            try {
                const fontResponse = await fetch('assets/Roboto-Regular.ttf');
                if (fontResponse.ok) {
                    const fontData = new Uint8Array(await fontResponse.arrayBuffer());
                    await ffmpegHandler.writeFile('Roboto.ttf', fontData);
                    cleanupFiles.push('Roboto.ttf');
                }
            } catch (e) {}

            // 2. Build Filter Graph
            let filterPoints = []; // List of labels [v0], [v1] to concat
            let audioPoints = [];  // List of labels [a0], [a1] to concat
            let filterComplex = '';

            let currentTimelineTime = 0;

            videoSort.forEach((v, i) => {
                // A. Handle Gaps (Black Video + Silence)
                if (v.start > currentTimelineTime) {
                    const gapDur = v.start - currentTimelineTime;
                    // FIX: Small gaps (<0.04s) can cause ffmpeg issues, ignore
                    if (gapDur > 0.04) {
                        const gapId = `gap_${i}`;
                        // Black video
                        filterComplex += `color=c=black:s=${targetW}x${targetH}:d=${gapDur}:r=30[v${gapId}];`;
                        filterPoints.push(`[v${gapId}]`);
                        
                        // Silence
                        filterComplex += `anullsrc=r=44100:cl=stereo:d=${gapDur}[a${gapId}];`;
                        audioPoints.push(`[a${gapId}]`);
                    }
                }
                currentTimelineTime = v.end;

                // B. Process Video Block (Scale + Pad + Trim)
                // Normalize resolution logic
                const vLabel = `v_norm_${i}`;
                filterComplex += `[${i}:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2,setsar=1,`;
                filterComplex += `trim=start=${v.trimIn}:end=${v.trimIn + (v.end - v.start)},setpts=PTS-STARTPTS[${vLabel}];`;
                filterPoints.push(`[${vLabel}]`);

                // C. Process Audio Block
                const aLabel = `a_norm_${i}`;
                if (videoMeta[i].hasAudio) {
                    filterComplex += `[${i}:a]atrim=start=${v.trimIn}:end=${v.trimIn + (v.end - v.start)},asetpts=PTS-STARTPTS[${aLabel}];`;
                } else {
                    // Generate silence for this clip duration
                    const dur = v.end - v.start;
                    filterComplex += `anullsrc=r=44100:cl=stereo:d=${dur}[${aLabel}];`;
                }
                audioPoints.push(`[${aLabel}]`);
            });

            // Concat Video Streams
            const vConcatLabel = '[v_concatenated]';
            if (filterPoints.length > 0) {
                filterComplex += `${filterPoints.join('')}concat=n=${filterPoints.length}:v=1:a=0${vConcatLabel};`;
            } else {
                // Audio-only project: Generate black video for the duration of the project
                const totalDuration = this.project.duration || 5; 
                filterComplex += `color=c=black:s=${targetW}x${targetH}:d=${totalDuration}:r=30${vConcatLabel};`;
            }

            // Concat Video Audio Streams
            const vaConcatLabel = '[va_concatenated]';
            if (audioPoints.length > 0) {
                filterComplex += `${audioPoints.join('')}concat=n=${audioPoints.length}:v=0:a=1${vaConcatLabel};`;
            } else {
                // Generate silence for the project duration
                const totalDuration = this.project.duration || 5;
                filterComplex += `anullsrc=r=44100:cl=stereo:d=${totalDuration}${vaConcatLabel};`;
            }

            // D. Overlay Captions
            let lastVLabel = vConcatLabel;
            
            // Filter valid captions
            const validCaptions = caption.filter(c => c.end > 0);
            
            validCaptions.forEach((cap, i) => {
                const escapedText = cap.text.replace(/'/g, "'\\\\\\''").replace(/:/g, "\\\\:");
                const style = cap.style || { fontSize: 24, color: '#ffffff', position: 'bottom', backgroundColor: '#000000' };
                
                // Scale font size based on height
                const fontSize = Math.round((style.fontSize / 720) * targetH);
                
                const y = style.position === 'top' ? 'h*0.15' : (style.position === 'center' ? '(h-text_h)/2' : 'h-text_h-h*0.15');
                
                // Support custom x,y positions
                let xPos = '(w-text_w)/2';
                let yPos = y;
                if (style.position === 'custom' && style.x !== undefined && style.y !== undefined) {
                    xPos = `w*${style.x / 100}-text_w/2`;
                    yPos = `h*${style.y / 100}-text_h/2`;
                }
                const nextLabel = `[vcap${i}]`;
                
                // Convert hex color to FFmpeg format (remove # if present)
                const bgColor = (style.backgroundColor || '#000000').replace('#', '');
                
                filterComplex += `${lastVLabel}drawtext=fontfile=Roboto.ttf:text='${escapedText}':fontcolor=${style.color}:fontsize=${fontSize}:x=${xPos}:y=${yPos}:box=1:boxcolor=${bgColor}@0.7:enable='between(t,${cap.start},${cap.end})'${nextLabel};`;
                lastVLabel = nextLabel;
            });

            // E. Mix External Audio
            let finalAudioLabel = '[audio_final]';
            let audioMixInputs = [vaConcatLabel];

            audio.forEach((clip, i) => {
                const inputIdx = videoInputs.length + i; 
                const labelName = `ext_a_${i}`;  
                const trimDur = clip.end - clip.start;
                const delayMs = Math.round(clip.start * 1000);
                
                filterComplex += `[${inputIdx}:a]atrim=start=${clip.trimIn}:end=${clip.trimIn + trimDur},asetpts=PTS-STARTPTS,adelay=${delayMs}|${delayMs}[${labelName}];`;
                audioMixInputs.push(`[${labelName}]`);
            });

            if (audioMixInputs.length > 1) {
                filterComplex += `${audioMixInputs.join('')}amix=inputs=${audioMixInputs.length}:duration=longest[mixed_a]`;
                finalAudioLabel = '[mixed_a]';
            } else {
                if (filterComplex.endsWith(';')) filterComplex = filterComplex.slice(0, -1);
                finalAudioLabel = vaConcatLabel;
            }

            // 3. Execute
            const args = [];
            videoInputs.forEach(name => args.push('-i', name));
            audioInputs.forEach(name => args.push('-i', name));
            
            const outName = `export_${Date.now()}.mp4`;
            const finalArgs = [
                ...args,
                '-filter_complex', filterComplex,
                '-map', lastVLabel,
                '-map', finalAudioLabel,
                '-c:v', 'libx264',
                '-preset', 'ultrafast',
                '-c:a', 'aac',
                '-shortest',
                outName
            ];

            console.log('Exporting with args:', finalArgs);
            await ffmpegHandler.exec(finalArgs);
            
            const fileData = await ffmpegHandler.readFile(outName);
            const blob = new Blob([fileData.buffer], { type: 'video/mp4' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `edited_video_${Date.now()}.mp4`;
            a.click();
            
            setTimeout(() => URL.revokeObjectURL(url), 1000);

            return true;
        } catch (error) {
            console.error('Export failed:', error);
            throw error;
        } finally {
            for (const file of cleanupFiles) {
                try { await ffmpegHandler.deleteFile(file); } catch (e) {}
            }
        }
    }
}
