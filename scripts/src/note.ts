import { BaseModelEntity, Instance } from "cs_script/point_script";
import { createEntity } from "./utils/entity";
import { Vec } from "./utils/type_helper";
import { toggleCollisionWireframe } from "./hit_diagnostics";

export interface Frame {
    time: number;
    progress?: number;
    bodygroup?: number;
    isUp?: boolean;
    callback?: (this: Note) => void;
}

const LANE_START = 1929;
const LANE_HEIGHT = 740;
const LEFT_LANE = 896;
const SPACE = 64;
export const JUDGE_POINT = 0.93;

// Displacement of tag_target between the two compiled maodie_target_path frames.
const NOTE_TRAVEL = new Vec(0, -1351.6422, -418.3654);
const NOTE_DOWN = "hachimi_note_down";
const NOTE_UP = "hachimi_note_up";
const NOTE_PARKING_POSITION = new Vec(1000, 9999, -100);
const NOTE_ANGLES = { pitch: 0, yaw: 0, roll: 0 };

export class Note {
    _body: BaseModelEntity = null!;
    _head: BaseModelEntity = null!;
    _blocker: BaseModelEntity = null!;
    private parts: BaseModelEntity[] = [];
    targetPos: Vec = Vec.zero();

    async init(id: number) {
        const targetname = "mt_" + id
        const targetname_head = "mt_h_" + id;
        const targetname_blocker = "mt_bl_" + id;
        const animatedPart = {
            origin: NOTE_PARKING_POSITION,
            solid: 6,
            spawnflags: 256, // prop_dynamic: start with collision disabled
            use_animgraph: false,
            AnimateOnServer: true,
            StartingAnim: NOTE_DOWN,
            IdleAnim: NOTE_DOWN,
            IdleAnimationLoopMode: "ANIM_LOOP_MODE_LOOPING",
        };

        [this._body, this._head, this._blocker] = await Promise.all([
            createEntity<BaseModelEntity>(targetname, "prop_dynamic", {
                model: 'models/hachimi_maodie_native.vmdl',
                ...animatedPart,
            }),
            createEntity<BaseModelEntity>(targetname_head, "prop_dynamic", {
                model: 'models/hachimi_maodie_native_head.vmdl',
                ...animatedPart,
            }),
            createEntity<BaseModelEntity>(targetname_blocker, "prop_dynamic", {
                model: 'models/hachimi_maodie_native_blocker.vmdl',
                ...animatedPart,
            }),
        ]);


        // All three models use the same rig and a common world transform.
        this.parts = [this._body, this._head, this._blocker];
        this.hide();

        Instance.ConnectOutput(this._head, "OnTakeDamage", () => this._cb ? this._cb(0) : undefined);
        Instance.ConnectOutput(this._body, "OnTakeDamage", () => this._cb ? this._cb(1) : undefined);
    }

    private visible = false;
    private collisionEnabled = false;
    private wireframe = false;

    showCollisionWireframe(enabled: boolean) {
        const show = enabled && this.visible && this.collisionEnabled;
        if (this.wireframe === show) return;
        this.wireframe = show;
        toggleCollisionWireframe(this.parts);
    }

    disableCollision() {
        for (const target of this.parts) {
            Instance.EntFireAtTarget({ target, input: "DisableCollision" });
        }
        this.collisionEnabled = false;
        this.showCollisionWireframe(false);
    }

    private _up = false;
    get up() {
        return this._up;
    }

    set up(value: boolean) {
        if (value == this._up) {
            return;
        }

        this._up = value;
        this.setPose(value ? NOTE_UP : "hachimi_note_folded", value ? "maodie_flipup" : "hachimi_note_fold");
    }

    private setPose(idle: string, sequence?: string) {
        for (const target of this.parts) {
            Instance.EntFireAtTarget({ target, input: "SetIdleAnimationLooping", value: idle });
            Instance.EntFireAtTarget({
                target,
                input: sequence ? "SetAnimationNotLooping" : "SetAnimationLooping",
                value: sequence ?? idle,
            });
        }
    }

    private _positon = 0.0;
    get positon() {
        return this._positon;
    }

    set positon(value: number) {
        if (!Number.isFinite(value)) {
            return;
        }
        const position = Math.min(1, Math.max(0, value));
        if (position === this._positon || (position > 0 && position < 1 && Math.abs(position - this._positon) < 0.001)) {
            return;
        }
        this._positon = position;
        if (this.visible) {
            this.moveToProgress();
        }
    }

    private moveToProgress() {
        this.moveParts(this.targetPos.add(NOTE_TRAVEL.mul(this._positon)));
    }

    private moveParts(position: Vec) {
        for (const part of this.parts) {
            part.Teleport({ position, angles: NOTE_ANGLES });
        }
    }

