const MOVE_CATEGORY_BASE = "https://raw.githubusercontent.com/msikma/pokesprite/c5aaa610ff2acdf7fd8e2dccd181bca8be9fcb3e/misc/seals/home/";

export enum MoveCategory {
    PHYSICAL = "PHYSICAL",
    SPECIAL = "SPECIAL",
    STATUS = "STATUS",
}

export const MOVE_CATEGORY_LABELS: Record<string, string> = {
    [MoveCategory.PHYSICAL]: "Físico",
    [MoveCategory.SPECIAL]: "Especial",
    [MoveCategory.STATUS]: "Estado",
};

export const MOVE_CATEGORY_ICON: Record<string, string> = {
    [MoveCategory.PHYSICAL]: `${MOVE_CATEGORY_BASE}move-physical.png`,
    [MoveCategory.SPECIAL]: `${MOVE_CATEGORY_BASE}move-special.png`,
    [MoveCategory.STATUS]: `${MOVE_CATEGORY_BASE}move-status.png`,
};

export const MOVE_CATEGORY_STYLE: Record<string, { bg: string; color: string; border: string }> = {
    [MoveCategory.PHYSICAL]: { bg: "var(--tag-orange-bg, #3a2010)", color: "var(--tag-orange-fg, #f0a060)", border: "var(--tag-orange-border, #8a4010)" },
    [MoveCategory.SPECIAL]: { bg: "var(--tag-indigo-bg, #1a1a3a)", color: "var(--tag-indigo-fg, #8080f0)", border: "var(--tag-indigo-border, #3a3a8a)" },
    [MoveCategory.STATUS]: { bg: "var(--tag-purple-bg, #2a1a3a)", color: "var(--tag-purple-fg, #c080f0)", border: "var(--tag-purple-border, #6a3a8a)" },
};