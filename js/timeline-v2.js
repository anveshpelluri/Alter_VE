import { waveformGenerator } from './waveform.js';

export class TimelineV2 {
    constructor(containerId, project, onSeek) {
        this.container = document.getElementById(containerId);
        this.project = project;
        this.onSeek = onSeek;
        
        this.pixelsPerSecond = 50; // Dynamic based on zoom
        this.selectedClip = null;
        this.selectedType = null;
        this.waveformCache = new Map(); // id -> canvas element
        
        this.initUI();
        this.bindEvents();
        
        // Listen to project changes
        this.project.subscribe(({ type, data }) => {
            if (type === 'playhead-moved') {
                this.updatePlayhead();
            } else if (type === 'clip-removed') {
                if (data.clip) this.waveformCache.delete(data.clip.id);
                this.render();
            } else if (type === 'clip-updated') {
                // If we are dragging, we handle the visual update separately for performance
                if (!this.isDragging) this.render();
            } else {
                this.render();
            }
        });
        
        this.isDragging = false;
    }

    bindDropEvents() {
        const lanes = this.container.querySelectorAll('.track-lane');
        lanes.forEach(lane => {
            lane.addEventListener('dragover', (e) => {
                e.preventDefault();
                lane.classList.add('drag-over');
            });

            lane.addEventListener('dragleave', () => {
                lane.classList.remove('drag-over');
            });

            lane.addEventListener('drop', (e) => {
                e.preventDefault();
                lane.classList.remove('drag-over');
                
                const type = lane.dataset.type;
                const rect = lane.getBoundingClientRect();
                // Phase 14: No more 100px offset
                const x = e.clientX - rect.left + this.tracksContainer.scrollLeft;
                const time = Math.max(0, x / this.pixelsPerSecond);
                
                if (window._draggingMedia) {
                    const media = window._draggingMedia;
                    if (media.type === type || (media.type === 'video' && type === 'audio')) {
                        this.onMediaDrop(media, time, type);
                    }
                }
            });
        });
    }

    onMediaDrop(media, time, trackType) {
        const clip = {
            id: Date.now() + Math.random(),
            file: media.file,
            start: time,
            end: time + media.duration,
            thumbnail: media.thumbnail,
            trimIn: 0,
            trimOut: 0,
            name: media.name
        };

        if (trackType === 'caption') {
            clip.text = 'New Caption';
            clip.style = { color: '#ffffff', fontSize: 24, position: 'bottom' };
        }

        this.project.addClip(trackType, clip);
        window.app.history.push(`Imported ${media.name} to ${trackType}`);
    }

    initUI() {
        this.container.innerHTML = `
            <div class="timeline-v2">
                <div class="timeline-ruler" id="ruler"></div>
                <div class="timeline-tracks" id="tracks-container">
                    <div class="track-lane" data-type="video">
                        <div class="clip-container" id="video-clips"></div>
                    </div>
                    <div class="track-lane" data-type="audio">
                        <div class="clip-container" id="audio-clips"></div>
                    </div>
                    <div class="track-lane" data-type="caption">
                        <div class="clip-container" id="caption-clips"></div>
                    </div>
                    <div class="timeline-playhead" id="playhead" style="left: 0">
                        <div class="playhead-handle"></div>
                    </div>
                </div>
            </div>
        `;

        this.ruler = this.container.querySelector('#ruler');
        this.tracksContainer = this.container.querySelector('#tracks-container');
        this.playhead = this.container.querySelector('#playhead');
        this.bindDropEvents();
        
        this.render();
    }

    bindEvents() {
        this.ruler.addEventListener('mousedown', (e) => this.handleScrub(e));
        
        const handle = this.playhead.querySelector('.playhead-handle');
        handle.addEventListener('mousedown', (e) => {
            e.stopPropagation();
            this.handleScrub(e);
        });

        this.tracksContainer.addEventListener('wheel', (e) => {
            if (e.shiftKey) {
                this.tracksContainer.scrollLeft += e.deltaY;
                e.preventDefault();
            }
        });
    }

    handleScrub(e) {
        const moveHandler = (moveEvent) => {
            const rect = this.ruler.getBoundingClientRect();
            // Phase 14: Removed 100px offset
            const x = moveEvent.clientX - rect.left + this.tracksContainer.scrollLeft;
            const time = Math.max(0, x / this.pixelsPerSecond);
            this.onSeek(time);
        };

        const upHandler = () => {
            window.removeEventListener('mousemove', moveHandler);
            window.removeEventListener('mouseup', upHandler);
        };

        window.addEventListener('mousemove', moveHandler);
        window.addEventListener('mouseup', upHandler);
        moveHandler(e);
    }

