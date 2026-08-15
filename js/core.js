"use strict";

const MCore = {
    name: "MSystem-M-Core",
    version: "0.0.1",
    status: "idle",
    startedAt: null
};

function initialize() {
    const statusElement = document.querySelector("#mcore-status");

    if (!statusElement) {
        console.error(
            "M-Core initialization failed: status element not found."
        );

        MCore.status = "error";
        return;
    }

    MCore.status = "starting";
    MCore.startedAt = new Date();

    statusElement.textContent = `M-Core ${MCore.version} ready.`;

    MCore.status = "ready";

    console.info(
        `${MCore.name} ${MCore.version} initialized.`
    );
}

document.addEventListener("DOMContentLoaded", initialize);