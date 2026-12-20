import { Instance } from "cs_script/point_script";
import { delay, nextTick, tickCallback } from "./utils/scheduler";
import { charts, hashChart, hashToMusic, Music } from "./musics";
import { bindSongItems, initButtonActions } from "./button_actions";
import { checkTime } from "./cheat_detection";
import { removeAllEntities } from "./utils/entity";
import { HachimiGame } from "./hachimi";
import { stopAllSound } from "./utils/sound";
import { Vec } from "./utils/type_helper";
import { GetPlayerSave, LoadOrCreatePlayerSave } from "./player_save";
import { handleSongChat, showSongChatHint } from "./song_chat";
import bundledChartInstructions from "virtual:hachimi-charts";
import { handleHitDiagnostics, registerHitDiagnostics } from "./hit_diagnostics";

let scrInsConnection: undefined | number = undefined;
let reloaded = false;

let offset = 0;
let index = 0;
let currentMusic: Music = null!;
const CHART_CFG_PREFIX = "maps/mg_hachimi_charts/_m_";

const instructions: Record<string, (param: string) => void> = {
    Begin: () => {
        currentMusic = {
            name: '',
            bv: '',
            charter: '',
            sndEvent: '',
            monitorMaterialGroup: '0',
            sort: 99999999,
            chart: {
                BarLineList: [],
                NoteDataList: [],
                SoflanDataList: [{
                    Time: -60,
                    Speed: 1,
                }],
                WeaponDataList: []
            },
            hash: '',
        };

        offset = 0;
        Instance.Msg("Clear currentMusic");
    },
    End: () => {
        currentMusic.hash = hashChart(currentMusic.chart);

        Instance.Msg(`Add Music: ${currentMusic.name} ${currentMusic.charter}, Note count: ${currentMusic.chart.NoteDataList.length}`);

        const existingIndex = charts.findIndex(v => v.name == currentMusic.name && v.charter == currentMusic.charter);
        if (existingIndex >= 0) {
            charts[existingIndex] = currentMusic;
        } else {
            charts.push(currentMusic);
        }

        charts.sort((a, b) => a.sort - b.sort);
        hashToMusic[currentMusic.hash] = currentMusic;
        const game = HachimiGame.instance;
        if (game?.musicStopped && game.canStart &&
            (charts.length === 1 || charts[GetPlayerSave().selectedMusicIndex] === currentMusic)) {
            restoreSongSelection(game);
        }
    },
    Next: async () => {
        await nextTick();
        Instance.ServerCommand(`exec ${CHART_CFG_PREFIX}${++index}`);
    },
    SetName: (name) => {
        currentMusic.name = name;
    },
    SetBV: (bv) => {
        currentMusic.bv = bv;
    },
    SetCharter: (charter) => {
        currentMusic.charter = charter;
    },
    SetSoundEvent: (se) => {
        currentMusic.sndEvent = se;
    },
    SetCover: (cover) => {
        currentMusic.monitorMaterialGroup = cover;
    },
    SetSort: (sort) => {
        currentMusic.sort = parseInt(sort);
    },
    SetOffset: (offsetStr) => {
        offset = parseInt(offsetStr);
    },
    SetBarLines: (barLines) => {
        currentMusic.chart.BarLineList = (JSON.parse(barLines) as number[]).map(v => v + offset);
    },
    AddNote: (note) => {
        const [LaneId, Time] = JSON.parse(note) as number[];
        currentMusic.chart.NoteDataList.push({ LaneId: LaneId!, Time: Time! + offset });
    },
    AddSoflan: (soflan) => {
        const [Time, Speed] = JSON.parse(soflan) as number[];
        currentMusic.chart.SoflanDataList.push({ Time: Time!, Speed: Speed! });
    },
    WeaponSwitch: (sw) => {
        const [Time, Weapon] = JSON.parse(sw.replaceAll('\'', '"')) as any[];
        currentMusic.chart.WeaponDataList.push({ Time, Weapon });
    },
};

function handleChartInstruction(value: string) {
    const separator = value.indexOf("|");
    const action = separator === -1 ? value : value.slice(0, separator);
    const handler = Object.hasOwn(instructions, action) ? instructions[action] : undefined;
    if (handler) {
        handler(separator === -1 ? "" : value.slice(separator + 1));
    } else {
        Instance.Msg(`unknown action ${action}`);
    }
}

let superJumpEnabled = false;
async function enableSuperJump() {
    if (superJumpEnabled) {
        return;
    }

    superJumpEnabled = true;

    await nextTick();
    Instance.ServerCommand("say \"MORE MORE JUMP\"");
    Instance.OnPlayerJump(async ({ player }) => {
        await nextTick();
        const velocity = player.GetAbsVelocity();
        player.Teleport({
            velocity: Vec.from(velocity).mul(2),
        });
    });
}