    render() {
        this.autoZoom();
        this.renderRuler();
        this.updatePlayhead();
        this.renderClips();
    }

    autoZoom() {
        // Dynamically adjust pixelsPerSecond so content always fits with some padding
        const containerWidth = this.tracksContainer?.clientWidth || this.container.clientWidth;
        const minVisibleDuration = 30; // Show at least 30 seconds
        const projectDuration = this.project.duration || minVisibleDuration;
        
        // Add 10% padding to the right of the last clip
        const displayDuration = Math.max(minVisibleDuration, projectDuration * 1.1);
        
        // Calculate pixels per second to fit content in view
        const calculatedPPS = containerWidth / displayDuration;
        
        // Clamp between reasonable bounds (min 10px/s, max 100px/s)
        this.pixelsPerSecond = Math.max(10, Math.min(100, calculatedPPS));
    }

    renderRuler() {
        const width = Math.max(this.container.clientWidth, (this.project.duration + 5) * this.pixelsPerSecond);
        this.ruler.style.width = `${width}px`;
        this.ruler.innerHTML = '';

        const fragment = document.createDocumentFragment();
        const totalSeconds = Math.ceil(width / this.pixelsPerSecond);
        const step = 5;

        for (let i = 0; i <= totalSeconds; i++) {
            const tick = document.createElement('div');
            tick.className = 'ruler-tick';
            tick.style.left = `${i * this.pixelsPerSecond}px`;
            
            if (i % step === 0) {
                tick.classList.add('major');
                const label = document.createElement('div');
                label.className = 'ruler-label';
                label.textContent = this.formatTime(i);
                label.style.left = `${i * this.pixelsPerSecond}px`;
                fragment.appendChild(label);
            }
            fragment.appendChild(tick);
        }
        this.ruler.appendChild(fragment);
    }

    updatePlayhead() {
        const x = (this.project.playhead || 0) * this.pixelsPerSecond;
        this.playhead.style.transform = `translateX(${x}px)`;
    }

    renderClips() {
        const types = ['video', 'caption', 'audio'];
        types.forEach(type => {
            const container = this.container.querySelector(`#${type}-clips`);
            if (!container) return;
            
            container.innerHTML = '';
            const clips = this.project.tracks[type];
            const fragment = document.createDocumentFragment();
            
            // Calculate lanes for audio and caption tracks (for stacking overlaps)
            let lanes = new Map();
            let maxLane = 0;
            if (type === 'audio' || type === 'caption') {
                lanes = this.calculateLanes(clips);
                maxLane = Math.max(0, ...lanes.values());
            }
            
            // Calculate lane height as percentage of container
            const totalLanes = maxLane + 1;
            const laneHeightPct = 100 / totalLanes;
            const padding = 5; // percentage padding within each lane
            
            clips.forEach(clipData => {
                const clip = this.project.getClipWithFile(clipData);
                const el = document.createElement('div');
                el.className = `timeline-clip clip-${type}`;
                el.id = `clip-${clip.id}`; // Add ID for direct selection
                if (this.selectedClip && this.selectedClip.id === clip.id) {
                    el.classList.add('selected');
                }
                
                el.style.left = `${clip.start * this.pixelsPerSecond}px`;
                const width = (clip.end - clip.start) * this.pixelsPerSecond;
                el.style.width = `${width}px`;
                
                // Apply lane offset for audio/caption using percentages
                if (type === 'audio' || type === 'caption') {
                    const lane = lanes.get(clip.id) || 0;
                    el.style.height = `${laneHeightPct - padding}%`;
                    el.style.top = `${lane * laneHeightPct + padding/2}%`;
                }
                
                if (type === 'video' && clip.thumbnail) {
                    const strip = document.createElement('div');
                    strip.className = 'clip-thumb-strip';
                    const thumbCount = Math.ceil(width / 80);
                    for (let i = 0; i < thumbCount; i++) {
                        const img = document.createElement('img');
                        img.src = clip.thumbnail;
                        strip.appendChild(img);
                    }
                    el.appendChild(strip);
                }

                if (type === 'audio' && clip.file) {
                    const canvas = this.getOrCreateWaveformCanvas(clip);
                    el.appendChild(canvas);
                }

                const title = document.createElement('div');
                title.className = 'clip-title';
                title.textContent = this.getClipTitle(clip, type);
                
                const leftHandle = document.createElement('div');
                leftHandle.className = 'trim-handle trim-handle-left';
                leftHandle.dataset.side = 'left';

                const rightHandle = document.createElement('div');
                rightHandle.className = 'trim-handle trim-handle-right';
                rightHandle.dataset.side = 'right';

                el.appendChild(leftHandle);
                el.appendChild(title);
                el.appendChild(rightHandle);
                
                el.addEventListener('mousedown', (e) => {
                    e.stopPropagation();
                    this.selectClip(clip, type);
                    
                    if (e.target.classList.contains('trim-handle')) {
                        this.handleTrim(e, clip, type, e.target.dataset.side);
                    } else {
                        this.handleClipDrag(e, clip, type);
                    }
                });

                if (type === 'caption') {
                    el.addEventListener('dblclick', (e) => {
                        e.stopPropagation();
                        this.handleInlineEdit(el, clip);
                    });
                }

                fragment.appendChild(el);
            });
            container.appendChild(fragment);
        });
    }