    set bodygroup(value: number) {
        Instance.EntFireAtTarget({
            target: this._head,
            input: 'SetBodyGroup',
            value: 'maodie,' + value,
        })
    }

    private _cb: ((where: number) => void) | undefined = undefined;
    set onhit(cb: ((where: number) => void) | undefined) {
        this._cb = cb;
    }

    _keyframes: Frame[] = [];
    _frame = -1;

    reset() {
        this._up = false;
        this.positon = 0;
        this.setPose(NOTE_DOWN);
        this.bodygroup = 0;
        this._cb = undefined;

        this._keyframes = [];
        this._frame = -1;
    }

    hide() {
        this.visible = false;
        this.disableCollision();
        for (const target of this.parts) {
            Instance.EntFireAtTarget({ target, input: "TurnOff" });
        }
        this.moveParts(NOTE_PARKING_POSITION);
    }

    show() {
        this.visible = true;
        this.moveToProgress();
        for (const target of this.parts) {
            Instance.EntFireAtTarget({ target, input: "TurnOn" });
            Instance.EntFireAtTarget({ target, input: "EnableCollision" });
        }
        this.collisionEnabled = true;
    }

    addFrame(keyframe: Frame) {
        this._keyframes.push(keyframe);
    }

    setupFrames() {
        this._keyframes.sort((a, b) => a.time - b.time);

        let lastProgressFrame: Frame | null = null;

        for (let i = 0; i < this._keyframes.length; i++) {
            const frame = this._keyframes[i];
            if (frame.progress !== undefined) {
                // fill null progress before this frame
                if (!lastProgressFrame) {
                    for (let j = i - 1; j >= 0; j--) {
                        this._keyframes[j].progress = frame.progress;
                    }
                }

                lastProgressFrame = frame;
                continue;
            }

            if (!lastProgressFrame) {
                continue;
            }

            const nextframe = this._keyframes
                .slice(i + 1)
                .find(f => f.progress !== undefined);

            // if next frame not exists then use progress from last frame 
            if (!nextframe) {
                frame.progress = lastProgressFrame.progress;
                continue;
            }

            const duration = nextframe.time - lastProgressFrame.time;
            const ratio = duration === 0 ? 0 : (frame.time - lastProgressFrame.time) / duration;
            const additive = (nextframe.progress! - lastProgressFrame.progress!) * ratio;
            frame.progress = lastProgressFrame.progress! + additive;

            continue;
        }
    }

    clearFrames() {
        this._keyframes = [];
    }

    onTick(time: number) {
        if (!this._keyframes.length) {
            // 请输入文本
            return;
        }

        if (this._frame >= this._keyframes.length) {
            return;
        }

        if (time < this._keyframes[0].time) {
            const [frame] = this._keyframes;
            this.positon = frame.progress!;
            this._frame = -1;
            return;
        }

        let frameIndex = this._frame;

        for (let i = Math.max(0, frameIndex); i < this._keyframes.length; i++) {
            const frame = this._keyframes[i];

            if (time < frame.time) {
                frameIndex = i - 1;
                break;
            }

            frameIndex = i;

            if (i != this._frame) {
                if (frame.isUp !== undefined) {
                    this.up = frame.isUp;
                }

                if (frame.bodygroup !== undefined) {
                    this.bodygroup = frame.bodygroup;
                }

                if (frame.callback) {
                    frame.callback.bind(this)();
                }
            }
        }

        this._frame = frameIndex;
        const frame = this._keyframes[frameIndex];
        if (!frame) {
            return;
        }

        const nextframe = this._keyframes[frameIndex + 1];

        // reach end of keyframes
        if (!nextframe) {
            this.positon = frame.progress!;

            // use lastIndex + 1 to mark all frame has reached
            this._frame = this._keyframes.length;

            return;
        }

        const timediff = nextframe.time - frame.time;
        const ratio = timediff ? (time - frame.time) / (nextframe.time - frame.time) : 0;
        const additive = (nextframe.progress! - frame.progress!) * ratio;

        this.positon = Math.min(Math.max(frame.progress! + additive, 0), 1);
    }
}

export class NotePool {
    _lastNoteIndex = 0;
    _pool: Note[] = [];

    async rent(lane: number): Promise<Note> {
        let result = this._pool.pop();
        if (!result) {
            result = new Note();
            await result.init(this._lastNoteIndex++);
        }

        result.reset();
        result.targetPos = new Vec(LEFT_LANE + lane * SPACE, LANE_START, LANE_HEIGHT);
        return result;
    }

    returnNote(note: Note) {
        note.hide();
        note.reset();
        this._pool.push(note);
    }
}
