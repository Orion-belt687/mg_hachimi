import { Instance } from "cs_script/point_script";
import { HachimiGame } from "./hachimi";
import { charts, type Music } from "./musics";
import { AlterPlayerSave } from "./player_save";

const SONGS_PER_PAGE = 4;

function reply(text: string) {
    // ServerCommand parses console syntax, including quotes and command separators.
    const safeText = text.replace(/[";\\\p{Cc}\p{Zl}\p{Zp}]/gu, " ");
    Instance.ServerCommand(`say "[Hachimi] ${safeText}"`);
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
        const page = argument === undefined ? 1 : numberArgument(argument);
        const pageCount = Math.ceil(charts.length / SONGS_PER_PAGE);
        if (extra.length || !Number.isSafeInteger(page) || page < 1 || page > pageCount) {
            reply(`用法：!songs [1-${pageCount}]`);
            return;
        }

        const start = (page - 1) * SONGS_PER_PAGE;
        reply(`曲库 ${page}/${pageCount} 页｜!song 编号 选曲`);
        charts.slice(start, start + SONGS_PER_PAGE).forEach((song, i) => reply(songLabel(start + i, song)));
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

    game.songList.setIndex(index);
    game.clearStatus();
    AlterPlayerSave(save => save.selectedMusicIndex = index);
    reply(`已选择 ${songLabel(index, song)}。按地图里的启动按钮开始。`);
}