    calculateLanes(clips) {
        const sorted = [...clips].sort((a, b) => a.start - b.start);
        const lanes = new Map();
        const laneEnds = []; // laneEnds[i] = end time of last clip in lane i
        
        for (const clip of sorted) {
            // Find first lane where clip fits (no overlap)
            let lane = 0;
            while (lane < laneEnds.length && clip.start < laneEnds[lane]) {
                lane++;
            }
            lanes.set(clip.id, lane);
            laneEnds[lane] = clip.end;
        }
        return lanes;
    }

    getOrCreateWaveformCanvas(clip) {
        if (this.waveformCache.has(clip.id)) {
            return this.waveformCache.get(clip.id);
        }

        const canvas = document.createElement('canvas');
        canvas.className = 'waveform-canvas';
        canvas.style.position = 'absolute';
        canvas.style.top = '0';
        canvas.style.left = '0';
        canvas.style.width = '100%';
        canvas.style.height = '100%';
        canvas.style.opacity = '0.5';
        canvas.style.pointerEvents = 'none';

        setTimeout(async () => {
            const width = (clip.end - clip.start) * this.pixelsPerSecond;
            // Adaptive track height based on container clientHeight / 3
            const trackHeight = this.tracksContainer.clientHeight / 3;
            const peaks = await waveformGenerator.generate(clip.file, this.pixelsPerSecond);
            canvas.width = width;
            canvas.height = trackHeight;
            waveformGenerator.draw(canvas, peaks);
        }, 0);

        this.waveformCache.set(clip.id, canvas);
        return canvas;
    }

