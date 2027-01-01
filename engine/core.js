Config.history.maxStates = 1;
Config.saves.maxAutoSaves = 1;
Config.saves.id = Story.ifId;
Config.passages.nobr = true;

setup.start = function (code) {
    const v = State.variables;
    const bonus = code && setup.importCode?.(code.trim().toUpperCase());
    if (code && !bonus) {
        $("#error").text("Проверьте код переноса.");
        return;
    }
    v.route = [];
    v.inventory = bonus?.items || [];
    v.flags = bonus?.flags || {};
    v.solved = {};
    v.movesLeft = v.maxMoves == null ? null : v.maxMoves + (bonus?.moves || 0);
    Engine.play("Map");
};

setup.exhausted = function () {
    const v = State.variables;
    return ["movesLeft", "energy", "sanity"].some(key => v[key] != null && v[key] <= 0)
        || (v.deadline != null && v.time >= v.deadline);
};

setup.travel = function (raw) {
    const v = State.variables;
    const number = raw.trim();
    if (!/^\d+$/.test(number) || !Story.has("Loc_" + number)) {
        $("#error").text(number ? "Такой локации нет." : "Введите номер.");
        return;
    }
    if (setup.exhausted()) return;
    if (v.route.includes(number)) {
        if (!v.allowRevisit) {
            $("#error").text("Вы уже были здесь.");
            return;
        }
    } else {
        v.route.push(number);
        if (v.movesLeft != null) v.movesLeft--;
        if (v.time != null) v.time += v.stepMinutes ?? 30;
        if (v.energy != null) v.energy -= v.energyCost ?? 1;
        if (v.sanity != null) v.sanity -= v.sanityCost ?? 1;
    }
    Engine.play("Loc_" + number);
};

setup.clock = minutes => [Math.floor(minutes / 60) % 24, minutes % 60]
    .map(n => String(n).padStart(2, "0")).join(":");

setup.reward = function (item, flags = {}, changes = {}) {
    const v = State.variables;
    if (v.solved[passage()]) return;
    v.solved[passage()] = true;
    if (item && !v.inventory.includes(item)) v.inventory.push(item);
    Object.assign(v.flags, flags);
    for (const [key, delta] of Object.entries(changes)) {
        if (v[key] != null) v[key] += delta;
    }
    Engine.play(passage());
};

$(document).on("submit", "#travel, #begin", function (event) {
    event.preventDefault();
    const value = this.querySelector("input")?.value.trim() || "";
    if (this.id === "begin") setup.start(value);
    else setup.travel(value);
});

$(document).on(":storyready", () => {
    document.title = setup.chapterTitle;
    document.documentElement.lang = "ru";
});
