(() => {
    let context, music, voice;
    let musicOn = true, voiceOn = true;
    let scene = {};
    let musicRequest = 0, voiceRequest = 0;

    // Unlock both channels synchronously in the first user gesture.
    function unlock() {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext || context?.state === "running") return;
        if (!context) context = new AudioContext();
        context.resume();
        if (scene.audio_bgm && !music && musicOn) updateMusic();
    }
    $(document).on("click keydown", unlock);

    async function source(id) {
        const data = await fetch(setup.assets[id]);
        const node = context.createBufferSource();
        node.buffer = await context.decodeAudioData(await data.arrayBuffer());
        return node;
    }

    async function updateMusic() {
        const request = ++musicRequest;
        const id = musicOn && scene.audio_bgm;
        if (!context || music?.id === id) return;
        const now = context.currentTime;
        if (music) {
            music.gain.gain.setTargetAtTime(0, now, .25);
            music.node.stop(now + 1.5);
            music = null;
        }
        if (!id) return;
        const node = await source(id);
        if (request !== musicRequest) return;
        const gain = context.createGain();
        node.loop = true;
        node.connect(gain).connect(context.destination);
        gain.gain.value = 0;
        gain.gain.linearRampToValueAtTime(.35, context.currentTime + 1);
        node.start();
        music = { id, node, gain };
    }

    async function narrate() {
        const request = ++voiceRequest;
        window.speechSynthesis?.cancel();
        voice?.stop();
        voice = null;
        if (!voiceOn) return;
        if (scene.audio_voice && context) {
            const node = await source(scene.audio_voice);
            if (request !== voiceRequest) return;
            node.connect(context.destination);
            node.start();
            voice = node;
        } else if (scene.tts && window.speechSynthesis) {
            const text = $(".passage .narration").last().text().trim();
            if (!text) return;
            const line = new SpeechSynthesisUtterance(text);
            Object.assign(line, { lang: "ru-RU" }, scene.tts);
            window.speechSynthesis.speak(line);
        }
    }

    function controls() {
        $("#music").attr("aria-pressed", String(musicOn));
        $("#voice").attr("aria-pressed", String(voiceOn));
        $("#replay").prop("disabled", !voiceOn || !(scene.audio_voice || scene.tts));
    }

    $(document)
        .on(":passageend", () => {
            scene = setup.scenes[passage()] || {};
            controls();
            updateMusic();
            narrate();
        })
        .on("click", "#music", () => {
            musicOn = !musicOn;
            controls();
            updateMusic();
        })
        .on("click", "#voice", () => {
            voiceOn = !voiceOn;
            controls();
            narrate();
        })
        .on("click", "#replay", narrate);
})();
