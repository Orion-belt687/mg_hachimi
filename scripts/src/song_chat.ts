import { Instance, type Entity } from "cs_script/point_script";
import { createEntity } from "./utils/entity";
import { HachimiGame } from "./hachimi";
import { charts, type Music } from "./musics";
import { AlterPlayerSave } from "./player_save";
import { delaySec } from "./utils/scheduler";

const SONGS_PER_PAGE = 4;
const CHAT_LINE_BYTES = 105;
const CHAT_INTERVAL = 0.5;

let replyDisplay: Promise<Entity> | undefined;
let replyRevision = 0;
let listRevision = 0;
let chatQueue = Promise.resolve();

async function getReplyDisplay() {
    const current = replyDisplay;
    if (current && (await current).IsValid()) {
        return current;
    }
    if (!replyDisplay || replyDisplay === current) {
        replyDisplay = createEntity<Entity>(undefined, "game_text", {
            spawnflags: 1, x: 0.05, y: 0.2, color: "255 255 255",
            fadein: 0, fadeout: 0.3, holdtime: 12, channel: 2,
        });
    }
    return replyDisplay;
}

function sendChat(line: string) {
    // ServerCommand parses quotes and command separators.
    const safeText = line.replace(/[";\\\p{Cc}\p{Zl}\p{Zp}]/gu, " ");
    Instance.ServerCommand('say "[Hachimi] ' + safeText + '"');
    Instance.Msg("[Hachimi] " + line);
}

function queueChat(line: string, isCurrent: () => boolean = () => true) {
    chatQueue = chatQueue.then(async () => {
        if (!isCurrent()) return;
        await delaySec(CHAT_INTERVAL);
        if (isCurrent()) sendChat(line);
    }).catch(error => {
        Instance.Msg(`[Hachimi] Chat send failed: ${error}`);
    });
    return chatQueue;
}

export function showSongChatHint() {
    void queueChat("!songs: List songs | !song <number>: Select a song");
}

function reply(...lines: string[]) {
    for (const line of lines) void queueChat(line);
    const revision = ++replyRevision;
    void getReplyDisplay().then(target => {
        if (revision === replyRevision && target.IsValid()) {
            Instance.EntFireAtTarget({ target, input: "SetText", value: lines.join("\n") });
            Instance.EntFireAtTarget({ target, input: "Display" });
        }
    });
}

function characterBytes(character: string) {
    const codePoint = character.codePointAt(0)!;
    if (codePoint <= 0x7f) return 1;
    if (codePoint <= 0x7ff) return 2;
    if (codePoint <= 0xffff) return 3;
    return 4;
}

function* songChatLines(songs: Music[]) {
    let line = "";
    let lineBytes = 0;
    for (const [index, song] of songs.entries()) {
        const label = `${index + 1}. ${song.name}`;
        const labelBytes = Array.from(label, characterBytes).reduce((sum, bytes) => sum + bytes, 0);
        if (line && lineBytes + 3 + labelBytes > CHAT_LINE_BYTES) {
            yield line;
            line = "";
            lineBytes = 0;
        }
        if (line) {
            line += " | ";
            lineBytes += 3;
        }
        for (const character of label) {
            const bytes = characterBytes(character);
            if (lineBytes + bytes > CHAT_LINE_BYTES) {
                yield line;
                line = "";
                lineBytes = 0;
            }
            line += character;
            lineBytes += bytes;
        }
    }
    if (line) yield line;
}

async function sendFullSongList(revision: number) {
    const isCurrent = () => revision === listRevision;
    await queueChat(`Songs (${charts.length}) | !song <number> to select`, isCurrent);
    for (const line of songChatLines(charts)) {
        if (!isCurrent()) return;
        await queueChat(line, isCurrent);
    }
}

function songLabel(index: number, music: Music) {
    return `${index + 1}. ${music.name}${music.charter ? ` / ${music.charter}` : ""}`;
}

function numberArgument(value: string) {
    return /^\d+$/.test(value) ? Number(value) : NaN;
}

export function handleSongChat(text: string) {
    const [command, argument, ...extra] = text.trim().split(/\s+/);
    const name = command.toLowerCase();
    if (name !== "!songs" && name !== "!song") {
        return;
    }

    if (charts.length === 0) {
        reply("曲库尚未加载，请稍后再试。");
        return;
    }

    if (name === "!songs") {
        const revision = ++listRevision;
        if (argument === undefined) {
            void sendFullSongList(revision);
            return;
        }

        const page = numberArgument(argument);
        const pageCount = Math.ceil(charts.length / SONGS_PER_PAGE);
        if (extra.length || !Number.isSafeInteger(page) || page < 1 || page > pageCount) {
            reply(`用法：!songs [1-${pageCount}]`);
            return;
        }

        const start = (page - 1) * SONGS_PER_PAGE;
        const pageSongs = charts.slice(start, start + SONGS_PER_PAGE).map((song, i) => songLabel(start + i, song));
        reply("曲库 " + page + "/" + pageCount + " 页｜!song 编号 选曲", ...pageSongs);
        return;
    }

    const game = HachimiGame.instance;
    if (argument === undefined) {
        reply(game?.music ? `当前：${songLabel(game.musicIndex, game.music)}` : "选曲尚未就绪。输入 !songs 查看曲库。");
        return;
    }

    const index = numberArgument(argument) - 1;
    const song = charts[index];
    if (extra.length || !Number.isSafeInteger(index) || !song) {
        reply(`用法：!song <1-${charts.length}>。输入 !songs 查看编号。`);
        return;
    }

    if (!game?.postInited) {
        reply("选曲尚未就绪，请稍后再试。");
        return;
    }
    if (!game.musicStopped || !game.canStart) {
        reply("正在准备或游玩，请停止当前歌曲后再选曲。");
        return;
    }

    game.songList.setIndex(index, true);
    game.clearStatus();
    AlterPlayerSave(save => save.selectedMusicIndex = index);
    reply(`Successfully selected: ${song.name}.`);
}
