setup.games = Object.create(null);

setup.launchGame = function (name, options, onResult) {
    if (!setup.games[name]) throw new Error("Игра не подключена: " + name);
    const dialog = document.createElement("dialog");
    dialog.setAttribute("aria-label", "Мини-игра");
    const board = document.createElement("div");
    const exit = document.createElement("button");
    exit.textContent = "Выйти из игры";
    dialog.append(board, exit);
    document.body.append(dialog);

    function finish(result) {
        if (!dialog.isConnected) return;
        dialog.close();
        dialog.remove();
        $(document).off(":passageinit", interrupt);
        onResult(result);
    }
    const interrupt = () => finish({ status: "interrupted", success: false });
    exit.onclick = interrupt;
    dialog.oncancel = event => {
        event.preventDefault();
        interrupt();
    };
    $(document).one(":passageinit", interrupt);
    dialog.showModal();
    setup.games[name](board, options, (success, data) =>
        finish({ status: "completed", success, data }));
};