function restoreSongSelection(game: HachimiGame) {
    if (!charts.length) {
        return;
    }
    const saved = GetPlayerSave().selectedMusicIndex;
    const index = Number.isInteger(saved) && charts[saved] ? saved : 0;
    game.songList.setIndex(index, true);
    game.clearStatus();
}

function armThink() {
    Instance.SetNextThink(Instance.GetGameTime() + 1.0 / 64);
}

function beginRound() {
    if (HachimiGame.instance) {
        stopAllSound();
        removeAllEntities();
    }
    const inst = HachimiGame.init();
    const save = GetPlayerSave();
    Instance.ServerCommand("weapon_accuracy_nospread " + (save.weaponSpread ? '0' : '1'));
    inst.trackTime = save.trackTime;
    inst.judgeOffset = save.judgeOffset;
    inst.judgeOption = save.judgeOption;
    inst.option = save.chartOption;
    inst.hitmarker = save.hitmarker;
    bindSongItems();
    restoreSongSelection(inst);
    inst.refreshDisplay();
    Instance.Msg(`[Hachimi] Round ready | charts=${charts.length}`);
    return inst;
}

function main() {
    // The map already needs cheats to spawn its gameplay entities.
    Instance.ServerCommand("sv_cheats 1");
    Instance.ServerCommand("r_csgo_render_decals 0");
    Instance.OnPlayerActivate(({ player }) => {
        Instance.ClientCommand(player.GetPlayerSlot(), "r_csgo_render_decals 0");
    });

    Instance.ServerCommand("mp_maxmoney 90000");
    Instance.ServerCommand("mp_buytime 65535");

    Instance.ServerCommand("mp_freezetime 0");
    Instance.ServerCommand("mp_warmuptime 0");
    Instance.ServerCommand("mp_warmup_pausetimer 0");

    const pulseent = Instance.FindEntityByName("pulseent");
    if (pulseent) {
        scrInsConnection = Instance.ConnectOutput(pulseent, "Instruction", ({ value }) => {
            if (!reloaded && typeof value === "string") {
                handleChartInstruction(value);
            }
        });
    }

    LoadOrCreatePlayerSave();
    if (charts.length === 0) {
        bundledChartInstructions.forEach(handleChartInstruction);
    }
    Instance.Msg(`[Hachimi] Bundled charts ready | charts=${charts.length}`);
    initButtonActions();

    Instance.SetThink(() => {
        armThink();
        tickCallback();
        HachimiGame.instance?.onTick();
    });

    armThink();

    Instance.OnRoundStart(() => {
        armThink();
        beginRound();
    });

    let displayRefreshQueued = false;
    let endedWarmupForPlayer = false;
    const playersShownChatHint = new Set<number>();
    Instance.OnPlayerDisconnect(({ playerSlot }) => {
        playersShownChatHint.delete(playerSlot);
    });
    Instance.OnPlayerReset(({ player }) => {
        armThink();
        if (!displayRefreshQueued) {
            displayRefreshQueued = true;
            void nextTick().then(() => {
                displayRefreshQueued = false;
                if (!HachimiGame.instance) {
                    beginRound();
                    return;
                }
                bindSongItems();
                HachimiGame.instance.refreshDisplay();
            });
        }
        player.SetArmor(100);
        Instance.EntFireAtName({
            name: "money",
            input: "AddMoneyPlayer",
            activator: player,
        });

        const controller = player.GetPlayerController();
        if (controller) {
            const team = player.GetTeamNumber();
            if (!endedWarmupForPlayer && !controller.IsBot() && (team === 2 || team === 3)) {
                endedWarmupForPlayer = true;
                Instance.ServerCommand("mp_warmup_end");
            }
            const slot = controller.GetPlayerSlot();
            if (!playersShownChatHint.has(slot)) {
                playersShownChatHint.add(slot);
                showSongChatHint();
            }
            Instance.ClientCommand(slot, "gpu_mem_level 2");
        }
    });


    registerHitDiagnostics();
    Instance.OnPlayerChat(({ text }) => {
        if (handleHitDiagnostics(text)) return;
        if (text === "jump") {
            enableSuperJump();
        } else {
            handleSongChat(text);
        }
    });

    checkTime();
}

function cleanUp() {
    Instance.Msg("Clean up");
    reloaded = true;

    if (scrInsConnection !== undefined) {
        // not working
        Instance.DisconnectOutput(scrInsConnection);
    }

    stopAllSound();
    removeAllEntities();

    scrInsConnection = undefined;
}

Instance.OnActivate(main);
Instance.OnScriptReload({
    before: cleanUp,
    after: () => {
        Instance.ServerCommand("endround");
        main();
    },
});
