"use strict";

(() => {
    const state = {
        status: "idle",
        startedAt: null,
        activeView: null
    };

    const MCore = {
        name: "MSystem-M-Core",
        version: "0.1.0",
        state,

        start() {
            if (state.status !== "idle") {
                return;
            }

            state.status = "starting";
            state.startedAt = new Date();

            try {
                if (!MCore.shell?.initialize) {
                    throw new Error("Application shell is unavailable.");
                }

                MCore.shell.initialize();

                state.status = "ready";
                MCore.shell.syncRuntime();

                console.info(
                    `${MCore.name} ${MCore.version} initialized.`
                );
            } catch (error) {
                state.status = "error";

                MCore.shell?.syncRuntime?.();

                console.error(
                    `${MCore.name} failed to initialize.`,
                    error
                );
            }
        }
    };

    window.MCore = MCore;

    document.addEventListener(
        "DOMContentLoaded",
        () => MCore.start(),
        { once: true }
    );
})();