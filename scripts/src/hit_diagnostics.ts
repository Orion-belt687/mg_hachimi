import { Instance, type Entity } from "cs_script/point_script";

const impactColors = {
    HEAD: { r: 0, g: 220, b: 255 },
    BODY: { r: 255, g: 220, b: 40 },
    BLOCKER: { r: 255, g: 40, b: 210 },
};

type Mode = "off" | "normal" | "clear";
export const hitDiagnostics: { mode: Mode } = { mode: "off" };

export function handleHitDiagnostics(text: string): boolean {
    const command = text.trim().toLowerCase();
    if (command !== "!hitdiag" && !command.startsWith("!hitdiag ")) return false;
    const mode = command.slice("!hitdiag".length).trim();
    if (mode === "off" || mode === "normal" || mode === "clear") {
        hitDiagnostics.mode = mode;
        Instance.Msg("[HACHI DIAG] mode=" + mode);
    } else {
        Instance.Msg("[HACHI DIAG] !hitdiag normal | !hitdiag clear | !hitdiag off");
    }
    return true;
}

export function registerHitDiagnostics() {
    Instance.OnBulletImpact(({ hitEntity, position }) => {
        if (hitDiagnostics.mode === "off") return;
        const name = hitEntity?.IsValid() ? hitEntity.GetEntityName() : "";
        const part = /^mt_bl_\d+$/.test(name) ? "BLOCKER" :
            /^mt_h_\d+$/.test(name) ? "HEAD" : /^mt_\d+$/.test(name) ? "BODY" : undefined;
        const { x, y, z } = position;
        Instance.Msg(`[HACHI DIAG] IMPACT ${part ?? "OTHER"} ${name || "-"} t=${Instance.GetGameTime().toFixed(3)} xyz=${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)}`);
        if (part) {
            Instance.DebugBox({
                mins: { x: x - 2, y: y - 2, z: z - 2 },
                maxs: { x: x + 2, y: y + 2, z: z + 2 },
                duration: 0.16,
                color: impactColors[part],
            });
        }
    });
}

export function toggleCollisionWireframe(parts: readonly Entity[]) {
    for (const part of parts) {
        Instance.ServerCommand("ent_vcollide_wireframe " + part.GetEntityName());
    }
}
