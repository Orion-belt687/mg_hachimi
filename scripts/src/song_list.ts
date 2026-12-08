import { Instance } from "cs_script/point_script";
import type { HachimiGame } from "./hachimi";
import { charts } from "./musics";
import { createSoundEvent, SoundEffect } from "./utils/sound";
import { GetPlayerSave } from "./player_save";
import { C } from "./constants";

const PANEL_POSE_STEPS = 96;

export class SongList {
    COUNT = 12;

    index: number = 0;

    _displayIndex = 0;
    _lastDisplayIndex = 0;
    private layoutReady = false;
    private readonly itemPoses: number[] = [];

    targetArray = charts;

    _se: SoundEffect | undefined = undefined;
    _preview: SoundEffect | undefined = undefined;
    _previewStarted = false;
    private previewRevision = 0;

    _lastChangeTime = 0;

    constructor(
        private readonly game: HachimiGame
    ) {
        createSoundEvent("effect.music_list_scoll")
            .then(v => this._se = v);
    }

    private setItemProgress(index: number, progress: number) {
        const frame = Math.round(progress * PANEL_POSE_STEPS);
        if (this.itemPoses[index] === frame) {
            return;
        }
        this.itemPoses[index] = frame;
        Instance.EntFireAtName({
            name: "song_item_" + index,
            input: "SetAnimationLooping",
            value: "hachimi_panel_pose_" + frame,
        });
    }

    private setItemAlpha(index: number, alpha: number) {
        Instance.EntFireAtName({
            name: `song_item_${index}`,
            input: 'Alpha',
            value: alpha,
        });
    }

    private setItemText(index: number, text: string) {
        Instance.EntFireAtName({
            name: `song_text_${index}`,
            input: "SetMessage",
            value: text,
        });
    }

    private setItemTextScale(index: number, scale: number) {
        Instance.EntFireAtName({
            name: `song_text_${index}`,
            input: "SetScale",
            value: scale,
        });
    }

    private setItemChart(index: number, chart: string) {
        Instance.EntFireAtName({
            name: `song_chart_${index}`,
            input: "SetMessage",
            value: chart,
        });
    }

    private setItemChartScale(index: number, scale: number) {
        Instance.EntFireAtName({
            name: `song_chart_${index}`,
            input: "SetScale",
            value: scale,
        });
    }

    private mod(n: number, m: number): number {
        return ((n % m) + m) % m;
    }

    calcIndexForItem(item: number) {
        const itemPos = this.mod(Math.floor(item + this._displayIndex), this.COUNT);
        const center = this.COUNT / 2 - 1;

        const offset = center - itemPos;
        return this.mod(Math.floor(this._displayIndex + offset) + 1, this.targetArray.length);
    }

    get realIndex() {
        return this.mod(this.index, this.targetArray.length);
    }

    get realDisplayIndex() {
        return this.mod(this._lastDisplayIndex, this.targetArray.length);
    }

    setIndex(targetReal: number, immediate = false) {
        const total = this.targetArray.length;
        if (!Number.isInteger(targetReal) || targetReal < 0 || targetReal >= total) {
            return;
        }

        if (!this.layoutReady || immediate) {
            this.layoutReady = true;
            this.stopPreview();
            this._previewStarted = false;
            this._lastChangeTime = Instance.GetGameTime();
            this.index = this._displayIndex = this._lastDisplayIndex = targetReal;
            this.game.musicIndex = targetReal;
            this.game.updateMusic();
            this.updateSavedDataText();
            this.renderItems();
            return;
        }

        const currentReal = this.realIndex;

        let diff = targetReal - currentReal;

        if (diff > total / 2) {
            diff -= total;
        } else if (diff < -total / 2) {
            diff += total;
        }
        this.index += diff;
    }

    stopPreview() {
        this.previewRevision++;
        if (this._preview) {
            this._preview.kill();
            this._preview = undefined;
        }
    }

    refreshDisplay() {
        this.itemPoses.length = 0;
        this.updateSavedDataText();
        this.renderItems();
    }

