// Run with Node and Playwright. All builds and test worlds live in a temporary copy.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { execFileSync } = require("node:child_process");
const playwright = require("playwright");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "twine-"));
const file = name => path.join(root, name);
const copy = (from, to) => fs.cpSync(path.resolve(__dirname, "..", from), file(to), { recursive: true });
const build = input => execFileSync(process.env.PYTHON || "python3", ["build.py"], {
    cwd: root, input, encoding: "utf8", stdio: "pipe"
});

async function check() {
    for (const part of ["engine", "worlds", "build.py"]) copy(part, part);
    const fixture = "worlds/test/chapter_01";
    copy("worlds/_template", fixture);
    const config = file(fixture + "/chapter_config.twee");
    const original = fs.readFileSync(config, "utf8");
    fs.writeFileSync(config, original.replace("03E9327D", "03E93271"));
    assert.throws(() => build("1\n"), /Повтор IFID/);
    fs.writeFileSync(config, original.replace("Новый остров", "Маяк · Глава 1")
        .replace("$maxMoves = 1", "$maxMoves = null, $time = 480, $stepMinutes = 30, $deadline = 510"));
    // Exercise recorded audio decoding with a deterministic local WAV.
    copy("worlds/lighthouse/chapter_01/surf.wav", fixture + "/voice_1.wav");
    const scene = file(fixture + "/locations/loc_1.twee");
    fs.writeFileSync(scene, fs.readFileSync(scene, "utf8").replace('"tts"', '"audio_voice":"voice_1","tts"'));
    const games = file(fixture + "/games.json");
    for (const name of ["../engine", "missing"]) {
        fs.writeFileSync(games, JSON.stringify({ games: [name] }));
        assert.throws(() => build("3\n"), /games.json/);
    }
    fs.mkdirSync(file("engine/games/test"));
    fs.writeFileSync(file("engine/games/test/game.js"), "setup.testModule = true;");
    fs.writeFileSync(file("engine/games/test/style.css"), ".test-module { color: red; }");
    copy("worlds/lighthouse/chapter_01/surf.wav", "engine/games/test/ball.wav");
    fs.writeFileSync(games, JSON.stringify({ games: ["shell-game", "test"] }));
    assert.match(build("0\nx\n1\n"), /Выберите номер/);
    build("2\n");
    build("3\n");

    const html = name => fs.readFileSync(file("dist/" + name + ".html"), "utf8");
    assert.doesNotMatch(html("lighthouse_ch2"), /shell-game|launchGame|testModule|test-module/);
    assert.doesNotMatch(html("lighthouse_ch1"), /testModule|test-module|test\/ball/);
    assert.match(html("test_ch1"), /test\/ball": "data:audio\/wav/);
    assert.match(html("test_ch1"), /shell-game\/ball": "data:image\/svg/);
    assert.match(html("test_ch1"), /testModule/);
    assert.match(html("test_ch1"), /test-module/);

    const browser = await playwright[process.argv[2] || "chromium"].launch();
    try {
        const context = await browser.newContext({
            ...(browser.browserType().name() === "chromium" ? playwright.devices["Pixel 5"] : {}),
            offline: true, hasTouch: true,
            isMobile: browser.browserType().name() !== "firefox", viewport: { width: 375, height: 810 } });
        const errors = [];
        context.on("page", page => page.on("pageerror", error => errors.push(error.message)));
        await context.addInitScript(() => {
            window.tracks = [];
            window.lines = [];
            const start = AudioBufferSourceNode.prototype.start;
            AudioBufferSourceNode.prototype.start = function (...args) {
                window.tracks.push(this.loop);
                return start.apply(this, args);
            };
            Object.defineProperty(window, "speechSynthesis", {
                value: { cancel() {}, speak(line) { window.lines.push([line.text, line.rate, line.pitch]); } }
            });
            window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
        });
        let page;
        async function open(name) {
            if (page) await page.close();
            page = await context.newPage();
            page.setDefaultTimeout(5000);
            await page.goto(pathToFileURL(file("dist/" + name + ".html")).href);
            await page.waitForSelector("#begin");
        }
        const caption = () => page.textContent("#story-caption");
        const click = name => page.getByRole("button", { name, exact: true }).click();
        async function go(number) {
            await page.fill("#number", number);
            await page.press("#number", "Enter");
        }
        await open("lighthouse_ch1");
        await click("Начать");
        assert.ok(await page.evaluate(() => document.querySelector(".map").naturalWidth > 0
            && document.body.scrollWidth <= innerWidth
            && [...document.querySelectorAll(".passage button, .passage input")].every(el => el.offsetHeight >= 44)));
        assert.equal(await page.title(), "Маяк · Глава 1");
        assert.equal(await page.getAttribute("#number", "inputmode"), "numeric");
        if (browser.browserType().name() === "chromium") {
            const client = await context.newCDPSession(page);
            const box = await page.locator(".map").boundingBox();
            const pinch = (type, distance) => client.send("Input.dispatchTouchEvent", {
                type, touchPoints: distance ? [-1, 1].map(sign => ({
                    x: box.x + box.width / 2 + sign * distance, y: box.y + box.height / 2
                })) : []
            });
            await pinch("touchStart", 25);
            for (let d = 35; d <= 105; d += 10) await pinch("touchMove", d);
            await pinch("touchEnd", 0);
            await page.waitForFunction(() => visualViewport.scale > 1);
            // A pinch can keep changing the visual viewport after touchEnd.
            await open("lighthouse_ch1");
            await click("Начать");
        }
        for (const invalid of ["   ", "1x", "999"]) {
            await go(invalid);
            assert.ok(await page.textContent("#error"));
            assert.match(await caption(), /Ходов: 3/);
        }
        await go(" 1 ");
        await page.waitForFunction(() => tracks.length === 1);
        assert.deepEqual(await page.evaluate(() => lines[0].slice(1)), [.9, .9]);
        await click("Повторить");
        await click("Озвучка");
        await click("Распутать сети");
        assert.equal(await page.evaluate(() => lines.length), 2);
        await go("1");
        assert.match(await page.textContent("#error"), /уже/);
        assert.match(await caption(), /Ходов: 2 Время: 08:30/);
        await page.click("#ui-bar-toggle");
        await page.click("summary");
        assert.ok(await page.isVisible("details[open]"));
        await page.click("#ui-bar-toggle");
        await page.fill("#number", "3");
        await click("Перейти");
        await page.waitForFunction(() => tracks.length === 2);
        await click("Открыть дверь");
        await go("2");
        assert.ok(await page.isDisabled("#number"));
        await page.fill(".macro-textbox", "wrong");
        await click("Ответить");
        assert.match(await page.textContent("#hint"), /не подходит/);
        await page.fill(".macro-textbox", "1894");
        await click("Ответить");
        assert.ok(await page.isEnabled("#number"));
        await click("Музыка");
        await click("Озвучка");
        await go("14");
        assert.equal(await page.evaluate(() => tracks.length), 2);
        assert.match(await caption(), /1 → 3 → 2 → 14/);
        const launch = page.getByRole("button", { name: "Сыграть со смотрителем" });
        const shuffle = page.getByRole("button", { name: "Перемешать" });
        const returnButton = page.getByRole("button", { name: "Вернуться" });
        const initial = await caption();
        await page.evaluate(() => {
            window.results = [];
            const setup = SugarCube.setup;
            const launchGame = setup.launchGame;
            setup.launchGame = (name, options, callback) => launchGame(name, options, result => {
                results.push([result.status, result.success]);
                callback(result);
            });
        });
        await launch.tap();
        assert.ok(await page.evaluate(() => document.querySelector(".cups img").naturalWidth > 0
            && document.querySelector("dialog").scrollWidth <= innerWidth));
        await shuffle.tap();
        await click("Выйти из игры");
        assert.equal(await caption(), initial);
        await launch.click();
        await page.keyboard.press("Escape");
        await launch.press("Enter");
        await shuffle.press("Enter");
        await page.locator(".cups button:enabled:not(:has(img))").first().press("Enter");
        await returnButton.press("Enter");
        assert.equal(await caption(), initial);
        await launch.tap();
        await shuffle.tap();
        await page.locator(".cups button:enabled:has(img)").tap();
        await returnButton.tap();
        assert.match(await caption(), /Жемчужина/);
        assert.equal(await launch.count(), 0);
        assert.deepEqual(await page.evaluate(() => results), [
            ["interrupted", false], ["interrupted", false], ["completed", false], ["completed", true]
        ]);
        const won = await caption();
        await open("lighthouse_ch1");
        await click("Продолжить");
        await page.waitForSelector("button[data-passage=Ending]");
        assert.equal(await caption(), won);
        assert.equal(await page.locator(".shell-game").count(), 0);
        await page.click("button[data-passage=Ending]");
        const code = await page.textContent(".passage code");
        assert.equal(code, "LH1-KLS");
        await open("lighthouse_ch2");
        await page.fill("#begin input", "bad");
        await click("Начать");
        assert.match(await page.textContent("#error"), /код/);
        await page.fill("#begin input", code);
        await click("Начать");
        assert.match(await caption(), /Ходов: 4.*Ключ.*Линза/);
        await go("1");
        assert.match(await page.innerText(".passage"), /Капитан/);
        const before = await caption();
        await go("1");
        assert.equal(await caption(), before);
        assert.match(before, /Энергия: 4 Рассудок: 5/);
        await open("lighthouse_ch2");
        await click("Продолжить");
        await page.waitForSelector("#number");
        assert.equal(await caption(), before);
        await open("lighthouse_ch2");
        await click("Начать");
        assert.match(await caption(), /Ходов: 3/);
        assert.doesNotMatch(await caption(), /Линза/);
        await go("2");
        await click("Выдуть линзу");
        await go("3");
        await click("Установить линзу");
        await go("4");
        await page.click("button[data-passage=Ending]");
        assert.equal(await page.textContent(".passage code"), "LH2-SUN");
        await open("test_ch1");
        await click("Начать");
        await go("1");
        await page.waitForFunction(() => tracks.includes(false));
        assert.ok(await page.isDisabled("#number"));
        assert.doesNotMatch(await caption(), /Ходов/);
        await open("lighthouse_ch1");
        await click("Продолжить");
        assert.equal(await page.textContent(".passage code"), code);
        assert.deepEqual(errors, []);
        console.log("Offline chapter checks passed");
    } finally {
        await browser.close();
    }
}

check().finally(() => fs.rmSync(root, { recursive: true, force: true }));