    handleInlineEdit(el, clip) {
        const currentText = clip.text;
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'inline-edit-input';
        input.value = currentText;
        input.style.width = '100%';
        input.style.height = '100%';
        input.style.border = 'none';
        input.style.background = 'rgba(0,0,0,0.5)';
        input.style.color = 'white';
        input.style.padding = '0 5px';
        input.style.fontSize = '12px';
        input.style.borderRadius = '4px';

        el.innerHTML = '';
        el.appendChild(input);
        input.focus();
        input.select();

        const save = () => {
            const newText = input.value.trim();
            if (newText !== currentText) {
                this.project.updateClip('caption', clip.id, { text: newText });
                window.app.history.push('Edit caption text');
            }
            this.render();
        };

        input.addEventListener('blur', save);
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') save();
            if (e.key === 'Escape') this.render();
        });
    }

    selectClip(clip, type) {
        this.selectedClip = clip;
        this.selectedType = type;
        this.renderClips();
        
        window.dispatchEvent(new CustomEvent('clip-selected', { 
            detail: { clip, type } 
        }));
    }

    handleClipDrag(e, clip, type) {
        const startX = e.clientX;
        const initialStart = clip.start;
        const duration = clip.end - clip.start;
        const el = this.container.querySelector(`#clip-${CSS.escape(clip.id)}`);
        this.isDragging = true;

        const moveHandler = (moveEvent) => {
            const deltaX = moveEvent.clientX - startX;
            const deltaTime = deltaX / this.pixelsPerSecond;
            let newStart = Math.max(0, initialStart + deltaTime);
            
            // Direct DOM update for performance (allow free movement during drag)
            if (el) {
                el.style.left = `${newStart * this.pixelsPerSecond}px`;
            }

            // Store the intended position for use in upHandler
            this._dragNewStart = newStart;
        };

        const upHandler = () => {
            this.isDragging = false;
            let newStart = this._dragNewStart ?? initialStart;
            let finalStart = newStart;
            
            // Video swap-on-drop logic
            if (type === 'video') {
                const others = this.project.tracks.video.filter(c => c.id !== clip.id);
                for (const other of others) {
                    const newEnd = newStart + duration;
                    // Check if there's overlap
                    if (newStart < other.end && newEnd > other.start) {
                        // SWAP positions completely
                        const otherOriginalStart = other.start;
                        const otherDuration = other.end - other.start;
                        
                        // Move other clip to where this clip was originally
                        this.project.updateClip(type, other.id, {
                            start: initialStart,
                            end: initialStart + otherDuration
                        });
                        
                        // Move this clip to where other was originally
                        finalStart = otherOriginalStart;
                        break;
                    }
                }
            }
            
            // Update the dragged clip's position
            this.project.updateClip(type, clip.id, {
                start: finalStart,
                end: finalStart + duration
            });
            
            window.app.history.push(`${type} clip moved`);
            window.removeEventListener('mousemove', moveHandler);
            window.removeEventListener('mouseup', upHandler);
            this.render(); // Final render to sync everything
        };

        window.addEventListener('mousemove', moveHandler);
        window.addEventListener('mouseup', upHandler);
    }

    handleTrim(e, clip, type, side) {
        const startX = e.clientX;
        const initialStart = clip.start;
        const initialEnd = clip.end;
        const el = this.container.querySelector(`#clip-${CSS.escape(clip.id)}`);
        this.isDragging = true;

        const moveHandler = (moveEvent) => {
            const deltaX = moveEvent.clientX - startX;
            const deltaTime = deltaX / this.pixelsPerSecond;
            
            if (side === 'left') {
                let newStart = Math.max(0, Math.min(initialStart + deltaTime, initialEnd - 0.5));
                
                // Video overlap protection for left trim
                if (type === 'video') {
                    const others = this.project.tracks.video.filter(c => c.id !== clip.id);
                    for (const other of others) {
                        if (other.end <= initialStart && newStart < other.end) {
                            newStart = other.end; // Can't go before previous clip's end
                        }
                    }
                }
                
                const newWidth = (initialEnd - newStart) * this.pixelsPerSecond;
                
                if (el) {
                    el.style.left = `${newStart * this.pixelsPerSecond}px`;
                    el.style.width = `${newWidth}px`;
                }

                this.project.updateClip(type, clip.id, { 
                    start: newStart,
                    trimIn: (clip.trimIn || 0) + (newStart - initialStart) 
                });
            } else {
                let newEnd = Math.max(initialStart + 0.5, initialEnd + deltaTime);
                
                // Video overlap protection for right trim
                if (type === 'video') {
                    const others = this.project.tracks.video.filter(c => c.id !== clip.id);
                    for (const other of others) {
                        if (other.start >= initialEnd && newEnd > other.start) {
                            newEnd = other.start; // Can't go past next clip's start
                        }
                    }
                }
                
                const newWidth = (newEnd - initialStart) * this.pixelsPerSecond;
                
                if (el) {
                    el.style.width = `${newWidth}px`;
                }

                this.project.updateClip(type, clip.id, { 
                    end: newEnd,
                    trimOut: (clip.trimOut || 0) + (newEnd - initialEnd)
                });
            }
            this.waveformCache.delete(clip.id);
        };

        const upHandler = () => {
            this.isDragging = false;
            window.app.history.push(`${type} clip trimmed`);
            window.removeEventListener('mousemove', moveHandler);
            window.removeEventListener('mouseup', upHandler);
            this.render();
        };

        window.addEventListener('mousemove', moveHandler);
        window.addEventListener('mouseup', upHandler);
    }

    getClipTitle(clip, type) {
        if (type === 'caption') return clip.text;
        return clip.name || clip.file?.name || 'Clip';
    }

    formatTime(seconds) {
        const m = Math.floor(seconds / 60);
        const s = seconds % 60;
        return `${m}:${s.toString().padStart(2, '0')}`;
    }
}