    updateSavedDataText() {
        const chart = charts[this.realDisplayIndex];
        const save = GetPlayerSave();
        let lastScoreText = 'SAVED DATA:\n\n';

        const record = save.records[chart.hash];

        if (record) {
            const maxScore = chart.chart.NoteDataList.length * 4;
            const percent = record.bestScore / maxScore;
            const rate = C.RATE_PRECENTS.find(v => v.percent < percent || Math.abs(v.percent - percent) < 0.001)!.rate;

            let statusMarks = [];
            if (record.comboBreak == 0) {
                statusMarks.push('FC');
            }

            if (record.bestHeadshotCount == chart.chart.NoteDataList.length) {
                statusMarks.push('AHS');
            }

            if (!statusMarks.length) {
                if (percent >= 0.5) {
                    statusMarks.push('CLEAR');
                } else {
                    statusMarks.push('FAILED');
                }
            }

            lastScoreText += `STATUS  : ${statusMarks.join(' ')}\n`;
            lastScoreText += `RATING  : ${rate}\n`;
            lastScoreText += `SCORE   : ${record.bestScore} / ${maxScore}\n`;
            lastScoreText += `RETRIES : ${record.playCount}\n`;
        } else {
            lastScoreText += 'STATUS  : NO PLAY';
        }

        Instance.EntFireAtName({
            name: `last_score_text`,
            input: "SetMessage",
            value: lastScoreText,
        });

        Instance.EntFireAtName({
            name: `last_score_text_shadow`,
            input: "SetMessage",
            value: lastScoreText,
        });
    }

    async onTick() {
        if (!this.game.music) {
            return;
        }

        if (!this.layoutReady) {
            this.setIndex(this.game.musicIndex, true);
        }

        if (this._displayIndex === this.index) {
            if (this.game.canStart &&
                Instance.GetGameTime() - this._lastChangeTime > 1.0 &&
                !this._previewStarted
            ) {
                this._previewStarted = true;
                const revision = this.previewRevision;
                const preview = await createSoundEvent(this.game.music.sndEvent);
                if (revision !== this.previewRevision || !this.game.canStart) {
                    preview.kill();
                    return;
                }
                this._preview = preview;
                preview.play();
            }

            return;
        }

        this.stopPreview();

        const velocity = (this.index - this._displayIndex) / 10;
        this._displayIndex += velocity;

        if (Math.round(this._displayIndex) != this._lastDisplayIndex) {
            this._lastDisplayIndex = Math.round(this._displayIndex);
            this._se?.play();

            this._previewStarted = false;
            this.game.musicIndex = this.realDisplayIndex;
            this.game.updateMusic();
            this.updateSavedDataText();
        }

        if (Math.abs(this._displayIndex - this.index) < 0.01) {
            this._displayIndex = this.index;
            this.game.musicIndex = this.realIndex;
            this.game.updateMusic();

            this._lastChangeTime = Instance.GetGameTime();
        }

        this.renderItems();
    }

    private renderItems() {
        for (let i = 0; i < this.COUNT; i++) {
            const index = this.calcIndexForItem(i);

            const itemPos = this.mod(i + this._displayIndex, this.COUNT);
            const progress = itemPos * (1 / this.COUNT);

            if (progress < 0.2) {
                this.setItemAlpha(i, 255 * progress / 0.2);
                this.setItemTextScale(i, 0);
                this.setItemChartScale(i, 0);
            } else if (progress > 0.8) {
                this.setItemAlpha(i, 255 * (1.0 - progress) / 0.2);
                this.setItemTextScale(i, 0);
                this.setItemChartScale(i, 0);
            } else {
                this.setItemAlpha(i, 255);

                const chart = charts[index];

                if (chart) {
                    this.setItemText(i, chart.name);
                    this.setItemChart(i, chart.charter);
                }

                if (progress > 0.45 && progress < 0.55) {
                    this.setItemChartScale(i, (1.0 - (Math.abs(0.5 - progress) / 0.05)));
                } else {
                    this.setItemChartScale(i, 0);
                }

                this.setItemTextScale(i, 1);
            }

            this.setItemProgress(i, progress);
        }
    }
}
