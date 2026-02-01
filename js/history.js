/**
 * History (Undo/Redo) Management for Antigravity Video Editor v2.0
 */

export class History {
    constructor(project, maxDepth = 50) {
        this.project = project;
        this.maxDepth = maxDepth;
        this.undoStack = [];
        this.redoStack = [];
        this.isWorking = false; // Prevent feedback loops
    }

    /**
     * Capture current state and push to undo stack
     */
    push(actionName) {
        if (this.isWorking) return;

        const state = this.project.toJSON();
        this.undoStack.push({
            name: actionName,
            state: state
        });

        // Limit depth
        if (this.undoStack.length > this.maxDepth) {
            this.undoStack.shift();
        }

        // Clear redo stack on new action
        this.redoStack = [];
        
        console.log(`History Push: ${actionName} (Stack: ${this.undoStack.length})`);
    }

    undo() {
        if (this.undoStack.length === 0 || this.isWorking) return;

        this.isWorking = true;
        
        // Save current state to redo stack
        const currentState = this.project.toJSON();
        this.redoStack.push({ state: currentState });

        // Pop last state and apply
        const lastAction = this.undoStack.pop();
        this.project.loadJSON(lastAction.state);
        
        this.isWorking = false;
        console.log(`History Undo: ${lastAction.name}`);
    }

    redo() {
        if (this.redoStack.length === 0 || this.isWorking) return;

        this.isWorking = true;

        // Save current state to undo stack
        const currentState = this.project.toJSON();
        this.undoStack.push({ state: currentState });

        // Pop redo state and apply
        const nextState = this.redoStack.pop();
        this.project.loadJSON(nextState.state);

        this.isWorking = false;
        console.log(`History Redo`);
    }

    clear() {
        this.undoStack = [];
        this.redoStack = [];
    }
}
