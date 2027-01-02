setup.games["shell-game"] = async function (board, { swaps = 3 }, done) {
    board.parentElement.className = "shell-game";
    board.innerHTML = `
        <h2>Три стаканчика и шарик</h2>
        <p role="status">Запомните, где шарик</p>
        <div class="cups"></div>
        <button>Перемешать</button>`;
    const message = board.querySelector("p");
    const row = board.querySelector(".cups");
    const action = board.querySelector("button");
    const random = count => Math.floor(Math.random() * count);
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const cups = [0, 1, 2].map(() => {
        const cup = document.createElement("button");
        cup.disabled = true;
        row.append(cup);
        return cup;
    });
    const target = cups[random(3)];
    const ball = new Image();
    ball.src = setup.assets["shell-game/ball"];
    ball.alt = "Шарик";
    target.append(ball);
    target.classList.add("lifted");

    action.focus();
    await new Promise(resolve => { action.onclick = resolve; });
    action.hidden = true;
    target.classList.remove("lifted");
    message.textContent = "Следите за стаканчиками";
    await wait(500);
    for (let turn = 0; turn < swaps && board.isConnected; turn++) {
        const a = random(3);
        const b = (a + 1 + random(2)) % 3;
        const duration = 650;
        const distance = (b - a) * 100;
        const slide = (cup, x, y) => cup.animate([
            { transform: "translate(0)" },
            { transform: `translate(${x / 2}%, ${y}%)` },
            { transform: `translateX(${x}%)` }
        ], { duration, easing: "ease-in-out", fill: "forwards" });
        const pair = [slide(cups[a], distance, -30), slide(cups[b], -distance, 30)];
        await Promise.allSettled(pair.map(animation => animation.finished));
        if (!board.isConnected) return;
        pair.forEach(animation => animation.cancel());
        [cups[a], cups[b]] = [cups[b], cups[a]];
        row.replaceChildren(...cups);
        await wait(150);
    }
    if (!board.isConnected) return;
    message.textContent = "Где шарик? Выберите стаканчик";
    cups.forEach((cup, index) => {
        cup.disabled = false;
        cup.setAttribute("aria-label", "Стаканчик " + (index + 1));
        cup.onclick = () => {
            cups.forEach(button => { button.disabled = true; });
            target.classList.add("lifted");
            cup.classList.add("lifted");
            const success = cup === target;
            message.textContent = success ? "Верно! Вы нашли шарик!" : "Шарик под другим стаканчиком";
            action.textContent = "Вернуться";
            action.onclick = () => done(success, { position: cups.indexOf(target) + 1 });
            action.hidden = false;
            action.focus();
        };
    });
    cups[0].focus();
};
